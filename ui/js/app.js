const STORAGE_KEYS = {
  targets: "stay_awake_targets",
  session: "stay_awake_session",
  theme: "stay_awake_theme"
};

const PRESET_MINUTES = [5, 10, 15, 30, 60, 360, 720, 1440];

const TEMPLATES = {
  azure: {
    name: "Azure Free API",
    url: "https://uygulaman.azurewebsites.net/api/health",
    method: "GET",
    intervalMinutes: 15,
    timeoutSeconds: 15,
    headers: [{ key: "x-health-key", value: "" }]
  },
  render: {
    name: "Render Web Servisi",
    url: "https://servisin.onrender.com/health",
    method: "GET",
    intervalMinutes: 10,
    timeoutSeconds: 20,
    headers: []
  },
  supabase: {
    name: "Supabase Veritabanı",
    url: "https://proje-id.supabase.co/rest/v1/",
    method: "GET",
    intervalMinutes: 720,
    timeoutSeconds: 15,
    headers: [{ key: "apikey", value: "" }]
  },
  site: {
    name: "Web Sitesi",
    url: "https://ornekalanadi.com",
    method: "HEAD",
    intervalMinutes: 5,
    timeoutSeconds: 10,
    headers: []
  }
};

const state = {
  targets: [],
  activeTab: "dashboard",
  filter: "all",
  search: "",
  selectedInterval: 15,
  testingIds: new Set(),
  detailTargetId: null,
  pendingDeleteId: null
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function generateId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "t_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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
      logs: buildSeedLogs(24, 15, 168, 95, null)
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
      logs: buildSeedLogs(24, 720, 118, 55, null)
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
      logs: buildSeedLogs(24, 10, 295, 140, {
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
      logs: buildSeedLogs(24, 30, 58, 32, null)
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
        error: `Bağlantı zaman aşımına uğradı (${target.timeoutSeconds} sn)`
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

const api = {
  async checkAuth() {
    return localStorage.getItem(STORAGE_KEYS.session) === "unlocked";
  },

  async login(accessKey) {
    await delay(180);
    const trimmed = String(accessKey || "").trim();
    if (!trimmed) {
      throw new Error("Erişim anahtarı boş bırakılamaz.");
    }
    if (trimmed.length < 3) {
      throw new Error("Erişim anahtarı en az 3 karakter olmalıdır.");
    }
    localStorage.setItem(STORAGE_KEYS.session, "unlocked");
    return { ok: true };
  },

  async logout() {
    localStorage.removeItem(STORAGE_KEYS.session);
    return { ok: true };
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
      throw new Error("Hedef bulunamadı.");
    }
    targets[index] = {
      ...targets[index],
      name: payload.name,
      url: payload.url,
      method: payload.method,
      intervalMinutes: payload.intervalMinutes,
      timeoutSeconds: payload.timeoutSeconds,
      headers: payload.headers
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
      throw new Error("Hedef bulunamadı.");
    }
    target.paused = !target.paused;
    writeStoredTargets(targets);
    return target;
  },

  async testTarget(id) {
    const targets = readStoredTargets();
    const target = targets.find((item) => item.id === id);
    if (!target) {
      throw new Error("Hedef bulunamadı.");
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
  }
};

function getTargetStatus(target) {
  if (target.paused) {
    return "paused";
  }
  const latest = target.logs[target.logs.length - 1];
  if (!latest) {
    return "up";
  }
  return latest.ok ? "up" : "down";
}

function getStatusLabel(status) {
  if (status === "up") return "Aktif";
  if (status === "down") return "Hatalı";
  return "Duraklatıldı";
}

function formatInterval(minutes) {
  if (minutes < 60) {
    return `${minutes} dk`;
  }
  if (minutes % 60 === 0) {
    return `${minutes / 60} sa`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return `${hours} sa ${rem} dk`;
}

function formatRelativeTime(isoString) {
  if (!isoString) {
    return "Henüz kontrol yok";
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 45) return "Az önce";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} gün önce`;
}

function formatDateTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatShortTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatStatusCode(entry) {
  if (entry.status === 0) {
    return "Zaman Aşımı";
  }
  return `HTTP ${entry.status}`;
}

function calculateUptimePercent(logs) {
  if (!logs.length) {
    return null;
  }
  const okCount = logs.filter((item) => item.ok).length;
  return (okCount / logs.length) * 100;
}

function showToast(message, tone = "info") {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast${tone === "up" ? " is-up" : tone === "down" ? " is-down" : ""}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3200);
}

function applyTheme(theme) {
  const resolved = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = resolved;
  localStorage.setItem(STORAGE_KEYS.theme, resolved);
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_KEYS.theme);
  if (saved === "light" || saved === "dark") {
    applyTheme(saved);
    return;
  }
  const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
  applyTheme(prefersLight ? "light" : "dark");
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
}

function showTooltip(targetEl, html) {
  const tooltip = document.getElementById("floating-tooltip");
  tooltip.innerHTML = html;
  tooltip.hidden = false;

  const rect = targetEl.getBoundingClientRect();
  const tipRect = tooltip.getBoundingClientRect();
  const margin = 8;

  let left = rect.left + rect.width / 2 - tipRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));

  let top = rect.top - tipRect.height - margin;
  if (top < margin) {
    top = rect.bottom + margin;
  }

  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function hideTooltip() {
  const tooltip = document.getElementById("floating-tooltip");
  tooltip.hidden = true;
}

function buildCheckTooltipHtml(entry) {
  const statusClass = entry.ok ? "text-up" : "text-down";
  const statusText = formatStatusCode(entry);
  const errorRow = entry.error
    ? `<div class="tooltip-error">${escapeHtml(entry.error)}</div>`
    : "";

  return `
    <div class="tooltip-time">${escapeHtml(formatDateTime(entry.timestamp))}</div>
    <div class="tooltip-row">
      <span>Durum</span>
      <strong class="${statusClass}">${escapeHtml(statusText)}</strong>
    </div>
    <div class="tooltip-row">
      <span>Yanıt</span>
      <strong>${entry.durationMs} ms</strong>
    </div>
    ${errorRow}
  `;
}

function openModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.hidden = false;
  }
}

function closeModal(id) {
  const modal = document.getElementById(id);
  if (modal) {
    modal.hidden = true;
  }
  hideTooltip();
  if (id === "detail-modal") {
    state.detailTargetId = null;
  }
  if (id === "confirm-modal") {
    state.pendingDeleteId = null;
  }
}

function closeAnyOpenModal() {
  ["target-modal", "detail-modal", "confirm-modal"].forEach((id) => {
    const el = document.getElementById(id);
    if (el && !el.hidden) {
      closeModal(id);
    }
  });
}

function renderSummary() {
  const targets = state.targets;
  const total = targets.length;
  let upCount = 0;
  let downCount = 0;
  let pausedCount = 0;

  const latestLatencies = [];
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
  let checks24hTotal = 0;
  let checks24hOk = 0;

  targets.forEach((target) => {
    const status = getTargetStatus(target);
    if (status === "paused") {
      pausedCount += 1;
    } else if (status === "down") {
      downCount += 1;
    } else {
      upCount += 1;
    }

    const latestOk = [...target.logs].reverse().find((item) => item.ok);
    if (latestOk && !target.paused) {
      latestLatencies.push(latestOk.durationMs);
    }

    if (!target.paused) {
      const recent = target.logs.filter((item) => new Date(item.timestamp).getTime() >= cutoff24h);
      const bucket = recent.length ? recent : target.logs.slice(-24);
      checks24hTotal += bucket.length;
      checks24hOk += bucket.filter((item) => item.ok).length;
    }
  });

  document.getElementById("stat-total").textContent = String(total);
  document.getElementById("stat-total-sub").textContent =
    pausedCount > 0 ? `${total - pausedCount} aktif, ${pausedCount} duraklatıldı` : `${total} aktif izleme`;

  document.getElementById("stat-up-count").textContent = String(upCount);
  document.getElementById("stat-down-count").textContent = String(downCount);
  document.getElementById("stat-health-sub").textContent =
    downCount > 0 ? `${downCount} hedefte hata tespit edildi` : upCount > 0 ? "Tüm aktif hedefler ayakta" : "Aktif izleme yok";

  const avgMsEl = document.getElementById("stat-avg-ms");
  if (latestLatencies.length) {
    const avg = Math.round(latestLatencies.reduce((sum, val) => sum + val, 0) / latestLatencies.length);
    avgMsEl.textContent = `${avg} ms`;
    document.getElementById("stat-avg-sub").textContent = `${latestLatencies.length} aktif hedefin son yanıtı`;
  } else {
    avgMsEl.textContent = "—";
    document.getElementById("stat-avg-sub").textContent = "Henüz ölçüm yok";
  }

  const uptimeEl = document.getElementById("stat-uptime");
  if (checks24hTotal > 0) {
    const pct = (checks24hOk / checks24hTotal) * 100;
    uptimeEl.textContent = `%${pct.toFixed(1)}`;
    document.getElementById("stat-uptime-sub").textContent = `${checks24hOk} / ${checks24hTotal} başarılı kontrol`;
  } else {
    uptimeEl.textContent = "—";
    document.getElementById("stat-uptime-sub").textContent = "Henüz kontrol kaydı yok";
  }

  const dot = document.getElementById("global-status-dot");
  dot.classList.remove("is-up", "is-down", "is-paused");
  if (downCount > 0) {
    dot.classList.add("is-down");
  } else if (upCount > 0) {
    dot.classList.add("is-up");
  } else {
    dot.classList.add("is-paused");
  }
}

function getFilteredTargets() {
  const query = state.search.trim().toLowerCase();
  return state.targets.filter((target) => {
    const status = getTargetStatus(target);
    if (state.filter !== "all" && status !== state.filter) {
      return false;
    }
    if (!query) {
      return true;
    }
    return target.name.toLowerCase().includes(query) || target.url.toLowerCase().includes(query);
  });
}

function renderTargetBars(target) {
  const recent = target.logs.slice(-24);
  const emptyCount = Math.max(0, 24 - recent.length);
  const parts = [];

  for (let i = 0; i < emptyCount; i += 1) {
    parts.push('<button type="button" class="status-bar is-empty" disabled aria-label="Kayıt yok"></button>');
  }

  recent.forEach((entry, idx) => {
    const realIndex = target.logs.length - recent.length + idx;
    const cls = entry.ok ? "is-up" : "is-down";
    const label = `${formatDateTime(entry.timestamp)} - ${formatStatusCode(entry)} (${entry.durationMs} ms)`;
    parts.push(
      `<button type="button" class="status-bar ${cls}" data-target-id="${escapeHtml(target.id)}" data-log-index="${realIndex}" aria-label="${escapeHtml(label)}"></button>`
    );
  });

  return parts.join("");
}

function renderTargets() {
  const listEl = document.getElementById("target-list");
  const emptyEl = document.getElementById("empty-state");
  const filtered = getFilteredTargets();

  if (filtered.length === 0) {
    listEl.innerHTML = "";
    emptyEl.hidden = false;
    const hasAny = state.targets.length > 0;
    document.getElementById("empty-state-title").textContent = hasAny
      ? "Bu filtreye uyan hedef yok"
      : "Henüz izlenen bir hedef yok";
    document.getElementById("empty-state-desc").textContent = hasAny
      ? "Arama terimini veya durum filtresini değiştirerek diğer hedefleri görebilirsin."
      : "Ücretsiz sunucularını veya veritabanlarını uyanık tutmak için ilk hedefini ekle.";
    document.getElementById("empty-add-btn").hidden = hasAny;
    return;
  }

  emptyEl.hidden = true;

  listEl.innerHTML = filtered
    .map((target) => {
      const status = getTargetStatus(target);
      const latest = target.logs[target.logs.length - 1];
      const recent24 = target.logs.slice(-24);
      const uptime = calculateUptimePercent(recent24);
      const isTesting = state.testingIds.has(target.id);

      let latencyText = "—";
      let latencyClass = "";
      if (latest) {
        if (!latest.ok) {
          latencyText = formatStatusCode(latest);
          latencyClass = "is-fail";
        } else {
          latencyText = `${latest.durationMs} ms`;
          latencyClass = latest.durationMs <= 300 ? "is-fast" : "is-slow";
        }
      }

      const lastChecked = latest ? formatRelativeTime(latest.timestamp) : "Henüz test edilmedi";
      const lastCheckedTitle = latest ? formatDateTime(latest.timestamp) : "";
      const uptimeText = uptime === null ? "Kayıt yok" : `%${uptime.toFixed(1)} uptime`;
      const headerPill =
        target.headers && target.headers.length
          ? `<span class="meta-pill">${target.headers.length} header</span>`
          : "";

      return `
        <article class="target-card${target.paused ? " is-paused" : ""}" data-card-id="${escapeHtml(target.id)}">
          <div class="target-top">
            <div class="target-info">
              <div class="target-head">
                <span class="status-badge is-${status}">${getStatusLabel(status)}</span>
                <h3 class="target-name">${escapeHtml(target.name)}</h3>
              </div>
              <a class="target-url" href="${escapeHtml(target.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(target.url)}</a>
            </div>

            <div class="target-meta">
              <span class="meta-pill is-method">${escapeHtml(target.method)}</span>
              <span class="meta-pill">${escapeHtml(formatInterval(target.intervalMinutes))}</span>
              <span class="meta-pill ${latencyClass}">${escapeHtml(latencyText)}</span>
              <span class="meta-pill" title="${escapeHtml(lastCheckedTitle)}">${escapeHtml(lastChecked)}</span>
              ${headerPill}
            </div>
          </div>

          <div class="target-bars-wrap">
            <div class="bars-caption">
              <span>Son 24 kontrol</span>
              <span>${escapeHtml(uptimeText)}</span>
            </div>
            <div class="status-bars">${renderTargetBars(target)}</div>
          </div>

          <div class="target-actions">
            <div class="target-actions-left">
              <button type="button" class="btn btn-secondary btn-sm" data-action="test" data-id="${escapeHtml(target.id)}"${isTesting ? " disabled" : ""}>
                ${isTesting ? '<span class="spinner" aria-hidden="true"></span><span>Test ediliyor...</span>' : "Şimdi Test Et"}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="toggle" data-id="${escapeHtml(target.id)}">
                ${target.paused ? "Başlat" : "Duraklat"}
              </button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="detail" data-id="${escapeHtml(target.id)}">
                Detay &amp; Loglar
              </button>
            </div>
            <div class="target-actions-right">
              <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(target.id)}">Düzenle</button>
              <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete" data-id="${escapeHtml(target.id)}">Sil</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderDashboard() {
  renderSummary();
  renderTargets();
  if (state.detailTargetId) {
    renderDetailModal(state.detailTargetId);
  }
}

function setActiveTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.tab === tabName);
  });
  document.getElementById("tab-dashboard").hidden = tabName !== "dashboard";
  document.getElementById("tab-about").hidden = tabName !== "about";
}

