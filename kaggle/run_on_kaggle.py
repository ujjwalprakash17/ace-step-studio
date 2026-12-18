# ACE-Step Studio launcher for a Kaggle notebook (GPU T4, Internet on).
# Readable source of the one-line cell that kaggle/make_cell.py builds.
# It is safe to run again: every step skips work that is already done.
import os, re, shutil, subprocess, time
from pathlib import Path

FILES = {}  # filled in by make_cell.py: relative path -> file text

REPO = "/kaggle/working/ACE-Step-1.5"
CKPT = "/kaggle/temp/ace-step-checkpoints"
STUDIO = "/kaggle/working/ace-step-studio"
LOG = "/kaggle/working/ace-step-studio.log"
os.environ["PATH"] = os.path.expanduser("~/.local/bin") + ":" + os.environ["PATH"]
os.environ["ACESTEP_CHECKPOINTS_DIR"] = CKPT


def run(cmd, **kw):
    print("$", cmd if isinstance(cmd, str) else " ".join(cmd), flush=True)
    subprocess.check_call(cmd, **kw)


# 1. Tools, code and Python env (first run in a new session: ~3-5 min)
if not shutil.which("uv"):
    run("curl -LsSf https://astral.sh/uv/install.sh | sh", shell=True)
if not os.path.isdir(REPO):
    run(["git", "clone", "--depth", "1", "https://github.com/ACE-Step/ACE-Step-1.5.git", REPO])
if not os.path.isdir(REPO + "/.venv"):
    run(["uv", "python", "install", "3.12"], cwd=REPO)
    run(["uv", "sync", "--python", "3.12"], cwd=REPO)

# 2. Open weights from Hugging Face (ACE-Step/Ace-Step1.5)
needed = ["acestep-v15-turbo", "acestep-5Hz-lm-1.7B", "vae", "Qwen3-Embedding-0.6B"]
if any(not os.path.isdir(f"{CKPT}/{name}") for name in needed):
    os.makedirs(CKPT, exist_ok=True)
    run(["uv", "run", "acestep-download"], cwd=REPO)
print("weights:", sorted(os.listdir(CKPT)), flush=True)

# 3. Studio files (chat UI + backend)
shutil.rmtree(STUDIO, ignore_errors=True)
for rel, text in FILES.items():
    path = Path(STUDIO) / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")

# 4. Stop any older backend, then start this one
subprocess.call(["pkill", "-f", r"ace_chat_ui\.py|ace-step-studio/kaggle/backend\.py"])
time.sleep(3)
env = dict(os.environ, MPLBACKEND="Agg", CUDA_VISIBLE_DEVICES="0", ACE_STUDIO_DIR=STUDIO,
           ACESTEP_ROOT=REPO, PYTHONUNBUFFERED="1")
log = open(LOG, "w")
proc = subprocess.Popen(["uv", "run", "python", STUDIO + "/kaggle/backend.py"], cwd=REPO, env=env,
                        stdout=log, stderr=subprocess.STDOUT)

# 5. Follow the log. Keep this cell running: stopping it stops the studio.
from IPython.display import HTML, display

pos, url, ready, announced = 0, "", False, False
while proc.poll() is None:
    time.sleep(2)
    text = Path(LOG).read_text(errors="replace")
    for line in text[pos:].splitlines():
        line = line.split("\r")[-1].strip()
        if line and "it/s]" not in line and "s/it]" not in line:
            print(line, flush=True)
    pos = len(text)
    m = re.search(r"STUDIO_URL (\S+)", text)
    url = m.group(1) if m else url
    ready = ready or "MODEL_READY" in text
    if url and ready and not announced:
        display(HTML(f'<h2>ACE-Step Studio is ready</h2><p><a href="{url}" target="_blank">{url}</a></p>'
                     '<p>Keep this cell running. Stop it, or end the session, to free the GPU.</p>'))
        print("STUDIO_READY", url, flush=True)
        announced = True
print("Studio stopped, exit code", proc.returncode)
