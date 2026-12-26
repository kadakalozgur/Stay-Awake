import { validateTargetUrl } from "./urlGuard.js";

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST"]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const MAX_REDIRECTS = 3;

const FORBIDDEN_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "keep-alive"
]);

function normalizeMethod(method) {
  const upper = String(method || "GET").toUpperCase();
  return ALLOWED_METHODS.has(upper) ? upper : "GET";
}

function normalizeTimeoutSeconds(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 10;
  }
  return Math.max(3, Math.min(60, Math.round(num)));
}

function buildRequestHeaders(customHeaders, includeCustom) {
  const headers = new Headers();
  headers.set("User-Agent", "Stay-Awake/1.0");
  headers.set("Cache-Control", "no-cache");

  if (!includeCustom || !Array.isArray(customHeaders)) {
    return headers;
  }

  for (const item of customHeaders) {
    if (!item || typeof item.key !== "string") {
      continue;
    }
    const key = item.key.trim();
    const lower = key.toLowerCase();
    if (!key || FORBIDDEN_HEADERS.has(lower) || lower.startsWith("cf-")) {
      continue;
    }
    const value = typeof item.value === "string" ? item.value : String(item.value ?? "");
    try {
      headers.set(key, value);
    } catch {
    }
  }

  return headers;
}

function isHealthyStatus(status, acceptAuthStatus) {
  if (status >= 200 && status < 400) {
    return true;
  }
  if (acceptAuthStatus && (status === 401 || status === 403)) {
    return true;
  }
  return false;
}

async function cancelBodySafely(response) {
  try {
    if (response && response.body) {
      await response.body.cancel();
    }
  } catch {
  }
}

export async function checkTarget(target, options = {}) {
  const fetchFn = options.fetchFn || fetch;
  const nowFn = options.nowFn || Date.now;
  const startedAt = nowFn();

  const initialValidation = validateTargetUrl(target.url);
  if (!initialValidation.ok) {
    return {
      checkedAtMs: startedAt,
      ok: false,
      status: 0,
      durationMs: 0,
      error: initialValidation.error
    };
  }

  const timeoutSeconds = normalizeTimeoutSeconds(target.timeoutSeconds);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutSeconds * 1000);

  let currentUrl = initialValidation.url;
  const initialOrigin = new URL(currentUrl).origin;
  let method = normalizeMethod(target.method);

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const sameOrigin = new URL(currentUrl).origin === initialOrigin;
      const headers = buildRequestHeaders(target.headers, sameOrigin);

      const response = await fetchFn(currentUrl, {
        method,
        headers,
        redirect: "manual",
        signal: controller.signal
      });

      const status = response.status;
      const location = response.headers.get("location");
      await cancelBodySafely(response);

      if (REDIRECT_STATUSES.has(status) && location && hop < MAX_REDIRECTS) {
        let nextUrl;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return {
            checkedAtMs: nowFn(),
            ok: false,
            status,
            durationMs: Math.max(1, nowFn() - startedAt),
            error: "Geçersiz yönlendirme adresi."
          };
        }

        const nextValidation = validateTargetUrl(nextUrl);
        if (!nextValidation.ok) {
          return {
            checkedAtMs: nowFn(),
            ok: false,
            status: 0,
            durationMs: Math.max(1, nowFn() - startedAt),
            error: "Yönlendirme adresi güvenlik nedeniyle engellendi."
          };
        }

        currentUrl = nextValidation.url;
        if (status === 303 && method === "POST") {
          method = "GET";
        }
        continue;
      }

      const durationMs = Math.max(1, nowFn() - startedAt);
      const ok = isHealthyStatus(status, Boolean(target.acceptAuthStatus));
      const statusText = response.statusText ? ` ${response.statusText}` : "";

      return {
        checkedAtMs: nowFn(),
        ok,
        status,
        durationMs,
        error: ok ? "" : `HTTP ${status}${statusText}`
      };
    }

    return {
      checkedAtMs: nowFn(),
      ok: false,
      status: 0,
      durationMs: Math.max(1, nowFn() - startedAt),
      error: "Çok fazla yönlendirme tespit edildi."
    };
  } catch (err) {
    const durationMs = Math.max(1, nowFn() - startedAt);
    const timedOut = err && err.name === "AbortError";
    return {
      checkedAtMs: nowFn(),
      ok: false,
      status: 0,
      durationMs,
      error: timedOut
        ? `Bağlantı zaman aşımına uğradı (${timeoutSeconds} sn)`
        : String(err && err.message ? err.message : "Bağlantı hatası").slice(0, 200)
    };
  } finally {
    clearTimeout(timer);
  }
}
