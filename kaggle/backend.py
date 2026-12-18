"""ACE-Step Studio backend for a Kaggle GPU session.

Loads the open-weight ACE-Step 1.5 checkpoints once, exposes one Gradio API
endpoint (`generate`), and serves the chat UI from the same server at /studio/,
so the public gradio.live link opens the full studio with no extra hosting.
"""

import inspect
import json
import os
import shutil
import sys
import threading
import time
import traceback
from pathlib import Path

ROOT = Path(os.environ.get("ACESTEP_ROOT", "/kaggle/working/ACE-Step-1.5"))
CKPT = Path(os.environ.get("ACESTEP_CHECKPOINTS_DIR", "/kaggle/temp/ace-step-checkpoints"))
STUDIO = Path(os.environ.get("ACE_STUDIO_DIR", str(Path(__file__).resolve().parent.parent)))
OUT = Path(os.environ.get("ACE_OUT_DIR", "/kaggle/working/ace_chat_outputs"))
UPLOADS = Path(os.environ.get("ACE_UPLOAD_DIR", "/kaggle/working/ace_uploads"))

os.environ["ACESTEP_CHECKPOINTS_DIR"] = str(CKPT)
os.environ.setdefault("CUDA_VISIBLE_DEVICES", "0")
os.environ.setdefault("MPLBACKEND", "Agg")
OUT.mkdir(parents=True, exist_ok=True)
UPLOADS.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

AUDIO_EXT = {".wav", ".mp3", ".flac", ".m4a", ".ogg", ".aac"}
TEXT_EXT = {".txt", ".md", ".lrc"}
STATE = {"ready": False, "error": "", "dit": None, "llm": None, "lock": threading.Lock(), "params": []}
STUDIO_FILES = {"": "index.html", "index.html": "index.html", "app.js": "app.js", "styles.css": "styles.css"}


def patch_lyric_encoder(model):
    """T4 has no bf16 support. Run the last lyric-encoder projection in fp32 so vocals are not garbled."""
    import torch

    class Float32Linear(torch.nn.Linear):
        def forward(self, x):
            with torch.autocast(device_type=x.device.type, enabled=False):
                bias = None if self.bias is None else self.bias.float()
                return torch.nn.functional.linear(x.float(), self.weight.float(), bias)

    encoder = model.encoder.lyric_encoder
    used = getattr(encoder.config, "num_hidden_layers", None)
    layers = encoder.layers[:used] if isinstance(used, int) else encoder.layers
    down = layers[-1].mlp.down_proj
    if down.__class__.__name__ != "Float32Linear":
        down.__class__ = Float32Linear
    if not getattr(encoder, "_fp32_tail_hooked", False):
        def cast_back(module, args, output):
            weight = getattr(module, "weight", None)
            return output if weight is None else output.to(weight.dtype)

        encoder.norm.register_forward_hook(cast_back)
        encoder._fp32_tail_hooked = True


def load_models():
    try:
        from acestep.handler import AceStepHandler
        from acestep.inference import GenerationParams
        from acestep.llm_inference import LLMHandler

        STATE["params"] = sorted(inspect.signature(GenerationParams).parameters)
        print("GenerationParams:", ", ".join(STATE["params"]), flush=True)

        dit = AceStepHandler()
        sig = inspect.signature(dit.initialize_service)
        kwargs = {
            "project_root": str(ROOT),
            "config_path": "acestep-v15-turbo",
            "device": "cuda",
            "offload_to_cpu": True,
        }
        print(dit.initialize_service(**{k: v for k, v in kwargs.items() if k in sig.parameters}), flush=True)
        patch_lyric_encoder(dit.model)

        llm = LLMHandler()
        lsig = inspect.signature(llm.initialize)
        lkwargs = {
            "checkpoint_dir": str(CKPT),
            "lm_model_path": "acestep-5Hz-lm-1.7B",
            "backend": "pt",
            "device": "cuda",
        }
        print(llm.initialize(**{k: v for k, v in lkwargs.items() if k in lsig.parameters}), flush=True)
        STATE["dit"] = dit
        STATE["llm"] = llm
        STATE["ready"] = True
        print("MODEL_READY", flush=True)
    except Exception:
        STATE["error"] = traceback.format_exc()
        print(STATE["error"], flush=True)


def split_prompt(prompt):
    text = (prompt or "").strip()
    low = text.lower()
    if "lyrics:" in low:
        idx = low.index("lyrics:")
        return text[:idx].strip(), text[idx + 7:].strip()
    return text, ""


