import inspect
import json
import os
import shutil
import sys
import threading
import time
import traceback
from pathlib import Path

os.environ["ACESTEP_CHECKPOINTS_DIR"] = "/kaggle/temp/ace-step-checkpoints"
os.environ["CUDA_VISIBLE_DEVICES"] = "0"
os.environ["MPLBACKEND"] = "Agg"

ROOT = Path("/kaggle/working/ACE-Step-1.5")
CKPT = Path("/kaggle/temp/ace-step-checkpoints")
OUT = Path("/kaggle/working/ACE-Step-1.5/ace_chat_outputs")
UPLOADS = Path("/kaggle/working/ace_uploads")
OUT.mkdir(parents=True, exist_ok=True)
UPLOADS.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)

AUDIO_EXT = {".wav", ".mp3", ".flac", ".m4a", ".ogg", ".aac"}
TEXT_EXT = {".txt", ".md", ".lrc"}
STATE = {"ready": False, "error": "", "dit": None, "llm": None, "lock": threading.Lock()}


def patch_lyric_encoder(model):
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
        from acestep.llm_inference import LLMHandler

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
        return text[:idx].strip(), text[idx + 7 :].strip()
    return text, ""


def blocked_name(name):
    low = (name or "").lower()
    return "chandani" in low and "abhijay" in low


def save_upload(file_obj):
    if not file_obj:
        return None
    if isinstance(file_obj, dict):
        src = file_obj.get("path") or file_obj.get("name")
    else:
        src = file_obj if isinstance(file_obj, str) else getattr(file_obj, "name", None)
    if not src:
        return None
    src_path = Path(str(src))
    if blocked_name(src_path.name):
        raise ValueError("That commercial recording cannot be used here. Attach a track you created.")
    dest = UPLOADS / f"{int(time.time())}_{src_path.name}"
    shutil.copyfile(src_path, dest)
    return dest


def as_bool(value, default=False):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).lower() in {"1", "true", "yes", "on"}


def generate(prompt, file_obj, settings_json):
    while not STATE["ready"] and not STATE["error"]:
        time.sleep(1)
    if STATE["error"]:
        return "Model load fail ho gaya.", None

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
    task = "cover" if src_audio else "text2music"
    if not caption:
        caption = "original song in the same style as the uploaded audio" if src_audio else "original song"

    from acestep.inference import GenerationConfig, GenerationParams, generate_music

    duration = float(settings.get("duration") or 30)
    kwargs = {
        "task_type": task,
        "thinking": as_bool(settings.get("thinking"), True) and task == "text2music",
        "inference_steps": int(settings.get("steps") or 8),
        "shift": float(settings.get("shift") or 3.0),
        "guidance_scale": 1.0,
        "caption": caption[:512],
        "lyrics": lyrics,
        "instrumental": instrumental,
        "vocal_language": settings.get("language") or "unknown",
        "duration": duration,
        "src_audio": src_audio,
        "audio_cover_strength": float(settings.get("cover_strength") or 0.7),
        "cover_noise_strength": float(settings.get("cover_noise") or 0.0),
        "lm_temperature": float(settings.get("lm_temperature") or 0.85),
        "lm_cfg_scale": float(settings.get("lm_cfg_scale") or 2.0),
        "lm_top_p": float(settings.get("lm_top_p") or 0.9),
        "lm_top_k": int(settings.get("lm_top_k") or 0),
        "use_cot_caption": as_bool(settings.get("use_cot_caption"), True),
        "use_cot_metas": as_bool(settings.get("use_cot_metas"), True),
        "use_cot_language": as_bool(settings.get("use_cot_language"), True),
        "infer_method": settings.get("infer_method") or "ode",
        "keyscale": settings.get("keyscale") or "",
        "timesignature": str(settings.get("timesignature") or ""),
        "latent_shift": float(settings.get("latent_shift") or 0.0),
        "latent_rescale": float(settings.get("latent_rescale") or 1.0),
        "enable_normalization": as_bool(settings.get("normalization"), True),
        "fade_in_duration": float(settings.get("fade_in") or 0.0),
        "fade_out_duration": float(settings.get("fade_out") or 0.0),
    }
    bpm = settings.get("bpm")
    if bpm not in (None, "", 0, "0"):
        kwargs["bpm"] = int(bpm)
    seed = settings.get("seed")
    if seed not in (None, "", -1, "-1"):
        kwargs["seed"] = int(seed)

    sig = inspect.signature(GenerationParams)
    params = GenerationParams(**{k: v for k, v in kwargs.items() if k in sig.parameters})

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
    mode = "Uploaded audio ke saath track" if src_audio else "Naya track"
    reply = (
        f"{mode} ready hai.\n\n"
        f"Caption: {caption}\n"
        f"Duration: {int(duration)}s\n"
        f"Steps: {kwargs['inference_steps']}  Shift: {kwargs['shift']}\n"
        f"LM temperature: {kwargs['lm_temperature']}  Cover strength: {kwargs['audio_cover_strength']}"
    )
    return reply, str(dst)


def build_ui():
    import gradio as gr

    with gr.Blocks(title="ACE-Step backend") as demo:
        gr.Markdown("ACE-Step backend. Use the hosted chat UI. This page only shows that the GPU server is alive.")
        status = gr.Markdown("Model load ho raha hai...")
        prompt = gr.Textbox(label="Prompt")
        audio = gr.File(label="Audio or lyrics", file_types=["audio", ".txt", ".md", ".lrc"])
        settings = gr.Textbox(label="Settings JSON", value="{}")
        reply = gr.Textbox(label="Reply")
        out = gr.Audio(label="Track", type="filepath")
        btn = gr.Button("Generate")
        btn.click(generate, inputs=[prompt, audio, settings], outputs=[reply, out], api_name="generate")

        def boot():
            if STATE["error"]:
                return "Model load fail."
            if STATE["ready"]:
                return "MODEL_READY"
            return "Model load ho raha hai..."

        demo.load(boot, outputs=[status])
    return demo


if __name__ == "__main__":
    threading.Thread(target=load_models, daemon=True).start()
    ui = build_ui()
    ui.queue().launch(
        server_name="0.0.0.0",
        server_port=7860,
        share=True,
        show_error=True,
        allowed_paths=[str(OUT), str(UPLOADS)],
    )
