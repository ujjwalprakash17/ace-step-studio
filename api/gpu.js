const NOTEBOOK = "https://www.kaggle.com/code/ujjwalprakashjha/ace-step-1-5-music-generation/edit";
const USER = process.env.KAGGLE_USERNAME || "ujjwalprakashjha";
const SLUG = process.env.KAGGLE_KERNEL || "ace-step-1-5-music-generation";

function authHeader() {
  const token = process.env.KAGGLE_API_TOKEN;
  if (token) return "Bearer " + token;
  const key = process.env.KAGGLE_KEY;
  if (!key) return "";
  return "Basic " + Buffer.from(USER + ":" + key).toString("base64");
}

async function kaggle(path, options = {}) {
  const auth = authHeader();
  if (!auth) {
    const error = new Error("Kaggle credentials are not configured on the server.");
    error.status = 503;
    throw error;
  }
  const res = await fetch("https://www.kaggle.com" + path, {
    ...options,
    headers: {
      Authorization: auth,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    const error = new Error(data.message || data.error || "Kaggle request failed.");
    error.status = res.status;
    throw error;
  }
  return data;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch (error) { reject(error); }
    });
    req.on("error", reject);
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.status(204).end();

  try {
    if (req.method === "GET") {
      if (!authHeader()) {
        return res.status(200).json({
          configured: false,
          running: false,
          label: "GPU control needs a server secret",
          note: "Add KAGGLE_KEY in Vercel. The token stays on the server.",
          notebook: NOTEBOOK,
        });
      }
      const status = await kaggle(`/api/v1/kernels/status?userName=${encodeURIComponent(USER)}&kernelSlug=${encodeURIComponent(SLUG)}`);
      const running = String(status.status || "").toUpperCase() === "RUNNING";
      return res.status(200).json({
        configured: true,
        running,
        status: status.status,
        label: running ? "Kaggle run is active" : "Kaggle run is " + (status.status || "idle"),
        note: status.failureMessage || "This status is the latest Kaggle kernel run, not the browser tab.",
        notebook: NOTEBOOK,
      });
    }

    if (req.method !== "POST") return res.status(405).json({ error: "Use GET or POST." });
    const body = typeof req.body === "object" && req.body ? req.body : await readBody(req);
    const action = body.action;

    if (!authHeader()) {
      return res.status(200).json({
        configured: false,
        running: false,
        openNotebook: true,
        label: action === "off" ? "Stop the session on Kaggle" : "Start the session on Kaggle",
        note: "No Kaggle token is stored in this public page. Use the notebook to turn the T4 on or off.",
        notebook: NOTEBOOK,
      });
    }

    if (action === "on") {
      const started = await kaggle(`/api/v1/kernels/create-session/${encodeURIComponent(USER + "/" + SLUG)}`, {
        method: "POST",
        body: JSON.stringify({
          slug: USER + "/" + SLUG,
          language: "python",
          kernel_type: "notebook",
          machine_shape: "NvidiaTeslaT4",
          enable_internet: true,
        }),
      });
      return res.status(200).json({
        configured: true,
        running: true,
        openNotebook: true,
        sessionId: started.kernelSessionId || started.sessionId || "",
        label: "GPU session requested",
        note: "Kaggle accepted the T4 session request. Open the notebook and run the model cell so the Gradio URL appears.",
        notebook: NOTEBOOK,
        detail: started,
      });
    }

    if (action === "off") {
      const sessionId = Number(body.sessionId || 0);
      if (!sessionId) {
        return res.status(200).json({
          configured: true,
          running: false,
          openNotebook: true,
          label: "Stop the session on Kaggle",
          note: "Kaggle did not give this page a session id, so the GPU has to be stopped from the notebook.",
          notebook: NOTEBOOK,
        });
      }
      await kaggle(`/api/v1/kernels/cancel-session/${sessionId}`, { method: "POST", body: "{}" });
      return res.status(200).json({
        configured: true,
        running: false,
        label: "GPU stop requested",
        note: "Kaggle was asked to cancel that session.",
        notebook: NOTEBOOK,
      });
    }

    return res.status(400).json({ error: "action must be on or off." });
  } catch (error) {
    return res.status(error.status || 500).json({
      error: error.message || "GPU request failed.",
      openNotebook: true,
      notebook: NOTEBOOK,
    });
  }
};