def blocked_name(name):
    low = (name or "").lower()
    return "chandani" in low and "abhijay" in low


def save_upload(file_obj):
    if not file_obj:
        return None
    if isinstance(file_obj, dict):
        src = file_obj.get("path") or file_obj.get("name")
        orig = file_obj.get("orig_name") or ""
    else:
        src = file_obj if isinstance(file_obj, str) else getattr(file_obj, "name", None)
        orig = ""
    if not src:
        return None
    src_path = Path(str(src))
    if blocked_name(src_path.name) or blocked_name(orig):
        raise ValueError("That commercial recording cannot be used here. Attach a track you created.")
    dest = UPLOADS / f"{int(time.time())}_{src_path.name}"
    shutil.copyfile(src_path, dest)
    return dest


def as_bool(value, default=False):
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    return str(value).lower() in {"1", "true", "yes", "on"}


def num(settings, key, default, cast=float):
    """Read a number from settings. 0 is a real value, only missing/blank falls back."""
    value = settings.get(key)
    if value is None or value == "":
        return default
    try:
        return cast(value)
    except (TypeError, ValueError):
        return default


def generate(prompt, file_obj, settings_json):
    waited = 0
    while not STATE["ready"] and not STATE["error"] and waited < 900:
        time.sleep(1)
        waited += 1
    if STATE["error"]:
        return "Model load fail ho gaya. Kaggle cell ka log dekho.", None
    if not STATE["ready"]:
        return "Model abhi load ho raha hai. Thodi der baad dobara bhejo.", None

    try:
        settings = json.loads(settings_json or "{}")
    except json.JSONDecodeError:
        settings = {}

    caption, lyrics = split_prompt(prompt)
    try:
        uploaded = save_upload(file_obj)
    except ValueError as exc:
        return str(exc), None

    src_audio = None
    if uploaded:
        ext = uploaded.suffix.lower()
        if ext in TEXT_EXT:
            file_lyrics = uploaded.read_text(encoding="utf-8", errors="replace").strip()
            lyrics = (lyrics + "\n" + file_lyrics).strip() if lyrics else file_lyrics
        elif ext in AUDIO_EXT:
            src_audio = str(uploaded)
        else:
            return "Audio file ya lyrics text file attach karo.", None

    if not caption and not lyrics and not src_audio:
        return "Prompt likho, ya audio / lyrics file attach karo.", None

    instrumental = as_bool(settings.get("instrumental"))
    if instrumental:
        lyrics = "[Instrumental]"

    task = "text2music"
    if src_audio:
        task = "repaint" if settings.get("audio_mode") == "repaint" else "cover"
    if not caption:
        caption = "original song in the same style as the uploaded audio" if src_audio else "original song"

    from acestep.inference import GenerationConfig, GenerationParams, generate_music

    duration = num(settings, "duration", 30.0)
    kwargs = {
        "task_type": task,
        "thinking": as_bool(settings.get("thinking"), True) and task == "text2music",
        "inference_steps": num(settings, "steps", 8, int),
        "shift": num(settings, "shift", 3.0),
        "guidance_scale": 1.0,
        "caption": caption[:512],
        "lyrics": lyrics,
        "instrumental": instrumental,
        "vocal_language": settings.get("language") or "unknown",
        "duration": duration,
        "src_audio": src_audio,
        "audio_cover_strength": num(settings, "cover_strength", 0.7),
        "cover_noise_strength": num(settings, "cover_noise", 0.0),
        "repainting_start": num(settings, "repaint_start", 0.0),
        "repainting_end": num(settings, "repaint_end", -1.0),
        "lm_temperature": num(settings, "lm_temperature", 0.85),
        "lm_cfg_scale": num(settings, "lm_cfg_scale", 2.0),
        "lm_top_p": num(settings, "lm_top_p", 0.9),
        "lm_top_k": num(settings, "lm_top_k", 0, int),
        "use_cot_caption": as_bool(settings.get("use_cot_caption"), True),
        "use_cot_metas": as_bool(settings.get("use_cot_metas"), True),
        "use_cot_language": as_bool(settings.get("use_cot_language"), True),
        "infer_method": settings.get("infer_method") or "ode",
        "keyscale": settings.get("keyscale") or "",
        "timesignature": str(settings.get("timesignature") or ""),
        "latent_shift": num(settings, "latent_shift", 0.0),
        "latent_rescale": num(settings, "latent_rescale", 1.0),
        "enable_normalization": as_bool(settings.get("normalization"), True),
        "fade_in_duration": num(settings, "fade_in", 0.0),
        "fade_out_duration": num(settings, "fade_out", 0.0),
    }
    if task != "repaint":
        kwargs.pop("repainting_start")
        kwargs.pop("repainting_end")
    bpm = num(settings, "bpm", 0, int)
    if bpm > 0:
        kwargs["bpm"] = bpm
    seed = num(settings, "seed", -1, int)
    if seed >= 0:
        kwargs["seed"] = seed

    sig = inspect.signature(GenerationParams)
    used = {k: v for k, v in kwargs.items() if k in sig.parameters}
    ignored = sorted(set(kwargs) - set(used))
    params = GenerationParams(**used)

    started = time.time()
    with STATE["lock"]:
        result = generate_music(
            STATE["dit"],
            STATE["llm"],
            params,
            GenerationConfig(batch_size=1, audio_format="wav"),
            save_dir=str(OUT),
        )
    if not result.success:
        return "Generation fail: " + str(result.error), None

    dst = OUT / f"chat_{int(time.time())}.wav"
    shutil.copyfile(result.audios[0]["path"], dst)
    mode = {"cover": "Uploaded audio ka cover", "repaint": "Uploaded audio ka repaint"}.get(task, "Naya track")
    lines = [
        f"{mode} ready hai ({int(time.time() - started)}s laga).",
        "",
        f"Caption: {caption}",
        f"Duration: {int(duration)}s   Steps: {used.get('inference_steps')}   Shift: {used.get('shift')}",
        f"LM temperature: {used.get('lm_temperature')}   Sampler: {used.get('infer_method')}",
    ]
    if "seed" in used:
        lines.append(f"Seed: {used['seed']}")
    if src_audio:
        lines.append(f"Cover strength: {used.get('audio_cover_strength')}   Cover noise: {used.get('cover_noise_strength')}")
    if ignored:
        lines.append("Is model version ne ye settings ignore kiye: " + ", ".join(ignored))
    return "\n".join(lines), str(dst)