function addHeaderRow(key = "", value = "") {
  const container = document.getElementById("headers-container");
  const row = document.createElement("div");
  row.className = "header-row";
  row.innerHTML = `
    <input type="text" class="header-key" placeholder="Header adı (örn. apikey)" value="${escapeHtml(key)}">
    <input type="text" class="header-val" placeholder="Değer" value="${escapeHtml(value)}">
    <button type="button" class="header-remove-btn" aria-label="Header satırını sil">&times;</button>
  `;
  row.querySelector(".header-remove-btn").addEventListener("click", () => {
    row.remove();
  });
  container.appendChild(row);
}

function selectIntervalOption(minutes) {
  const customWrap = document.getElementById("custom-interval-wrap");
  const customInput = document.getElementById("target-custom-interval");
  const isPreset = PRESET_MINUTES.includes(minutes);

  document.querySelectorAll("#interval-presets .interval-btn").forEach((btn) => {
    const val = btn.dataset.minutes;
    const selected = isPreset ? Number(val) === minutes : val === "custom";
    btn.classList.toggle("is-selected", selected);
  });

  if (isPreset) {
    state.selectedInterval = minutes;
    customWrap.hidden = true;
    customInput.value = "";
  } else {
    state.selectedInterval = "custom";
    customWrap.hidden = false;
    if (typeof minutes === "number" && minutes > 0) {
      customInput.value = String(minutes);
    }
  }
}

