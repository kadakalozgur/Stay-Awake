import { validateTargetUrl } from "./urlGuard.js";

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST"]);
const MAX_NAME_LENGTH = 80;
const MAX_HEADERS = 10;
const MAX_HEADER_KEY_LENGTH = 100;
const MAX_HEADER_VALUE_LENGTH = 1000;
const MAX_JSON_BYTES = 16384;
const HEADER_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const FORBIDDEN_HEADER_NAMES = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "keep-alive"
]);

export async function parseJsonBody(request) {
  const raw = await request.text();
  if (!raw) {
    return { ok: true, data: {} };
  }
  if (raw.length > MAX_JSON_BYTES) {
    return { ok: false, code: "PAYLOAD_TOO_LARGE", error: "İstek gövdesi çok büyük." };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, code: "INVALID_JSON", error: "Geçersiz JSON nesnesi." };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, code: "INVALID_JSON", error: "Geçersiz JSON formatı." };
  }
}

export function validateTargetPayload(raw) {
  if (!raw || typeof raw !== "object") {
    return { ok: false, code: "INVALID_BODY", error: "Geçersiz hedef verisi." };
  }

  const name = String(raw.name || "").trim();
  if (!name || name.length > MAX_NAME_LENGTH) {
    return {
      ok: false,
      code: "INVALID_NAME",
      error: "Hedef adı 1 ile 80 karakter arasında olmalıdır."
    };
  }

  const urlCheck = validateTargetUrl(raw.url);
  if (!urlCheck.ok) {
    return urlCheck;
  }

  const method = String(raw.method || "GET").trim().toUpperCase();
  if (!ALLOWED_METHODS.has(method)) {
    return {
      ok: false,
      code: "INVALID_METHOD",
      error: "HTTP metodu yalnızca GET, HEAD veya POST olabilir."
    };
  }

  const intervalMinutes = Number(raw.intervalMinutes);
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 10080) {
    return {
      ok: false,
      code: "INVALID_INTERVAL",
      error: "Kontrol sıklığı 1 ile 10080 dakika arasında tam sayı olmalıdır."
    };
  }

  const timeoutSeconds = raw.timeoutSeconds === undefined ? 10 : Number(raw.timeoutSeconds);
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 3 || timeoutSeconds > 60) {
    return {
      ok: false,
      code: "INVALID_TIMEOUT",
      error: "Zaman aşımı süresi 3 ile 60 saniye arasında olmalıdır."
    };
  }

  const headers = [];
  if (raw.headers !== undefined) {
    if (!Array.isArray(raw.headers)) {
      return { ok: false, code: "INVALID_HEADERS", error: "Özel header alanı liste olmalıdır." };
    }
    if (raw.headers.length > MAX_HEADERS) {
      return {
        ok: false,
        code: "TOO_MANY_HEADERS",
        error: "En fazla 10 özel header eklenebilir."
      };
    }

    for (const item of raw.headers) {
      if (!item || typeof item !== "object") {
        return { ok: false, code: "INVALID_HEADERS", error: "Geçersiz header formatı." };
      }
      const key = String(item.key || "").trim();
      const value = String(item.value || "").trim();
      if (!key && !value) {
        continue;
      }
      if (!key || key.length > MAX_HEADER_KEY_LENGTH || !HEADER_NAME_REGEX.test(key)) {
        return { ok: false, code: "INVALID_HEADER_NAME", error: "Geçersiz özel header adı." };
      }
      const lower = key.toLowerCase();
      if (FORBIDDEN_HEADER_NAMES.has(lower) || lower.startsWith("cf-")) {
        return { ok: false, code: "FORBIDDEN_HEADER", error: "Bu özel header kullanılamaz." };
      }
      if (value.length > MAX_HEADER_VALUE_LENGTH) {
        return { ok: false, code: "INVALID_HEADER_VALUE", error: "Header değeri çok uzun." };
      }
      headers.push({ key, value });
    }
  }

  const acceptAuthStatus = Boolean(raw.acceptAuthStatus);

  return {
    ok: true,
    data: {
      name,
      url: urlCheck.url,
      method,
      intervalMinutes,
      timeoutSeconds,
      headers,
      acceptAuthStatus
    }
  };
}

export function sanitizeTargetForPublic(target) {
  let cleanUrl = target.url;
  try {
    const parsed = new URL(target.url);
    cleanUrl = `${parsed.origin}${parsed.pathname}`;
  } catch {
  }

  return {
    id: target.id,
    name: target.name,
    url: cleanUrl,
    method: target.method,
    intervalMinutes: target.intervalMinutes,
    timeoutSeconds: target.timeoutSeconds,
    headers: [],
    acceptAuthStatus: Boolean(target.acceptAuthStatus),
    paused: target.paused,
    lastCheckedAt: target.lastCheckedAt,
    logs: Array.isArray(target.logs) ? target.logs : []
  };
}
