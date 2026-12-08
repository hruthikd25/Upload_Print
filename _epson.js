// Shared helpers. Files starting with "_" are not exposed as routes by Vercel.
const { Redis } = require("@upstash/redis");

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});

const AUTH_URL = "https://auth.epsonconnect.com/auth";
const API_URL = "https://api.epsonconnect.com/api/2/printing";

const REFRESH_KEY = "epson:refresh_token";
const ACCESS_KEY = "epson:access_token";
const LOCK_KEY = "epson:refresh_lock";

function basicAuth() {
  const raw = `${process.env.EPSON_CLIENT_ID}:${process.env.EPSON_CLIENT_SECRET}`;
  return "Basic " + Buffer.from(raw).toString("base64");
}

async function tokenRequest(params) {
  const res = await fetch(`${AUTH_URL}/token`, {
    method: "POST",
    headers: {
      Authorization: basicAuth(),
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(params).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Epson token error (${res.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

async function saveTokens(data) {
  if (data.refresh_token) await redis.set(REFRESH_KEY, data.refresh_token);
  const ttl = Math.max(60, (data.expires_in || 3600) - 120);
  await redis.set(ACCESS_KEY, data.access_token, { ex: ttl });
}

// Returns a valid device access token, refreshing only when needed.
async function getAccessToken() {
  const cached = await redis.get(ACCESS_KEY);
  if (cached) return cached;

  // Simple lock so two simultaneous requests don't both use the same refresh token.
  const gotLock = await redis.set(LOCK_KEY, "1", { nx: true, ex: 20 });
  if (!gotLock) {
    await new Promise((r) => setTimeout(r, 2000));
    const retry = await redis.get(ACCESS_KEY);
    if (retry) return retry;
  }

  try {
    const refresh = await redis.get(REFRESH_KEY);
    if (!refresh) throw new Error("NOT_LINKED: owner has not authorized the printer yet.");
    const data = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh });
    await saveTokens(data);
    return data.access_token;
  } finally {
    await redis.del(LOCK_KEY);
  }
}

function apiHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    "x-api-key": process.env.EPSON_API_KEY,
  };
}

async function readBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

module.exports = {
  redis, AUTH_URL, API_URL, tokenRequest, saveTokens,
  getAccessToken, apiHeaders, readBody,
};
