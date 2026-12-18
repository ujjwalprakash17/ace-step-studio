"""Build the Kaggle launcher cell: kaggle/run_on_kaggle.py with the studio files baked in,
compressed onto one line so it pastes into the notebook editor without indentation problems.

Usage: python kaggle/make_cell.py > kaggle_cell.txt
"""
import base64
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILES = ["index.html", "app.js", "styles.css", "kaggle/backend.py"]

source = (ROOT / "kaggle" / "run_on_kaggle.py").read_text(encoding="utf-8")
files = {name: (ROOT / name).read_text(encoding="utf-8") for name in FILES}
source = source.replace("FILES = {}", "FILES = " + repr(files), 1)
compile(source, "run_on_kaggle.py", "exec")
blob = base64.b64encode(zlib.compress(source.encode("utf-8"), 9)).decode("ascii")
print("# ACE-Step Studio launcher. Readable source: kaggle/run_on_kaggle.py in the ace-step-studio repo.")
print(f"exec(__import__('zlib').decompress(__import__('base64').b64decode('{blob}')).decode())")