function openTargetModal(target) {
  const form = document.getElementById("target-form");
  const errorEl = document.getElementById("target-form-error");
  const headersContainer = document.getElementById("headers-container");
  const advancedDetails = document.getElementById("advanced-details");

  form.reset();
  errorEl.hidden = true;
  headersContainer.innerHTML = "";

  if (target) {
    document.getElementById("target-modal-title").textContent = "Hedefi Düzenle";
    document.getElementById("target-save-btn").textContent = "Değişiklikleri Kaydet";
    document.getElementById("template-section").hidden = true;
    document.getElementById("target-id").value = target.id;
    document.getElementById("target-name").value = target.name;
    document.getElementById("target-url").value = target.url;
    document.getElementById("target-method").value = target.method;
    document.getElementById("target-timeout").value = String(target.timeoutSeconds || 10);
    selectIntervalOption(target.intervalMinutes);

    const headers = target.headers || [];
    headers.forEach((h) => addHeaderRow(h.key, h.value));
    advancedDetails.open = headers.length > 0 || target.timeoutSeconds !== 10;
  } else {
    document.getElementById("target-modal-title").textContent = "Yeni Hedef Ekle";
    document.getElementById("target-save-btn").textContent = "Hedefi Ekle";
    document.getElementById("template-section").hidden = false;
    document.getElementById("target-id").value = "";
    document.getElementById("target-method").value = "GET";
    document.getElementById("target-timeout").value = "10";
    selectIntervalOption(15);
    advancedDetails.open = false;
  }

  openModal("target-modal");
  document.getElementById("target-name").focus();
}

