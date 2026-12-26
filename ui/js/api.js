const STORAGE_KEYS = {
  targets: "stay_awake_targets",
  session: "stay_awake_session",
  theme: "stay_awake_theme",
  lang: "stay_awake_lang",
  sort: "stay_awake_sort"
};

const PRESET_MINUTES = [5, 10, 15, 30, 60, 360, 720, 1440];

const TEMPLATES = {
  azure: {
    name: { tr: "Azure Free API", en: "Azure Free API" },
    url: "https://uygulaman.azurewebsites.net/api/health",
    method: "GET",
    intervalMinutes: 15,
    timeoutSeconds: 15,
    headers: [{ key: "x-health-key", value: "" }]
  },
  render: {
    name: { tr: "Render Web Servisi", en: "Render Web Service" },
    url: "https://servisin.onrender.com/health",
    method: "GET",
    intervalMinutes: 10,
    timeoutSeconds: 20,
    headers: []
  },
  supabase: {
    name: { tr: "Supabase Veritabanı", en: "Supabase Database" },
    url: "https://proje-id.supabase.co/rest/v1/",
    method: "GET",
    intervalMinutes: 720,
    timeoutSeconds: 15,
    headers: [{ key: "apikey", value: "" }]
  },
  site: {
    name: { tr: "Web Sitesi", en: "Website" },
    url: "https://ornekalanadi.com",
    method: "HEAD",
    intervalMinutes: 5,
    timeoutSeconds: 10,
    headers: []
  }
};

function isPreviewEnvironment() {
  return typeof window !== "undefined" && window.location && window.location.protocol === "file:";
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function generateId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "t_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

function buildSeedLogs(count, intervalMinutes, baseMs, varianceMs, failures) {
  const now = Date.now();
  const logs = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const offsetMs = i * intervalMinutes * 60 * 1000 + Math.floor(Math.random() * 45000);
    const timestamp = new Date(now - offsetMs).toISOString();
    const failSpec = failures && failures[i];
    if (failSpec) {
      logs.push({
        timestamp,
        ok: false,
        status: failSpec.status,
        durationMs: failSpec.durationMs,
        error: failSpec.error
      });
    } else {
      const jitter = Math.floor((Math.random() - 0.35) * varianceMs);
      const durationMs = Math.max(24, baseMs + jitter);
      logs.push({
        timestamp,
        ok: true,
        status: 200,
        durationMs,
        error: ""
      });
    }
  }
  return logs;
}

function createInitialTargets() {
  return [
    {
      id: "seed-azure-api",
      name: "Portföy API (Azure F1)",
      url: "https://portfoy-api.azurewebsites.net/api/health",
      method: "GET",
      intervalMinutes: 15,
      timeoutSeconds: 15,
      headers: [{ key: "x-health-key", value: "sa_live_9821" }],
      paused: false,
      logs: buildSeedLogs(24, 15, 210, 85, null)
    },
    {
      id: "seed-supabase-db",
      name: "Supabase Üretim DB",
      url: "https://demo-proje.supabase.co/rest/v1/",
      method: "GET",
      intervalMinutes: 720,
      timeoutSeconds: 15,
      headers: [{ key: "apikey", value: "sb_publishable_demo_key" }],
      paused: false,
      logs: buildSeedLogs(24, 720, 112, 48, null)
    },
    {
      id: "seed-render-billing",
      name: "Fatura Servisi (Render Free)",
      url: "https://fatura-servisi.onrender.com/ping",
      method: "GET",
      intervalMinutes: 10,
      timeoutSeconds: 20,
      headers: [],
      paused: false,
      logs: buildSeedLogs(24, 10, 290, 120, {
        0: { status: 0, durationMs: 20000, error: "Bağlantı zaman aşımına uğradı (20 sn)" },
        1: { status: 503, durationMs: 1240, error: "HTTP 503 Service Unavailable" }
      })
    },
    {
      id: "seed-blog",
      name: "Kişisel Blog",
      url: "https://blog.ornekalanadi.dev",
      method: "HEAD",
      intervalMinutes: 30,
      timeoutSeconds: 10,
      headers: [],
      paused: false,
      logs: buildSeedLogs(24, 30, 58, 30, null)
    },
    {
      id: "seed-staging",
      name: "Staging Webhook Sunucusu",
      url: "https://staging-hook.onrender.com/health",
      method: "POST",
      intervalMinutes: 60,
      timeoutSeconds: 15,
      headers: [],
      paused: true,
      logs: buildSeedLogs(16, 60, 210, 80, {
        3: { status: 502, durationMs: 890, error: "HTTP 502 Bad Gateway" }
      })
    }
  ];
}

