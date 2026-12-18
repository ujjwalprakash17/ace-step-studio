const NOTEBOOK = "https://www.kaggle.com/code/ujjwalprakashjha/ace-step-1-5-music-generation/edit";
const STORE_KEY = "ace-step-studio";
const SETTINGS_KEY = "ace-step-settings";

const DEFAULTS = {
  backendUrl: "",
  duration: 30,
  bpm: 0,
  language: "unknown",
  instrumental: false,
  keyscale: "",
  timesignature: "",
  thinking: true,
  lm_temperature: 0.85,
  lm_cfg_scale: 2.0,
  lm_top_p: 0.9,
  lm_top_k: 0,
  use_cot_caption: true,
  use_cot_metas: true,
  use_cot_language: true,
  infer_method: "ode",
  steps: 8,
  shift: 3.0,
  seed: -1,
  guidance_scale: 1.0,
  cover_strength: 0.7,
  cover_noise: 0.0,
  latent_shift: 0.0,
  latent_rescale: 1.0,
  normalization: true,
  fade_in: 0,
  fade_out: 0,
  audio_mode: "cover",
  repaint_start: 0,
  repaint_end: -1,
};

const PRESETS = [
  ["Bollywood dance", "Upbeat Bollywood dance track, bright female vocal, dhol, synth bass, catchy hook, festive and polished"],
  ["Sad Hindi ballad", "Emotional Hindi pop ballad, soft male vocal, warm piano, gentle strings, slow tempo, intimate studio sound"],
  ["Punjabi bhangra", "High-energy Punjabi bhangra, dhol and tumbi, powerful male vocal, heavy bass, wedding party vibe"],
  ["Lo-fi chill", "Lo-fi hip hop instrumental, dusty drums, mellow Rhodes chords, vinyl crackle, relaxed late-night mood"],
  ["Desi hip-hop", "Hard-hitting desi hip-hop, punchy 808s, dark piano loop, confident rap vocal in Hindi"],
  ["EDM festival", "Festival EDM, big supersaw lead, four-on-the-floor kick, build-up and euphoric drop, 128 BPM"],
  ["Rock anthem", "Stadium rock anthem, distorted guitars, live drums, raspy male vocal, big singalong chorus"],
  ["Cinematic", "Epic cinematic orchestral score, booming taiko drums, soaring strings and brass, heroic and dramatic"],
  ["Sufi / ghazal", "Soulful Sufi ghazal, harmonium, tabla, gentle sarangi, expressive male vocal, devotional and calm"],
  ["Indian classical fusion", "Indian classical fusion, sitar melody, tabla groove, ambient pads, modern electronic beat"],
];
const LYRICS_TEMPLATE = "\n\nLyrics:\n[Verse]\n";