function applyTemplate(key) {
  const tpl = TEMPLATES[key];
  if (!tpl) return;

  document.getElementById("target-name").value = tpl.name;
  document.getElementById("target-url").value = tpl.url;
  document.getElementById("target-method").value = tpl.method;
  document.getElementById("target-timeout").value = String(tpl.timeoutSeconds);
  selectIntervalOption(tpl.intervalMinutes);

  const headersContainer = document.getElementById("headers-container");
  headersContainer.innerHTML = "";
  tpl.headers.forEach((h) => addHeaderRow(h.key, h.value));
  document.getElementById("advanced-details").open = tpl.headers.length > 0;
}

function collectTargetFormData() {
  const name = document.getElementById("target-name").value.trim();
  const url = document.getElementById("target-url").value.trim();
  const method = document.getElementById("target-method").value;
  const timeoutSeconds = Number(document.getElementById("target-timeout").value);

  if (!name) {
    throw new Error("Lütfen hedef için bir isim girin.");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error("Geçerli bir URL girin (https://... ile başlamalı).");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error("URL yalnızca http:// veya https:// protokolünü kullanabilir.");
  }

  let intervalMinutes = state.selectedInterval;
  if (intervalMinutes === "custom") {
    intervalMinutes = Number(document.getElementById("target-custom-interval").value);
  }
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 10080) {
    throw new Error("Kontrol sıklığı 1 ile 10080 dakika arasında tam sayı olmalıdır.");
  }

  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 3 || timeoutSeconds > 60) {
    throw new Error("Zaman aşımı süresi 3 ile 60 saniye arasında olmalıdır.");
  }

  const headers = [];
  document.querySelectorAll("#headers-container .header-row").forEach((row) => {
    const key = row.querySelector(".header-key").value.trim();
    const value = row.querySelector(".header-val").value.trim();
    if (!key && !value) {
      return;
    }
    if (!key) {
      throw new Error("Değer girilen özel header için bir başlık adı belirtin.");
    }
    headers.push({ key, value });
  });

  return {
    name,
    url,
    method,
    intervalMinutes,
    timeoutSeconds,
    headers
  };
}

