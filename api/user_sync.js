import { firebaseConfig } from "../firebaseConfig.js";

const MAX_BODY_BYTES = 900_000;
const MAX_FILES = 100;
const MAX_SCHEDULES = 100;
const PROVIDERS = new Set(["gemini", "openai", "claude", "openrouter", "groq"]);

function getKvSettings() {
  const url = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL ?? "").trim().replace(/\/$/, "");
  const token = (process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN ?? "").trim();
  return url && token ? { url, token } : null;
}

async function verifyFirebaseToken(req) {
  const authorization = req.headers.authorization;
  const match = typeof authorization === "string" ? authorization.match(/^Bearer\s+(.+)$/i) : null;
  if (!match) return null;

  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Referer: "https://vaii-two.vercel.app/"
    },
    body: JSON.stringify({ idToken: match[1] }),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) return null;
  const data = await response.json();
  const uid = data.users?.[0]?.localId;
  return typeof uid === "string" && uid ? uid : null;
}

async function kvCommand(settings, ...args) {
  const response = await fetch(settings.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`KV returned HTTP ${response.status}.`);
  const data = await response.json();
  if (data.error) throw new Error(`KV command failed: ${data.error}`);
  return data.result;
}

function parseBody(body) {
  if (typeof body === "string") {
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) return { error: "Request body is too large." };
    try {
      body = JSON.parse(body);
    } catch {
      return { error: "Request body must be valid JSON." };
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Request body must be a JSON object." };
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_BODY_BYTES) return { error: "Request body is too large." };
  return { body };
}

function validateUserConfig(input) {
  if (input.apiKey !== undefined && (typeof input.apiKey !== "string" || input.apiKey.length > 4096)) {
    return "API key must be a string no longer than 4096 characters.";
  }
  if (input.provider !== undefined && !PROVIDERS.has(input.provider)) return "Unsupported model provider.";
  if (input.model !== undefined && (typeof input.model !== "string" || input.model.length > 160)) {
    return "Model must be a string no longer than 160 characters.";
  }
  if (input.rules !== undefined && (typeof input.rules !== "string" || input.rules.length > 20_000)) {
    return "Rules must be a string no longer than 20000 characters.";
  }
  if (input.profile !== undefined && (!input.profile || typeof input.profile !== "object" || Array.isArray(input.profile))) {
    return "Profile must be a JSON object.";
  }
  if (input.schedules !== undefined && (!Array.isArray(input.schedules) || input.schedules.length > MAX_SCHEDULES)) {
    return `Schedules must be an array of at most ${MAX_SCHEDULES} entries.`;
  }
  if (input.files !== undefined && (!input.files || typeof input.files !== "object" || Array.isArray(input.files) || Object.keys(input.files).length > MAX_FILES)) {
    return `Files must be an object containing at most ${MAX_FILES} entries.`;
  }
  if (input.longterm_memory !== undefined && (!input.longterm_memory || typeof input.longterm_memory !== "object" || Array.isArray(input.longterm_memory))) {
    return "Long-term memory must be a JSON object.";
  }
  if (input.schedules) {
    for (const schedule of input.schedules) {
      if (!schedule || typeof schedule.id !== "string" || schedule.id.length > 100
        || typeof schedule.prompt !== "string" || schedule.prompt.length > 4000
        || !Number.isInteger(Number(schedule.intervalMinutes)) || Number(schedule.intervalMinutes) < 1
        || typeof schedule.enabled !== "boolean") {
        return "Each schedule needs an id, prompt, positive interval, and enabled flag.";
      }
    }
  }
  if (input.files) {
    for (const [filename, content] of Object.entries(input.files)) {
      if (!filename || filename.length > 180 || typeof content !== "string") return "File names and contents must be valid strings.";
    }
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  let uid;
  try {
    uid = await verifyFirebaseToken(req);
  } catch (error) {
    console.error("Firebase token verification failed:", error);
    return res.status(502).json({ error: "Firebase authentication verification is unavailable." });
  }
  if (!uid) return res.status(401).json({ error: "A valid Firebase ID token is required." });

  const settings = getKvSettings();
  if (!settings) return res.status(503).json({ error: "Vercel KV credentials are not configured." });

  try {
    const key = `agent:user:${uid}`;
    if (req.method === "GET") {
      const result = await kvCommand(settings, "GET", key);
      const user = typeof result === "string" ? JSON.parse(result) : result;
      return res.status(200).json({ user: user || null });
    }

    const parsed = parseBody(req.body);
    if (parsed.error) return res.status(413).json({ error: parsed.error });
    const validationError = validateUserConfig(parsed.body);
    if (validationError) return res.status(400).json({ error: validationError });

    const user = {
      provider: parsed.body.provider || "gemini",
      apiKey: parsed.body.apiKey || "",
      model: parsed.body.model || "gemini-pro-latest",
      rules: parsed.body.rules || "",
      profile: parsed.body.profile || {},
      active: parsed.body.active === true && Boolean(parsed.body.apiKey),
      schedules: parsed.body.schedules || [],
      files: parsed.body.files || {},
      longterm_memory: parsed.body.longterm_memory || {},
      updatedAt: new Date().toISOString()
    };
    await kvCommand(settings, "SET", key, JSON.stringify(user));
    await kvCommand(settings, "SADD", "all_agent_users", uid);
    return res.status(200).json({ success: true, userId: uid });
  } catch (error) {
    console.error("VAII Build KV sync failed:", error);
    return res.status(502).json({ error: "VAII Build cloud sync failed." });
  }
}