const GROUPS = [
  {
    title: "Connection",
    note: "If you opened this page from the Kaggle link, leave this empty: it connects by itself. On GitHub Pages or Vercel, paste the gradio.live link the Kaggle cell printed. The GPU and the weights stay on Kaggle. This page only sends your prompt and settings.",
    fields: [
      { key: "backendUrl", label: "Kaggle backend URL", type: "text", explain: "The public Gradio address, for example https://….gradio.live. Empty means: use the server this page was opened from. When the notebook stops, this link stops working and a new one appears on the next launch." },
    ],
  },
  {
    title: "Loaded model weights",
    note: "These are the checkpoint files already downloaded for ACE-Step 1.5. They are not sliders. Changing a slider below changes how these weights are used. Swapping a checkpoint means loading a different file on Kaggle.",
    loaded: [
      ["acestep-v15-turbo", "Main diffusion weights. They turn the prompt, lyrics, and audio codes into a music latent. Turbo is the checkpoint this setup runs."],
      ["acestep-5Hz-lm-1.7B", "Language-model weights. They plan structure, metadata, and lyric timing before the diffusion model paints the audio."],
      ["Qwen3-Embedding-0.6B", "Text weights. They read the caption so the music model can follow style, mood, and instruments."],
      ["vae", "Audio weights. They decode the finished latent into a waveform you can play."],
    ],
  },
  {
    title: "Creative freedom",
    note: "ACE-Step is an open-weight model. It does not include a hosted restriction filter, and there is no hidden weight that turns one off. The controls in this group decide how tightly the model follows your words or an uploaded track. They do not clone a specific singer, and they do not grant rights to someone else’s recording. Upload only audio you made or are allowed to use.",
    fields: [
      { key: "thinking", label: "LM thinking", type: "check", explain: "On: the 5Hz language-model weights plan the song before audio is generated. Off: those weights stay idle, generation is faster, and the caption is followed more literally. Cover uploads skip this planner either way." },
      { key: "lm_temperature", label: "LM temperature", type: "range", min: 0.1, max: 1.5, step: 0.05, explain: "Higher lets the language-model weights choose more varied structure and wording. Lower keeps the plan closer to the usual, safer path. 0.85 is the model default. Around 1.0 is more adventurous." },
      { key: "lm_cfg_scale", label: "LM prompt strength", type: "range", min: 0.5, max: 4, step: 0.1, explain: "How strongly the language-model weights stick to your prompt. Higher follows the request more closely. Lower leaves more room for the model’s own arrangement." },
      { key: "lm_top_p", label: "LM top-p", type: "range", min: 0.1, max: 1, step: 0.05, explain: "Limits the language model to the most likely next choices. 1.0 keeps every choice in play, which is the freest setting. 0.9 is the default and trims the least likely options." },
      { key: "lm_top_k", label: "LM top-k", type: "range", min: 0, max: 100, step: 1, explain: "0 turns this limit off, so the language model can pick from its full vocabulary of plans. A number such as 40 keeps only the 40 most likely options and makes results more predictable." },
      { key: "use_cot_caption", label: "Rewrite caption", type: "check", explain: "On: the language model may rewrite your prompt into a tighter music caption. Off: your original wording is passed through unchanged." },
      { key: "infer_method", label: "Sampler", type: "select", options: [["ode", "ODE, repeatable"], ["sde", "SDE, more variation"]], explain: "ODE follows one deterministic path, so the same seed repeats the same song. SDE adds randomness during denoising, so the same prompt can land on a different take." },
      { key: "cover_strength", label: "Cover strength", type: "range", min: 0, max: 1, step: 0.05, explain: "Used when you attach audio. Higher keeps more of that recording’s structure. Lower, around 0.2, lets the model move further from the source and follow your new caption. Use this only on audio you have the rights to change." },
      { key: "cover_noise", label: "Cover noise", type: "range", min: 0, max: 1, step: 0.05, explain: "0 starts the cover from fresh noise. Higher starts closer to the uploaded audio, so the result stays more conservative and more like the source." },
      { key: "audio_mode", label: "Uploaded audio mode", type: "select", options: [["cover", "Cover: restyle the whole track"], ["repaint", "Repaint: redo one section"]], explain: "Only used when you attach audio. Cover keeps the song's structure and re-renders it in the style you describe, as strongly as Cover strength says. Repaint keeps everything outside the range below and regenerates only that section, so you can rewrite a part of your own track." },
      { key: "repaint_start", label: "Repaint start (seconds)", type: "number", explain: "Where the regenerated section begins, in seconds from the start of the uploaded track. Used only in Repaint mode." },
      { key: "repaint_end", label: "Repaint end (seconds)", type: "number", explain: "Where the regenerated section ends. -1 means the end of the track. Used only in Repaint mode." },
      { key: "seed", label: "Seed", type: "number", explain: "-1 picks a new random seed every time, which is the freest repeat behavior. Any other number locks the take so you can reproduce it after you find a result you like." },
    ],
  },
  {
    title: "Song weights",
    fields: [
      { key: "duration", label: "Duration (seconds)", type: "range", min: 10, max: 240, step: 5, explain: "Target length. Longer songs take more GPU time: on the Kaggle T4, 30 seconds takes about a minute and a full 3-4 minute song takes several minutes. The model itself can go up to 10 minutes; this slider stops at 4 so a session stays responsive." },
      { key: "bpm", label: "BPM", type: "number", explain: "0 lets the model choose the tempo. A number from 30 to 300 asks for that tempo. The result can still drift if the caption fights the number." },
      { key: "language", label: "Vocal language", type: "select", options: [["unknown", "Model chooses"], ["hi", "Hindi"], ["en", "English"], ["pa", "Punjabi"], ["ur", "Urdu"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"], ["mr", "Marathi"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"]], explain: "Tells the vocal weights which language to sing. Unknown lets the model detect it from the lyrics." },
      { key: "instrumental", label: "Instrumental", type: "check", explain: "On: lyrics are replaced with an instrumental tag and the vocal path is turned off. Off: the model may sing any lyrics you typed or attached." },
      { key: "keyscale", label: "Key", type: "text", explain: "Leave empty for automatic key. Examples: C Major, A Minor. This nudges harmony. It does not rewrite a finished recording by itself." },
      { key: "timesignature", label: "Time signature", type: "select", options: [["", "Model chooses"], ["2", "2/4"], ["3", "3/4"], ["4", "4/4"], ["6", "6/8"]], explain: "Empty lets the model choose the meter. A set value asks the rhythm weights to follow that meter." },
      { key: "steps", label: "Inference steps", type: "range", min: 4, max: 20, step: 1, explain: "How many denoising passes the turbo weights run. 8 is the turbo default. More steps can clean up detail and take longer. Fewer steps are faster and rougher." },
      { key: "shift", label: "Shift", type: "range", min: 1, max: 5, step: 0.1, explain: "Changes where the turbo weights spend their denoising effort. 3.0 is the recommended turbo value and favors overall structure. Lower shift spends more effort on fine detail, and some of that detail can be noise." },
      { key: "guidance_scale", label: "Guidance scale", type: "locked", explain: "On the base model, higher guidance follows the prompt more strictly. This setup loads turbo weights, and turbo ignores guidance and forces 1.0. The slider stays locked so a change here is not mistaken for a real effect." },
      { key: "use_cot_metas", label: "Auto metadata", type: "check", explain: "On: the language model may fill missing BPM, key, and duration. Off: only the values you set are used." },
      { key: "use_cot_language", label: "Detect language", type: "check", explain: "On: the language model may guess the vocal language from the lyrics. Off: the language dropdown is used as written." },
      { key: "latent_shift", label: "Latent shift", type: "range", min: -0.2, max: 0.2, step: 0.01, explain: "A small offset applied just before the VAE turns latents into sound. 0 leaves the generated audio unchanged. Move it only if the track sounds consistently dull or harsh." },
      { key: "latent_rescale", label: "Latent rescale", type: "range", min: 0.8, max: 1.2, step: 0.01, explain: "Scales the latent before decoding. 1.0 is unchanged. Higher can make the decoded audio stronger, and too high can distort it." },
      { key: "normalization", label: "Loudness normalize", type: "check", explain: "On: the finished wav is brought toward a consistent peak level. Off: the raw decoded level is kept." },
      { key: "fade_in", label: "Fade in (seconds)", type: "range", min: 0, max: 5, step: 0.1, explain: "0 starts at full level. A higher value fades the opening in." },
      { key: "fade_out", label: "Fade out (seconds)", type: "range", min: 0, max: 8, step: 0.1, explain: "0 ends without a fade. A higher value fades the ending out." },
    ],
  },
];