function renderResponseChart(target) {
  const container = document.getElementById("response-chart");
  const logs = target.logs.slice(-24);

  if (!logs.length) {
    container.innerHTML = '<div class="chart-empty">Grafik için henüz kontrol kaydı bulunmuyor.</div>';
    return;
  }

  const width = 680;
  const height = 195;
  const padLeft = 48;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const okDurations = logs.filter((l) => l.ok).map((l) => l.durationMs);
  const rawMax = Math.max(...(okDurations.length ? okDurations : logs.map((l) => l.durationMs)), 100);
  const yMax = Math.ceil(rawMax / 50) * 50;

  const points = logs.map((entry, idx) => {
    const x = logs.length === 1 ? padLeft + innerW / 2 : padLeft + (idx / (logs.length - 1)) * innerW;
    const clampedMs = Math.min(entry.durationMs, yMax);
    const y = padTop + innerH - (clampedMs / yMax) * innerH;
    const realIndex = target.logs.length - logs.length + idx;
    return { x, y, entry, realIndex };
  });

  const gridSteps = 3;
  const gridParts = [];
  for (let i = 0; i <= gridSteps; i += 1) {
    const value = Math.round((yMax / gridSteps) * i);
    const y = padTop + innerH - (i / gridSteps) * innerH;
    gridParts.push(
      `<line class="chart-grid-line" x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}"></line>`,
      `<text class="chart-axis-text" x="${padLeft - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${value}</text>`
    );
  }

  const pathCoords = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  const linePath = points.length > 1 ? `M ${pathCoords.join(" L ")}` : "";
  const areaPath =
    points.length > 1
      ? `M ${points[0].x.toFixed(1)},${(padTop + innerH).toFixed(1)} L ${pathCoords.join(" L ")} L ${points[points.length - 1].x.toFixed(1)},${(padTop + innerH).toFixed(1)} Z`
      : "";

  const xLabelIndices =
    logs.length === 1
      ? [0]
      : logs.length === 2
        ? [0, 1]
        : [0, Math.floor((logs.length - 1) / 2), logs.length - 1];

  const xLabels = xLabelIndices
    .map((idx) => {
      const p = points[idx];
      const anchor = idx === 0 && logs.length > 1 ? "start" : idx === logs.length - 1 && logs.length > 1 ? "end" : "middle";
      return `<text class="chart-axis-text" x="${p.x.toFixed(1)}" y="${height - 6}" text-anchor="${anchor}">${escapeHtml(formatShortTime(p.entry.timestamp))}</text>`;
    })
    .join("");

  const pointEls = points
    .map((p) => {
      const fill = p.entry.ok ? "var(--up)" : "var(--down)";
      return `
        <g class="chart-point" data-target-id="${escapeHtml(target.id)}" data-log-index="${p.realIndex}" tabindex="0">
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="10" fill="transparent"></circle>
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.entry.ok ? 3.5 : 4.5}" fill="${fill}" stroke="var(--bg)" stroke-width="1.5"></circle>
        </g>
      `;
    })
    .join("");

  container.innerHTML = `
    <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Yanıt süresi çizgi grafiği">
      <defs>
        <linearGradient id="chartAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.24"></stop>
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"></stop>
        </linearGradient>
      </defs>
      ${gridParts.join("")}
      ${areaPath ? `<path d="${areaPath}" fill="url(#chartAreaGrad)"></path>` : ""}
      ${linePath ? `<path class="chart-line" d="${linePath}"></path>` : ""}
      ${xLabels}
      ${pointEls}
    </svg>
  `;
}

