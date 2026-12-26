const SESSION_COOKIE_NAME = "stay_awake_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24;
const KEY_DOMAIN_PREFIX = "stay-awake-session-v1:";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function sha256Bytes(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(String(text || "")));
  return new Uint8Array(digest);
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(KEY_DOMAIN_PREFIX + secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function verifyAccessKey(candidate, expected) {
  const input = String(candidate || "").trim();
  const secret = String(expected || "").trim();
  if (!input || !secret) {
    return false;
  }

  const [a, b] = await Promise.all([sha256Bytes(input), sha256Bytes(secret)]);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function createSessionToken(secret, options = {}) {
  const nowSec = Math.floor((options.nowMs || Date.now()) / 1000);
  const ttl = Number(options.ttlSeconds) || SESSION_TTL_SECONDS;
  const payload = {
    v: 1,
    iat: nowSec,
    exp: nowSec + ttl
  };

  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadB64));
  const sigB64 = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(token, secret, options = {}) {
  if (!token || !secret || typeof token !== "string") {
    return false;
  }

  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return false;
  }

  try {
    const [payloadB64, sigB64] = parts;
    const key = await importHmacKey(secret);
    const sigBytes = base64UrlToBytes(sigB64);
    const validSig = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(payloadB64));
    if (!validSig) {
      return false;
    }

    const payload = JSON.parse(decoder.decode(base64UrlToBytes(payloadB64)));
    const nowSec = Math.floor((options.nowMs || Date.now()) / 1000);
    return Boolean(payload && payload.v === 1 && Number(payload.exp) > nowSec);
  } catch {
    return false;
  }
}

export function readSessionCookie(request) {
  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader) {
    return null;
  }

  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) {
      continue;
    }
    const name = pair.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      return pair.slice(idx + 1).trim();
    }
  }
  return null;
}

function isHttpsRequest(request) {
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return true;
  }
}

export function buildSessionCookie(token, request, maxAgeSeconds) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax"
  ];
  if (typeof maxAgeSeconds === "number") {
    parts.push(`Max-Age=${maxAgeSeconds}`);
  }
  if (isHttpsRequest(request)) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildClearSessionCookie(request) {
  return buildSessionCookie("", request, 0);
}

export async function isAuthenticatedRequest(request, env) {
  const secret = env && env.ACCESS_KEY ? String(env.ACCESS_KEY).trim() : "";
  if (!secret) {
    return false;
  }
  const token = readSessionCookie(request);
  return verifySessionToken(token, secret);
}

export function isPublicStatusEnabled(env) {
  return String((env && env.PUBLIC_STATUS) || "false").trim().toLowerCase() === "true";
}