const $ = (id) => document.getElementById(id);
const state = {
  chats: loadChats(),
  settings: loadSettings(),
  file: null,
  busy: false,
  abort: null,
  sameOrigin: "",
  timer: null,
};

function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); } catch {}
}

function freshChat() {
  return { id: crypto.randomUUID().slice(0, 8), title: "New chat", messages: [] };
}

function loadChats() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && saved.chats && saved.chats.length) {
      saved.chats.forEach((chat) => chat.messages.forEach((m) => {
        if (m.pending) { m.pending = false; m.content = "Interrupted. Send again."; }
      }));
      return saved;
    }
  } catch {}
  const chat = freshChat();
  return { active: chat.id, chats: [chat] };
}

function saveChats() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state.chats)); } catch {}
}

function activeChat() {
  return state.chats.chats.find((chat) => chat.id === state.chats.active) || state.chats.chats[0];
}

function renderChats() {
  const list = $("chatList");
  list.innerHTML = "";
  state.chats.chats.forEach((chat) => {
    const btn = document.createElement("button");
    btn.className = "chat-item" + (chat.id === state.chats.active ? " active" : "");
    btn.type = "button";
    btn.innerHTML = `<span></span><span class="del" title="Delete">×</span>`;
    btn.querySelector("span").textContent = chat.title;
    btn.addEventListener("click", (event) => {
      if (event.target.classList.contains("del")) {
        deleteChat(chat.id);
        return;
      }
      state.chats.active = chat.id;
      saveChats();
      render();
      $("sidebar").classList.remove("open");
    });
    list.appendChild(btn);
  });
}