function renderDetailModal(targetId) {
  const target = state.targets.find((item) => item.id === targetId);
  if (!target) {
    closeModal("detail-modal");
    return;
  }

  state.detailTargetId = target.id;
  const status = getTargetStatus(target);

  document.getElementById("detail-title").textContent = target.name;
  const statusEl = document.getElementById("detail-status");
  statusEl.className = `status-badge is-${status}`;
  statusEl.textContent = getStatusLabel(status);

  const urlEl = document.getElementById("detail-url");
  urlEl.textContent = target.url;
  urlEl.href = target.url;

  const detailTestBtn = document.getElementById("detail-test-btn");
  const isTesting = state.testingIds.has(target.id);
  detailTestBtn.disabled = isTesting;
  detailTestBtn.innerHTML = isTesting
    ? '<span class="spinner" aria-hidden="true"></span><span>Test ediliyor...</span>'
    : "Şimdi Test Et";

  const okLogs = target.logs.filter((l) => l.ok);
  if (okLogs.length) {
    const durations = okLogs.map((l) => l.durationMs);
    const avg = Math.round(durations.reduce((sum, n) => sum + n, 0) / durations.length);
    const min = Math.min(...durations);
    const max = Math.max(...durations);
    document.getElementById("detail-avg-ms").textContent = `${avg} ms`;
    document.getElementById("detail-minmax-ms").textContent = `${min} / ${max} ms`;
  } else {
    document.getElementById("detail-avg-ms").textContent = "—";
    document.getElementById("detail-minmax-ms").textContent = "—";
  }

  const uptime = calculateUptimePercent(target.logs.slice(-24));
  document.getElementById("detail-uptime").textContent = uptime === null ? "—" : `%${uptime.toFixed(1)}`;
  document.getElementById("detail-meta").textContent = `${target.method} · ${formatInterval(target.intervalMinutes)}`;

  renderResponseChart(target);

  const reversedLogs = [...target.logs].reverse();
  document.getElementById("detail-log-count").textContent = `${reversedLogs.length} kayıt`;

  const tbody = document.getElementById("detail-logs-body");
  if (!reversedLogs.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:var(--text-soft);padding:20px;">Henüz kontrol kaydı yok.</td></tr>';
  } else {
    tbody.innerHTML = reversedLogs
      .map((entry) => {
        const badgeClass = entry.ok ? "is-up" : "is-down";
        const codeLabel = entry.ok ? `${entry.status} OK` : formatStatusCode(entry);
        const msg = entry.error ? escapeHtml(entry.error) : "Başarılı";
        return `
          <tr>
            <td>${escapeHtml(formatDateTime(entry.timestamp))}</td>
            <td><span class="code-badge ${badgeClass}">${escapeHtml(codeLabel)}</span></td>
            <td>${entry.durationMs} ms</td>
            <td class="${entry.ok ? "" : "text-down"}">${msg}</td>
          </tr>
        `;
      })
      .join("");
  }
}