function readStoredTargets() {
  const raw = localStorage.getItem(STORAGE_KEYS.targets);
  if (raw === null) {
    const seeded = createInitialTargets();
    localStorage.setItem(STORAGE_KEYS.targets, JSON.stringify(seeded));
    return seeded;
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredTargets(targets) {
  localStorage.setItem(STORAGE_KEYS.targets, JSON.stringify(targets));
}

function simulateCheck(target) {
  const urlLower = target.url.toLowerCase();
  const forceFail = urlLower.includes("fail") || urlLower.includes("hata") || urlLower.includes("503");
  const lastLog = target.logs[target.logs.length - 1];
  const failChance = forceFail ? 1 : lastLog && !lastLog.ok ? 0.25 : 0.08;
  const failed = Math.random() < failChance;

  if (failed) {
    const timedOut = Math.random() < 0.4;
    if (timedOut) {
      return {
        timestamp: new Date().toISOString(),
        ok: false,
        status: 0,
        durationMs: target.timeoutSeconds * 1000,
        error: t("errTimeoutDetail", { sec: target.timeoutSeconds })
      };
    }
    const status = Math.random() < 0.6 ? 503 : 500;
    return {
      timestamp: new Date().toISOString(),
      ok: false,
      status,
      durationMs: Math.floor(320 + Math.random() * 900),
      error: status === 503 ? "HTTP 503 Service Unavailable" : "HTTP 500 Internal Server Error"
    };
  }

  const base = target.method === "HEAD" ? 65 : 155;
  const durationMs = Math.floor(base + Math.random() * 165);
  return {
    timestamp: new Date().toISOString(),
    ok: true,
    status: 200,
    durationMs,
    error: ""
  };
}

function mapApiErrorMessage(code, data) {
  if (code === "RATE_LIMITED") {
    const mins = Math.max(1, Math.ceil((Number(data.retryAfterSeconds) || 60) / 60));
    return t("errRateLimited", { min: mins });
  }
  if (code === "INVALID_KEY") {
    if (typeof data.remaining === "number" && data.remaining > 0) {
      return t("errInvalidKeyRemaining", { count: data.remaining });
    }
    return t("errInvalidKey");
  }
  if (code === "EMPTY_KEY") return t("errKeyEmpty");
  if (code === "UNAUTHORIZED") return t("errUnauthorized");
  if (code === "SETUP_INCOMPLETE") return t("errSetupIncomplete");
  if (code === "BLOCKED_HOST") return t("errBlockedHost");
  if (code === "INVALID_URL") return t("errUrlInvalid");
  if (code === "INVALID_PROTOCOL") return t("errUrlProtocol");
  if (code === "CREDENTIALS_NOT_ALLOWED") return t("errUrlCredentials");
  if (code === "FORBIDDEN_HEADER" || code === "INVALID_HEADER_NAME") return t("errForbiddenHeader");
  if (code === "NOT_FOUND") return t("errNotFound");
  return data.error || t("errActionFailed");
}

async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json"
      },
      ...options
    });
  } catch {
    const err = new Error(t("errNetwork"));
    err.code = "NETWORK_ERROR";
    err.status = 0;
    throw err;
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
  }

  if (!response.ok) {
    const err = new Error(mapApiErrorMessage(data.code, data));
    err.status = response.status;
    err.code = data.code || "HTTP_ERROR";
    err.retryAfterSeconds = data.retryAfterSeconds;
    err.remaining = data.remaining;
    throw err;
  }

  return data;
}