function deleteChat(id) {
  state.chats.chats = state.chats.chats.filter((chat) => chat.id !== id);
  if (!state.chats.chats.length) state.chats.chats.push(freshChat());
  if (!state.chats.chats.some((chat) => chat.id === state.chats.active)) {
    state.chats.active = state.chats.chats[0].id;
  }
  saveChats();
  render();
}

function renderThread() {
  const chat = activeChat();
  $("chatTitle").textContent = chat.title;
  const thread = $("thread");
  thread.innerHTML = "";
  if (!chat.messages.length) {
    thread.innerHTML = `<div class="empty"><h1>What should we make?</h1><p>Describe any style, mood, instruments and language. Add lyrics after a <code>Lyrics:</code> line, or attach audio you made or a lyrics file. Every generation setting is in Settings.</p><div class="presets" id="presets"></div></div>`;
    PRESETS.forEach(([name, text]) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip";
      chip.textContent = name;
      chip.addEventListener("click", () => {
        $("prompt").value = text;
        autosize();
        $("prompt").focus();
      });
      $("presets").appendChild(chip);
    });
    $("playerWrap").hidden = true;
    return;
  }
  let lastAudio = "";
  chat.messages.forEach((message, index) => {
    const row = document.createElement("article");
    row.className = "msg " + message.role;
    const bubble = document.createElement("div");
    bubble.className = "bubble" + (message.pending ? " pending" : "");
    bubble.textContent = message.content;
    if (message.pending) {
      const elapsed = document.createElement("span");
      elapsed.className = "elapsed";
      elapsed.textContent = "0s";
      bubble.appendChild(elapsed);
    }
    if (message.audio) {
      lastAudio = message.audio;
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.src = message.audio;
      bubble.appendChild(audio);
    }
    if (message.role === "assistant") {
      const tools = document.createElement("div");
      tools.className = "tools";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Copy";
      copy.addEventListener("click", () => navigator.clipboard.writeText(message.content));
      tools.appendChild(copy);
      if (message.audio) {
        const dl = document.createElement("a");
        dl.href = message.audio;
        dl.download = (chat.title || "ace-step").replace(/[^a-z0-9]+/gi, "-").slice(0, 40) + ".wav";
        dl.target = "_blank";
        dl.textContent = "Download";
        tools.appendChild(dl);
      }
      if (index === chat.messages.length - 1 && message.prompt) {
        const again = document.createElement("button");
        again.type = "button";
        again.textContent = "Regenerate";
        again.addEventListener("click", () => regenerate(message));
        tools.appendChild(again);
      }
      bubble.appendChild(tools);
    }
    row.appendChild(bubble);
    thread.appendChild(row);
  });
  $("playerWrap").hidden = true;
  thread.scrollTop = thread.scrollHeight;
}

function render() {
  renderChats();
  renderThread();
}

function renderSettings() {
  const body = $("settingsBody");
  body.innerHTML = "";
  GROUPS.forEach((group) => {
    const section = document.createElement("section");
    section.className = "group";
    section.innerHTML = `<h3>${group.title}</h3>`;
    if (group.note) {
      const note = document.createElement("p");
      note.className = "note";
      note.textContent = group.note;
      section.appendChild(note);
    }
    if (group.loaded) {
      const loaded = document.createElement("div");
      loaded.className = "loaded";
      group.loaded.forEach(([name, text]) => {
        const item = document.createElement("div");
        item.innerHTML = `<strong></strong><span></span>`;
        item.querySelector("strong").textContent = name;
        item.querySelector("span").textContent = text;
        loaded.appendChild(item);
      });
      section.appendChild(loaded);
    }
    (group.fields || []).forEach((field) => section.appendChild(weightRow(field)));
    body.appendChild(section);
  });
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "settings-btn";
  reset.textContent = "Reset weights to defaults";
  reset.addEventListener("click", () => {
    const url = state.settings.backendUrl;
    state.settings = { ...DEFAULTS, backendUrl: url };
    saveSettings();
    renderSettings();
  });
  body.appendChild(reset);
}

