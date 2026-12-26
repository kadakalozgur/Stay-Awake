import { ensureSchema } from "./db.js";

const MAX_FAILED_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_DURATION_MS = 15 * 60 * 1000;

const encoder = new TextEncoder();

export async function getClientIpKey(request, salt = "") {
  const cfIp = request.headers.get("CF-Connecting-IP");
  const forwarded = request.headers.get("X-Forwarded-For");
  const rawIp = (cfIp || (forwarded ? forwarded.split(",")[0] : "") || "local").trim();

  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`ip:${salt}:${rawIp}`));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 16; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function checkLoginRateLimit(db, ipKey, nowMs = Date.now()) {
  await ensureSchema(db);
  const row = await db
    .prepare("SELECT attempts, window_start, blocked_until FROM rate_limits WHERE ip_key = ?")
    .bind(ipKey)
    .first();

  if (!row) {
    return { allowed: true, remaining: MAX_FAILED_ATTEMPTS, retryAfterSeconds: 0 };
  }

  const blockedUntil = Number(row.blocked_until || 0);
  if (blockedUntil > nowMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((blockedUntil - nowMs) / 1000));
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  const windowStart = Number(row.window_start || 0);
  if (nowMs - windowStart >= WINDOW_MS) {
    return { allowed: true, remaining: MAX_FAILED_ATTEMPTS, retryAfterSeconds: 0 };
  }

  const attempts = Number(row.attempts || 0);
  return {
    allowed: true,
    remaining: Math.max(0, MAX_FAILED_ATTEMPTS - attempts),
    retryAfterSeconds: 0
  };
}

export async function recordFailedLogin(db, ipKey, nowMs = Date.now()) {
  await ensureSchema(db);
  const row = await db
    .prepare("SELECT attempts, window_start, blocked_until FROM rate_limits WHERE ip_key = ?")
    .bind(ipKey)
    .first();

  let attempts = 1;
  let windowStart = nowMs;

  if (row) {
    const prevWindow = Number(row.window_start || 0);
    const prevBlockedUntil = Number(row.blocked_until || 0);
    if (prevBlockedUntil <= nowMs && nowMs - prevWindow < WINDOW_MS) {
      attempts = Number(row.attempts || 0) + 1;
      windowStart = prevWindow;
    }
  }

  const blocked = attempts >= MAX_FAILED_ATTEMPTS;
  const blockedUntil = blocked ? nowMs + BLOCK_DURATION_MS : 0;

  await db
    .prepare(
      `INSERT INTO rate_limits (ip_key, attempts, window_start, blocked_until)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(ip_key) DO UPDATE SET
         attempts = excluded.attempts,
         window_start = excluded.window_start,
         blocked_until = excluded.blocked_until`
    )
    .bind(ipKey, attempts, windowStart, blockedUntil)
    .run();

  return {
    blocked,
    remaining: Math.max(0, MAX_FAILED_ATTEMPTS - attempts),
    retryAfterSeconds: blocked ? Math.ceil(BLOCK_DURATION_MS / 1000) : 0
  };
}

export async function clearLoginRateLimit(db, ipKey) {
  await ensureSchema(db);
  await db.prepare("DELETE FROM rate_limits WHERE ip_key = ?").bind(ipKey).run();
}