const localApi = {
  isPreview() {
    return true;
  },

  async getSession() {
    return {
      configured: { db: true, accessKey: true },
      authenticated: sessionStorage.getItem(STORAGE_KEYS.session) === "unlocked",
      publicStatus: false,
      preview: true
    };
  },

  async checkAuth() {
    const session = await this.getSession();
    return session.authenticated;
  },

  async login(accessKey) {
    await delay(180);
    const trimmed = String(accessKey || "").trim();
    if (!trimmed) {
      throw new Error(t("errKeyEmpty"));
    }
    if (trimmed.length < 3) {
      throw new Error(t("errKeyShort"));
    }
    sessionStorage.setItem(STORAGE_KEYS.session, "unlocked");
    return { ok: true, authenticated: true };
  },

  async logout() {
    sessionStorage.removeItem(STORAGE_KEYS.session);
    return { ok: true, authenticated: false };
  },

  async getTargets() {
    return readStoredTargets();
  },

  async createTarget(payload) {
    const targets = readStoredTargets();
    const created = {
      id: generateId(),
      name: payload.name,
      url: payload.url,
      method: payload.method,
      intervalMinutes: payload.intervalMinutes,
      timeoutSeconds: payload.timeoutSeconds,
      headers: payload.headers,
      acceptAuthStatus: Boolean(payload.acceptAuthStatus),
      paused: false,
      logs: []
    };
    targets.unshift(created);
    writeStoredTargets(targets);
    return created;
  },

  async updateTarget(id, payload) {
    const targets = readStoredTargets();
    const index = targets.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error(t("errNotFound"));
    }
    targets[index] = {
      ...targets[index],
      name: payload.name,
      url: payload.url,
      method: payload.method,
      intervalMinutes: payload.intervalMinutes,
      timeoutSeconds: payload.timeoutSeconds,
      headers: payload.headers,
      acceptAuthStatus: Boolean(payload.acceptAuthStatus)
    };
    writeStoredTargets(targets);
    return targets[index];
  },

  async deleteTarget(id) {
    const targets = readStoredTargets().filter((item) => item.id !== id);
    writeStoredTargets(targets);
    return { ok: true };
  },

  async toggleTarget(id) {
    const targets = readStoredTargets();
    const target = targets.find((item) => item.id === id);
    if (!target) {
      throw new Error(t("errNotFound"));
    }
    target.paused = !target.paused;
    writeStoredTargets(targets);
    return target;
  },

  async testTarget(id) {
    const targets = readStoredTargets();
    const target = targets.find((item) => item.id === id);
    if (!target) {
      throw new Error(t("errNotFound"));
    }
    await delay(420 + Math.floor(Math.random() * 380));
    const entry = simulateCheck(target);
    target.logs.push(entry);
    if (target.logs.length > 50) {
      target.logs = target.logs.slice(-50);
    }
    writeStoredTargets(targets);
    return { target, entry };
  },

  async getTargetLogs(id) {
    const target = readStoredTargets().find((item) => item.id === id);
    return target ? target.logs : [];
  },

  async clearTargetLogs(id) {
    const targets = readStoredTargets();
    const target = targets.find((item) => item.id === id);
    if (!target) {
      throw new Error(t("errNotFound"));
    }
    target.logs = [];
    target.lastCheckedAt = null;
    writeStoredTargets(targets);
    return target;
  },

  async clearAllLogs() {
    const targets = readStoredTargets();
    targets.forEach((item) => {
      item.logs = [];
      item.lastCheckedAt = null;
    });
    writeStoredTargets(targets);
    return { ok: true };
  }
};

const remoteApi = {
  isPreview() {
    return false;
  },

  async getSession() {
    const data = await requestJson("/api/auth/session", { method: "GET" });
    return {
      configured: data.configured || { db: false, accessKey: false },
      authenticated: Boolean(data.authenticated),
      publicStatus: Boolean(data.publicStatus),
      preview: false
    };
  },

  async checkAuth() {
    const session = await this.getSession();
    return session.authenticated;
  },

  async login(accessKey) {
    return requestJson("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ accessKey })
    });
  },

  async logout(options = {}) {
    return requestJson("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({ clearAll: Boolean(options.clearAll) })
    });
  },

  async getTargets() {
    const data = await requestJson("/api/targets", { method: "GET" });
    return Array.isArray(data.targets) ? data.targets : [];
  },

  async createTarget(payload) {
    const data = await requestJson("/api/targets", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    return data.target;
  },

  async updateTarget(id, payload) {
    const data = await requestJson(`/api/targets/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    return data.target;
  },

  async deleteTarget(id) {
    return requestJson(`/api/targets/${encodeURIComponent(id)}`, {
      method: "DELETE"
    });
  },

  async toggleTarget(id) {
    const data = await requestJson(`/api/targets/${encodeURIComponent(id)}/toggle`, {
      method: "PATCH",
      body: "{}"
    });
    return data.target;
  },

  async testTarget(id) {
    return requestJson(`/api/targets/${encodeURIComponent(id)}/test`, {
      method: "POST",
      body: "{}"
    });
  },

  async getTargetLogs(id) {
    const data = await requestJson(`/api/targets/${encodeURIComponent(id)}/logs`, {
      method: "GET"
    });
    return Array.isArray(data.logs) ? data.logs : [];
  },

  async clearTargetLogs(id) {
    const data = await requestJson(`/api/targets/${encodeURIComponent(id)}/logs`, {
      method: "DELETE"
    });
    return data.target;
  },

  async clearAllLogs() {
    return requestJson("/api/logs", {
      method: "DELETE"
    });
  }
};

const api = isPreviewEnvironment() ? localApi : remoteApi;
