const { createHash, createHmac, randomUUID } = require("node:crypto");

let accessTokenCache = null;
const kitTokenCache = new Map();

function isSameOrigin(req) {
  const host = String(req.headers.host || "").toLowerCase();
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  if (origin) {
    try { return new URL(origin).host.toLowerCase() === host; } catch { return false; }
  }
  if (referer) {
    try { return new URL(referer).host.toLowerCase() === host; } catch { return false; }
  }
  return req.headers["sec-fetch-site"] === "same-origin";
}

function makeSystem() {
  const appId = process.env.IMOU_APP_ID;
  const appSecret = process.env.IMOU_APP_SECRET;
  if (!appId || !appSecret) throw new Error("Imou credentials are not configured in this Vercel project.");
  const time = Math.floor(Date.now() / 1000);
  const nonce = randomUUID();
  const password = createHash("sha256").update(appSecret, "utf8").digest("hex").toLowerCase();
  const sign = createHmac("sha256", password)
    .update(`time:${time},nonce:${nonce},appSecret:${appSecret}`, "utf8")
    .digest("base64");
  return { ver: "1.0", appId, sign, time, nonce };
}

async function imouRequest(method, params = {}) {
  const response = await fetch(`https://openapi-sg.easy4ip.com/openapi/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system: makeSystem(), id: randomUUID(), params }),
    cache: "no-store"
  });
  let payload;
  try { payload = await response.json(); }
  catch { throw new Error("Imou returned an unreadable response."); }
  if (!response.ok) throw new Error(`Imou request failed (HTTP ${response.status}).`);
  const result = payload && payload.result;
  if (!result || result.code !== "0" || !result.data) {
    throw new Error(`Imou API ${(result && result.code) || "UNKNOWN"}: ${(result && result.msg) || "Request failed"}`);
  }
  return result.data;
}

async function getAdministratorToken(forceRefresh = false) {
  if (!forceRefresh && accessTokenCache && accessTokenCache.expiresAt > Date.now() + 60000) {
    return accessTokenCache.value;
  }
  const data = await imouRequest("accessToken");
  if (!data.accessToken) throw new Error("Imou did not return an administrator token.");
  const lifetime = Math.max(60, Number(data.expireTime) || 259200);
  accessTokenCache = { value: data.accessToken, expiresAt: Date.now() + lifetime * 1000 - 60000 };
  return data.accessToken;
}

async function getLiveKitToken(deviceId, channelId) {
  const key = `${deviceId}:${channelId}`;
  const cached = kitTokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 30000) return cached.value;

  let adminToken = await getAdministratorToken();
  let data;
  const requestToken = (token) => imouRequest("getKitToken", {
    token, deviceId, channelId, type: "1"
  });
  try {
    data = await requestToken(adminToken);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("TK1002")) throw error;
    adminToken = await getAdministratorToken(true);
    data = await requestToken(adminToken);
  }
  if (!data.kitToken) throw new Error("Imou did not return a live player token.");
  const lifetime = Math.max(60, Number(data.expireTime) || 7200);
  kitTokenCache.set(key, {
    value: data.kitToken,
    expiresAt: Date.now() + Math.min(lifetime, 3300) * 1000
  });
  return data.kitToken;
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Vary", "Origin");
  if (!isSameOrigin(req)) return res.status(403).json({ error: "Same-origin camera access required." });
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const branchId = String(req.query.branchId || "rasson-1").toLowerCase();
  const cameraNumber = Math.max(1, Math.min(20, Number(req.query.cameraNumber) || 1));
  const branchKey = ({
    "rasson-1": "RASSON1",
    "rasson-3": "RASSON3",
    "rasson-4": "RASSON4"
  })[branchId];
  if (!branchKey) return res.status(400).json({ error: "Unsupported Imou branch." });

  const deviceId = branchId === "rasson-1"
    ? (process.env[`IMOU_DEVICE_ID_${cameraNumber}`] || (cameraNumber === 1 ? process.env.IMOU_DEVICE_ID : undefined))
    : process.env[`IMOU_${branchKey}_ID_${cameraNumber}`];
  const channelId = branchId === "rasson-1"
    ? (process.env[`IMOU_CHANNEL_ID_${cameraNumber}`] || process.env.IMOU_CHANNEL_ID || "0")
    : (process.env[`IMOU_${branchKey}_CHANNEL_${cameraNumber}`] || "0");

  if (!process.env.IMOU_APP_ID || !process.env.IMOU_APP_SECRET || !deviceId) {
    const variable = branchId === "rasson-1" ? `IMOU_DEVICE_ID_${cameraNumber}` : `IMOU_${branchKey}_ID_${cameraNumber}`;
    return res.status(503).json({ error: `Camera ${cameraNumber} is not configured. Check ${variable} and shared Imou credentials in this Vercel project.` });
  }

  try {
    const token = await getLiveKitToken(deviceId, channelId);
    return res.status(200).json({ token, deviceId, channelId, type: 1, streamId: 1 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to authorize Imou camera.";
    return res.status(502).json({ error: message });
  }
};