function weightRow(field) {
  const row = document.createElement("div");
  row.className = "weight";
  const control = document.createElement("div");
  const label = document.createElement("label");
  label.textContent = field.label;
  control.appendChild(label);
  const value = state.settings[field.key];

  if (field.type === "check") {
    const wrap = document.createElement("label");
    wrap.className = "check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(value);
    input.addEventListener("change", () => updateSetting(field.key, input.checked));
    wrap.appendChild(input);
    wrap.appendChild(document.createTextNode(input.checked ? "On" : "Off"));
    input.addEventListener("change", () => { wrap.lastChild.textContent = input.checked ? "On" : "Off"; });
    control.appendChild(wrap);
  } else if (field.type === "select") {
    const select = document.createElement("select");
    field.options.forEach(([opt, text]) => {
      const option = document.createElement("option");
      option.value = opt;
      option.textContent = text;
      select.appendChild(option);
    });
    select.value = value;
    select.addEventListener("change", () => updateSetting(field.key, select.value));
    control.appendChild(select);
  } else if (field.type === "locked") {
    const input = document.createElement("input");
    input.type = "number";
    input.value = "1.0";
    input.disabled = true;
    control.appendChild(input);
  } else {
    const input = document.createElement("input");
    input.type = field.type === "range" ? "range" : field.type === "number" ? "number" : "text";
    if (field.min !== undefined) input.min = field.min;
    if (field.max !== undefined) input.max = field.max;
    if (field.step !== undefined) input.step = field.step;
    input.value = value;
    const readout = document.createElement("div");
    readout.className = "value";
    readout.textContent = field.type === "range" ? String(value) : "";
    input.addEventListener("input", () => {
      const next = field.type === "text" ? input.value : Number(input.value);
      updateSetting(field.key, next);
      if (field.type === "range") readout.textContent = String(next);
    });
    control.appendChild(input);
    if (field.type === "range") control.appendChild(readout);
  }

  const explain = document.createElement("p");
  explain.className = "explain";
  explain.textContent = field.explain;
  row.appendChild(control);
  row.appendChild(explain);
  return row;
}

function updateSetting(key, value) {
  state.settings[key] = value;
  saveSettings();
}

function setBusy(busy) {
  state.busy = busy;
  $("sendBtn").classList.toggle("stop", busy);
  $("sendBtn").textContent = busy ? "■" : "↑";
  $("sendBtn").setAttribute("aria-label", busy ? "Stop" : "Send");
  clearInterval(state.timer);
  if (busy) {
    const started = Date.now();
    state.timer = setInterval(() => {
      const el = document.querySelector(".bubble.pending .elapsed");
      if (el) el.textContent = Math.round((Date.now() - started) / 1000) + "s";
    }, 1000);
  }
}

function backendBase() {
  return ((state.settings.backendUrl || "").trim() || state.sameOrigin).replace(/\/$/, "");
}

async function detectSameOrigin() {
  if (!/^https?:$/.test(location.protocol)) return "";
  try {
    const res = await fetch(location.origin + "/studio/status.json", { cache: "no-store" });
    if (res.ok) return location.origin;
  } catch {}
  return "";
}