async function handleRunTest(targetId) {
  if (state.testingIds.has(targetId)) {
    return;
  }
  state.testingIds.add(targetId);
  renderDashboard();

  try {
    const { target, entry } = await api.testTarget(targetId);
    state.targets = await api.getTargets();
    if (entry.ok) {
      showToast(`${target.name}: HTTP ${entry.status} (${entry.durationMs} ms)`, "up");
    } else {
      showToast(`${target.name}: ${entry.error}`, "down");
    }
  } catch (err) {
    showToast(err.message || "Test çalıştırılamadı.", "down");
  } finally {
    state.testingIds.delete(targetId);
    renderDashboard();
  }
}

async function handleTestAll() {
  const activeTargets = state.targets.filter((t) => !t.paused);
  if (!activeTargets.length) {
    showToast("Test edilecek aktif hedef bulunmuyor.");
    return;
  }

  const btn = document.getElementById("test-all-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>Test ediliyor...</span>';

  activeTargets.forEach((t) => state.testingIds.add(t.id));
  renderDashboard();

  let okCount = 0;
  let failCount = 0;

  try {
    const results = await Promise.all(activeTargets.map((t) => api.testTarget(t.id)));
    results.forEach((res) => {
      if (res.entry.ok) okCount += 1;
      else failCount += 1;
    });
    state.targets = await api.getTargets();
    if (failCount === 0) {
      showToast(`${okCount} hedefin tamamı başarıyla yanıt verdi.`, "up");
    } else {
      showToast(`Test tamamlandı: ${okCount} başarılı, ${failCount} hatalı.`, "down");
    }
  } catch {
    showToast("Toplu test sırasında bir hata oluştu.", "down");
  } finally {
    activeTargets.forEach((t) => state.testingIds.delete(t.id));
    btn.disabled = false;
    btn.textContent = "Tümünü Test Et";
    renderDashboard();
  }
}

async function handleToggleTarget(targetId) {
  try {
    const updated = await api.toggleTarget(targetId);
    state.targets = await api.getTargets();
    renderDashboard();
    showToast(updated.paused ? `${updated.name} duraklatıldı.` : `${updated.name} yeniden başlatıldı.`);
  } catch (err) {
    showToast(err.message || "İşlem başarısız.", "down");
  }
}

function openDeleteConfirm(targetId) {
  const target = state.targets.find((item) => item.id === targetId);
  if (!target) return;
  state.pendingDeleteId = targetId;
  document.getElementById("confirm-message").textContent =
    `"${target.name}" hedefini ve tüm kontrol geçmişini kalıcı olarak silmek istediğine emin misin?`;
  openModal("confirm-modal");
}

async function loadAppData() {
  state.targets = await api.getTargets();
  renderDashboard();
}

function showUnlockedView() {
  document.getElementById("lock-screen").hidden = true;
  document.getElementById("app-shell").hidden = false;
}

function showLockedView() {
  closeAnyOpenModal();
  document.getElementById("app-shell").hidden = true;
  document.getElementById("lock-screen").hidden = false;
  const input = document.getElementById("access-key-input");
  input.value = "";
  input.type = "password";
  document.getElementById("lock-error").hidden = true;
  input.focus();
}

function bindEvents() {
  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
  document.getElementById("lock-theme-btn").addEventListener("click", toggleTheme);

  document.getElementById("toggle-key-visibility").addEventListener("click", () => {
    const input = document.getElementById("access-key-input");
    input.type = input.type === "password" ? "text" : "password";
    input.focus();
  });

  document.getElementById("lock-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = document.getElementById("access-key-input");
    const errorEl = document.getElementById("lock-error");
    const btn = document.getElementById("lock-submit-btn");

    errorEl.hidden = true;
    btn.disabled = true;
    btn.textContent = "Doğrulanıyor...";

    try {
      await api.login(input.value);
      showUnlockedView();
      await loadAppData();
    } catch (err) {
      errorEl.textContent = err.message || "Giriş başarısız.";
      errorEl.hidden = false;
      input.focus();
    } finally {
      btn.disabled = false;
      btn.textContent = "Kilidi Aç";
    }
  });

  document.getElementById("lock-app-btn").addEventListener("click", async () => {
    await api.logout();
    showLockedView();
  });

  document.getElementById("brand-home").addEventListener("click", () => {
    setActiveTab("dashboard");
  });

  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      setActiveTab(btn.dataset.tab);
    });
  });

  document.getElementById("add-target-btn").addEventListener("click", () => {
    openTargetModal(null);
  });

  document.getElementById("empty-add-btn").addEventListener("click", () => {
    openTargetModal(null);
  });

  document.getElementById("test-all-btn").addEventListener("click", handleTestAll);

  document.querySelectorAll(".filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      state.filter = pill.dataset.filter;
      document.querySelectorAll(".filter-pill").forEach((el) => {
        el.classList.toggle("is-active", el === pill);
      });
      renderTargets();
    });
  });

  document.getElementById("target-search").addEventListener("input", (e) => {
    state.search = e.target.value;
    renderTargets();
  });

  const targetListEl = document.getElementById("target-list");

  targetListEl.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    const id = actionBtn.dataset.id;
    const action = actionBtn.dataset.action;

    if (action === "test") {
      handleRunTest(id);
    } else if (action === "toggle") {
      handleToggleTarget(id);
    } else if (action === "detail") {
      renderDetailModal(id);
      openModal("detail-modal");
    } else if (action === "edit") {
      const target = state.targets.find((item) => item.id === id);
      if (target) openTargetModal(target);
    } else if (action === "delete") {
      openDeleteConfirm(id);
    }
  });

  function handlePointTooltipEnter(e) {
    const trigger = e.target.closest("[data-log-index]");
    if (!trigger) return;
    const target = state.targets.find((item) => item.id === trigger.dataset.targetId);
    if (!target) return;
    const entry = target.logs[Number(trigger.dataset.logIndex)];
    if (!entry) return;
    showTooltip(trigger, buildCheckTooltipHtml(entry));
  }

  function handlePointTooltipLeave(e) {
    const trigger = e.target.closest("[data-log-index]");
    if (!trigger) return;
    if (e.relatedTarget && trigger.contains(e.relatedTarget)) return;
    hideTooltip();
  }

  targetListEl.addEventListener("mouseover", handlePointTooltipEnter);
  targetListEl.addEventListener("mouseout", handlePointTooltipLeave);
  targetListEl.addEventListener("focusin", handlePointTooltipEnter);
  targetListEl.addEventListener("focusout", handlePointTooltipLeave);

  const chartWrapEl = document.getElementById("response-chart");
  chartWrapEl.addEventListener("mouseover", handlePointTooltipEnter);
  chartWrapEl.addEventListener("mouseout", handlePointTooltipLeave);
  chartWrapEl.addEventListener("focusin", handlePointTooltipEnter);
  chartWrapEl.addEventListener("focusout", handlePointTooltipLeave);

  window.addEventListener("scroll", hideTooltip, true);

  document.querySelectorAll(".template-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      applyTemplate(chip.dataset.template);
    });
  });

  document.querySelectorAll("#interval-presets .interval-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.minutes === "custom") {
        selectIntervalOption("custom");
        document.getElementById("target-custom-interval").focus();
      } else {
        selectIntervalOption(Number(btn.dataset.minutes));
      }
    });
  });

  document.getElementById("add-header-btn").addEventListener("click", () => {
    addHeaderRow();
  });

  document.getElementById("target-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById("target-form-error");
    errorEl.hidden = true;

    try {
      const payload = collectTargetFormData();
      const editId = document.getElementById("target-id").value;
      if (editId) {
        await api.updateTarget(editId, payload);
        showToast("Hedef güncellendi.", "up");
      } else {
        await api.createTarget(payload);
        showToast("Yeni hedef eklendi.", "up");
      }
      state.targets = await api.getTargets();
      closeModal("target-modal");
      setActiveTab("dashboard");
      renderDashboard();
    } catch (err) {
      errorEl.textContent = err.message || "Form kaydedilemedi.";
      errorEl.hidden = false;
    }
  });

  document.getElementById("detail-test-btn").addEventListener("click", () => {
    if (state.detailTargetId) {
      handleRunTest(state.detailTargetId);
    }
  });

  document.getElementById("confirm-delete-btn").addEventListener("click", async () => {
    if (!state.pendingDeleteId) return;
    const id = state.pendingDeleteId;
    await api.deleteTarget(id);
    state.targets = await api.getTargets();
    closeModal("confirm-modal");
    renderDashboard();
    showToast("Hedef silindi.");
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(btn.dataset.closeModal);
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        closeModal(backdrop.id);
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeAnyOpenModal();
    }
  });

  document.querySelectorAll(".copy-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = btn.dataset.copy || "";
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const temp = document.createElement("textarea");
        temp.value = text;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        temp.remove();
      }
      const prev = btn.textContent;
      btn.textContent = "Kopyalandı";
      setTimeout(() => {
        btn.textContent = prev;
      }, 1600);
    });
  });
}

async function init() {
  initTheme();
  bindEvents();
  const isUnlocked = await api.checkAuth();
  if (isUnlocked) {
    showUnlockedView();
    await loadAppData();
  } else {
    showLockedView();
  }
}

init();