def status():
    if STATE["error"]:
        return {"state": "error", "error": STATE["error"][-2000:]}
    return {"state": "ready" if STATE["ready"] else "loading", "params": STATE["params"]}


def add_studio_routes(app):
    """Serve the chat UI from the same server as the API, before Gradio's own routes."""
    from starlette.responses import FileResponse, JSONResponse, PlainTextResponse, RedirectResponse
    from starlette.routing import Route

    async def studio_file(request):
        name = request.path_params.get("name", "")
        target = STUDIO_FILES.get(name)
        if not target or not (STUDIO / target).exists():
            return PlainTextResponse("Not found", status_code=404)
        return FileResponse(STUDIO / target, headers={"Cache-Control": "no-store"})

    async def to_studio(request):
        return RedirectResponse("/studio/")

    async def studio_status(request):
        return JSONResponse(status(), headers={"Cache-Control": "no-store"})

    routes = [
        Route("/", to_studio),
        Route("/studio", to_studio),
        Route("/studio/status.json", studio_status),
        Route("/studio/{name:path}", studio_file),
    ]
    for route in reversed(routes):
        app.router.routes.insert(0, route)


def build_ui():
    import gradio as gr

    with gr.Blocks(title="ACE-Step backend") as demo:
        gr.Markdown("ACE-Step backend. The studio UI lives at /studio/.")
        prompt = gr.Textbox(label="Prompt")
        audio = gr.File(label="Audio or lyrics", file_types=["audio", ".txt", ".md", ".lrc"])
        settings = gr.Textbox(label="Settings JSON", value="{}")
        reply = gr.Textbox(label="Reply")
        out = gr.Audio(label="Track", type="filepath")
        btn = gr.Button("Generate")
        btn.click(generate, inputs=[prompt, audio, settings], outputs=[reply, out], api_name="generate")
    return demo


if __name__ == "__main__":
    threading.Thread(target=load_models, daemon=True).start()
    ui = build_ui()
    ui.queue(default_concurrency_limit=1)
    _, local_url, share_url = ui.launch(
        server_name="0.0.0.0",
        share=True,
        show_error=True,
        allowed_paths=[str(OUT), str(UPLOADS)],
        prevent_thread_lock=True,
    )
    add_studio_routes(ui.app)
    base = (share_url or local_url or "").rstrip("/")
    print(f"STUDIO_URL {base}/studio/", flush=True)
    ui.block_thread()