async function checkBackend() {
  if (!state.settings.backendUrl && !state.sameOrigin) state.sameOrigin = await detectSameOrigin();
  const base = backendBase();
  if (!base) {
    $("backendState").textContent = "Add the Kaggle Gradio URL in Settings";
    setGpu("off", "GPU unknown", "Paste the Gradio URL after the Kaggle model is running.");
    return false;
  }
  try {
    let model = "";
    const st = await fetch(base + "/studio/status.json", { cache: "no-store" }).catch(() => null);
    if (st && st.ok) {
      const info = await st.json();
      model = info.state;
    } else {
      const res = await fetch(base + "/gradio_api/info", { method: "GET" });
      if (!res.ok) throw new Error("bad status");
    }
    if (model === "loading") {
      $("backendState").textContent = "Model weights are loading on the GPU…";
      setGpu("", "GPU on, model loading", "Usually 1-3 minutes. You can already send a prompt; it waits for the model.");
      clearTimeout(state.pollTimer);
      state.pollTimer = setTimeout(checkBackend, 10000);
    } else if (model === "error") {
      $("backendState").textContent = "Model failed to load";
      setGpu("off", "Model load failed", "Check the Kaggle cell log, then run the cell again.");
    } else {
      $("backendState").textContent = "Connected to ACE-Step on Kaggle";
      setGpu("on", "GPU ready", "The Kaggle T4 is serving the model. Keep the notebook session running.");
    }
    return true;
  } catch {
    $("backendState").textContent = "Backend not reachable";
    setGpu("off", "GPU not reachable", "Start the Kaggle session, run the model cell, then paste the new Gradio URL.");
    return false;
  }
}

function setGpu(kind, label, note) {
  $("gpuDot").className = "dot " + kind;
  $("gpuLabel").textContent = label;
  $("gpuNote").textContent = note;
}

async function gpuAction(action) {
  setGpu("", action === "on" ? "Starting…" : "Stopping…", "Talking to the GPU control.");
  try {
    const res = await fetch("/api/gpu", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, sessionId: localStorage.getItem("ace-kaggle-session") || "" }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.sessionId) localStorage.setItem("ace-kaggle-session", String(data.sessionId));
      setGpu(data.running ? "on" : "off", data.label || "GPU updated", data.note || "");
      if (data.openNotebook) window.open(NOTEBOOK, "_blank", "noopener");
      return;
    }
  } catch {}
  window.open(NOTEBOOK, "_blank", "noopener");
  if (action === "on") {
    setGpu("", "Start session on Kaggle", "Open the notebook, start a T4 session, run the model cell, then paste the Gradio URL in Settings.");
  } else {
    setGpu("off", "Stop session on Kaggle", "This page cannot hold a Kaggle token. Stop the notebook session on Kaggle to turn the GPU off.");
  }
}

function blockedFile(file) {
  const name = (file && file.name ? file.name : "").toLowerCase();
  return name.includes("chandani") && name.includes("abhijay");
}

async function uploadToGradio(base, file) {
  const body = new FormData();
  body.append("files", file);
  const res = await fetch(base + "/gradio_api/upload", { method: "POST", body });
  if (!res.ok) throw new Error("File upload failed.");
  const paths = await res.json();
  const path = Array.isArray(paths) ? paths[0] : paths;
  return { path, orig_name: file.name, meta: { _type: "gradio.FileData" } };
}

async function callGenerate(base, prompt, fileData, settings) {
  const start = await fetch(base + "/gradio_api/call/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: [prompt, fileData, JSON.stringify(settings)] }),
    signal: state.abort.signal,
  });
  if (!start.ok) throw new Error("The backend did not accept the generate call. Relaunch the updated Kaggle cell.");
  const started = await start.json();
  const eventId = started.event_id;
  const stream = await fetch(base + "/gradio_api/call/generate/" + eventId, { signal: state.abort.signal });
  const text = await stream.text();
  const lines = text.split("\n");
  let payload = null;
  let event = "";
  let errorText = "";
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].startsWith("event:")) event = lines[i].slice(6).trim();
    if (lines[i].startsWith("data:")) {
      const raw = lines[i].slice(5).trim();
      if (event === "error") { errorText = raw && raw !== "null" ? raw : "The backend hit an error. Check the Kaggle cell log."; continue; }
      if (event === "complete" && raw && raw !== "[DONE]") payload = JSON.parse(raw);
    }
  }
  if (!payload && errorText) throw new Error(errorText);
  if (!payload) throw new Error("The backend returned no result. The Kaggle session may have stopped.");
  const data = payload.data || payload;
  return { reply: data[0], audio: data[1] };
}

