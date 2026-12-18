# ACE-Step Studio

ChatGPT-style studio for the open-weight **ACE-Step 1.5** music model. Every generation
setting is adjustable in Settings, with a note next to each one that says what it changes.
The model and the GPU run on Kaggle (free T4); the chat UI is served from the same server,
so one link opens everything.

## Start it (Kaggle)

1. Open the Kaggle notebook `ace-step-1-5-music-generation`. Session options: **GPU T4 x2**, **Internet on**.
2. Attach the private dataset `ace-step-studio` (it holds `ace_studio_launcher.py`).
3. Run only this one cell:

   ```python
   exec(open(__import__('glob').glob('/kaggle/input/**/ace_studio_launcher.py', recursive=True)[0]).read())
   ```

   In a fresh session it installs uv and ACE-Step 1.5, downloads the open weights
   (`acestep-v15-turbo`, `acestep-5Hz-lm-1.7B`, `Qwen3-Embedding-0.6B`, `vae`), loads them on the
   T4 and prints `STUDIO_READY https://….gradio.live/studio/`. First run takes 5-10 minutes.
4. Open that link. Keep the cell running; stopping it (or the session) frees the GPU.

The gradio.live link changes on every launch.

## Use

- Type any style, mood, instruments, language. Preset chips give starting points.
- Click **Lyrics** to add a `Lyrics:` section, or attach a `.txt` / `.md` / `.lrc` file.
- Attach audio you made: **Cover** restyles the whole track, **Repaint** regenerates one time range.
- **Settings** has every knob: duration, BPM, key, time signature, vocal language, instrumental,
  LM thinking/temperature/top-p/top-k/prompt strength, sampler (ODE/SDE), steps, shift, seed,
  cover strength/noise, latent shift/rescale, fades, normalization.
- Chats are saved in the browser. **New chat** starts a fresh one.

ACE-Step has no hosted content filter and no weight that turns one on or off; the creative
controls change how closely the model follows your prompt or an uploaded track. Upload only
audio you made or have the rights to change.

## Files

- `index.html`, `app.js`, `styles.css` — the studio UI (static, no build step).
- `kaggle/backend.py` — loads ACE-Step on the GPU, exposes the `generate` API, serves the UI at `/studio/`.
- `kaggle/run_on_kaggle.py` — readable source of the launcher; `kaggle/make_cell.py` bakes the UI and
  backend into it (`ace_studio_launcher.py` in the Kaggle dataset).
- `api/gpu.js` — optional Vercel function for GPU on/off buttons (needs `KAGGLE_USERNAME` + `KAGGLE_KEY`
  as Vercel secrets). Without it the buttons open the Kaggle notebook.

## Hosting the UI elsewhere (optional)

The same `index.html` works on GitHub Pages or Vercel: open Settings and paste the current
gradio.live URL (without `/studio/`).