function audioUrl(base, audio) {
  if (!audio) return "";
  if (typeof audio === "string") return audio.startsWith("http") ? audio : base + "/gradio_api/file=" + audio;
  if (audio.path) return base + "/gradio_api/file=" + audio.path;
  return audio.url || "";
}

async function sendPrompt(prompt, file, previous) {
  const chat = activeChat();
  const shown = prompt || (file ? "Attached " + file.name : "");
  if (!previous) {
    chat.messages.push({ role: "user", content: shown + (file ? "\n\nAttached: " + file.name : "") });
    if (chat.title === "New chat") chat.title = shown.slice(0, 36) || "Audio chat";
  }
  chat.messages.push({ role: "assistant", content: "Generating on the Kaggle GPU… ", pending: true });
  saveChats();
  render();
  setBusy(true);
  state.abort = new AbortController();
  try {
    const base = backendBase();
    if (!base) throw new Error("Add the Kaggle Gradio URL in Settings first.");
    if (file && blockedFile(file)) throw new Error("That commercial recording cannot be used here. Attach a track you created.");
    let fileData = null;
    if (file) fileData = await uploadToGradio(base, file);
    const result = await callGenerate(base, prompt, fileData, state.settings);
    const url = audioUrl(base, result.audio);
    chat.messages[chat.messages.length - 1] = {
      role: "assistant",
      content: result.reply || "Track ready.",
      audio: url,
      prompt,
    };
  } catch (error) {
    const message = error.name === "AbortError" ? "Stopped." : (error.message || "Generation failed.");
    chat.messages[chat.messages.length - 1] = { role: "assistant", content: message, prompt };
  }
  saveChats();
  setBusy(false);
  render();
}

function regenerate(message) {
  if (state.busy) return;
  const chat = activeChat();
  chat.messages.pop();
  sendPrompt(message.prompt || "", null, true);
}

$("newChat").addEventListener("click", () => {
  const chat = freshChat();
  state.chats.chats.unshift(chat);
  state.chats.active = chat.id;
  saveChats();
  render();
  $("sidebar").classList.remove("open");
});

$("composer").addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.busy) {
    if (state.abort) state.abort.abort();
    return;
  }
  const prompt = $("prompt").value.trim();
  if (!prompt && !state.file) return;
  const file = state.file;
  $("prompt").value = "";
  autosize();
  state.file = null;
  $("fileChip").hidden = true;
  $("fileInput").value = "";
  sendPrompt(prompt, file, false);
});

function autosize() {
  const box = $("prompt");
  box.style.height = "auto";
  box.style.height = Math.min(box.scrollHeight, 240) + "px";
  box.classList.toggle("scroll", box.scrollHeight > 240);
}
$("prompt").addEventListener("input", autosize);
$("lyricsBtn").addEventListener("click", () => {
  const box = $("prompt");
  if (!/lyrics:/i.test(box.value)) box.value = box.value.trimEnd() + LYRICS_TEMPLATE;
  autosize();
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
});

$("prompt").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    $("composer").requestSubmit();
  }
});

$("fileInput").addEventListener("change", () => {
  const file = $("fileInput").files[0];
  if (!file) return;
  if (blockedFile(file)) {
    state.file = null;
    $("fileChip").hidden = false;
    $("fileChip").textContent = "That commercial recording cannot be attached.";
    $("fileInput").value = "";
    return;
  }
  state.file = file;
  $("fileChip").hidden = false;
  $("fileChip").textContent = file.name;
});

$("openSettings").addEventListener("click", () => {
  $("sidebar").classList.remove("open");
  renderSettings();
  $("settingsOverlay").hidden = false;
});
$("closeSettings").addEventListener("click", () => {
  $("settingsOverlay").hidden = true;
  checkBackend();
});
$("settingsOverlay").addEventListener("click", (event) => {
  if (event.target.id === "settingsOverlay") $("settingsOverlay").hidden = true;
});
$("gpuOn").addEventListener("click", () => gpuAction("on"));
$("gpuOff").addEventListener("click", () => gpuAction("off"));
$("toggleSidebar").addEventListener("click", () => $("sidebar").classList.toggle("open"));

render();
autosize();
checkBackend();
