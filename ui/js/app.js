const AUTO_REFRESH_INTERVAL_MS = 60000;
const TAB_SESSION_KEY = "stay_awake_tab_session";

function isReloadNavigation() {
  try {
    if (window.performance && typeof window.performance.getEntriesByType === "function") {
      const entries = window.performance.getEntriesByType("navigation");
      if (entries && entries.length > 0 && entries[0].type) {
        return entries[0].type === "reload";
      }
    }
    if (window.performance && window.performance.navigation) {
      return window.performance.navigation.type === 1;
    }
  } catch {
  }
  return false;
}

function hasActiveTabSession() {
  try {
    return sessionStorage.getItem(TAB_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

function markTabSessionActive() {
  try {
    sessionStorage.setItem(TAB_SESSION_KEY, "1");
  } catch {
  }
}

function clearTabSessionMarker() {
  try {
    sessionStorage.removeItem(TAB_SESSION_KEY);
  } catch {
  }
}

function clearAccessibleCookies() {
  const raw = document.cookie || "";
  if (!raw) {
    return;
  }
  const hostname = window.location.hostname;
  const pathParts = window.location.pathname.split("/").filter(Boolean);
  const paths = ["/"];
  let acc = "";
  for (const part of pathParts) {
    acc += `/${part}`;
    paths.push(acc);
  }

  raw.split(";").forEach((entry) => {
    const eqIdx = entry.indexOf("=");
    const name = (eqIdx > -1 ? entry.slice(0, eqIdx) : entry).trim();
    if (!name) {
      return;
    }
    paths.forEach((path) => {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; path=${path}`;
      if (hostname) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0; path=${path}; domain=${hostname}`;
      }
    });
  });
}

function resetClientViewState() {
  state.targets = [];
  state.filter = "all";
  state.sort = "errors";
  state.search = "";
  state.detailTargetId = null;
  state.pendingConfirm = null;
  state.testingIds.clear();
  document.getElementById("target-list").innerHTML = "";
  document.getElementById("target-search").value = "";
  document.getElementById("target-sort").value = "errors";
  document.querySelectorAll(".filter-pill").forEach((pill) => {
    pill.classList.toggle("is-active", pill.dataset.filter === "all");
  });
}

async function handleSignOut() {
  const btn = document.getElementById("lock-app-btn");
  btn.disabled = true;
  try {
    await api.logout({ clearAll: true });
  } catch {
  }

  clearAccessibleCookies();
  try {
    sessionStorage.clear();
  } catch {
  }
  try {
    localStorage.clear();
  } catch {
  }

  state.authenticated = false;
  state.readOnly = false;
  resetClientViewState();
  btn.disabled = false;
  showLockedView();
}

const state = {
  targets: [],
  activeTab: "dashboard",
  filter: "all",
  sort: "errors",
  search: "",
  selectedInterval: 15,
  testingIds: new Set(),
  detailTargetId: null,
  pendingConfirm: null,
  authenticated: false,
  publicStatus: false,
  readOnly: false,
  refreshTimer: null,
  isRefreshing: false
};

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
  applyTheme("dark");
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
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
    state.pendingConfirm = null;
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
    <input type="text" class="header-key" placeholder="${escapeHtml(t("headerKeyPlaceholder"))}" value="${escapeHtml(key)}">
    <input type="text" class="header-val" placeholder="${escapeHtml(t("headerValPlaceholder"))}" value="${escapeHtml(value)}">
    <button type="button" class="header-remove-btn" aria-label="Remove header">&times;</button>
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
    document.getElementById("target-modal-title").textContent = t("modalEditTitle");
    document.getElementById("target-save-btn").textContent = t("modalEditSave");
    document.getElementById("template-section").hidden = true;
    document.getElementById("target-id").value = target.id;
    document.getElementById("target-name").value = target.name;
    document.getElementById("target-url").value = target.url;
    document.getElementById("target-method").value = target.method;
    document.getElementById("target-timeout").value = String(target.timeoutSeconds || 10);
    document.getElementById("target-accept-auth").checked = Boolean(target.acceptAuthStatus);
    selectIntervalOption(target.intervalMinutes);

    const headers = target.headers || [];
    headers.forEach((h) => addHeaderRow(h.key, h.value));
    advancedDetails.open =
      headers.length > 0 || target.timeoutSeconds !== 10 || Boolean(target.acceptAuthStatus);
  } else {
    document.getElementById("target-modal-title").textContent = t("modalAddTitle");
    document.getElementById("target-save-btn").textContent = t("modalAddSave");
    document.getElementById("template-section").hidden = false;
    document.getElementById("target-id").value = "";
    document.getElementById("target-method").value = "GET";
    document.getElementById("target-timeout").value = "10";
    document.getElementById("target-accept-auth").checked = false;
    selectIntervalOption(15);
    advancedDetails.open = false;
  }

  openModal("target-modal");
  document.getElementById("target-name").focus();
}

function applyTemplate(key) {
  const tpl = TEMPLATES[key];
  if (!tpl) return;

  const tplName = typeof tpl.name === "object" ? tpl.name[getLang()] || tpl.name.tr : tpl.name;
  document.getElementById("target-name").value = tplName;
  document.getElementById("target-url").value = tpl.url;
  document.getElementById("target-method").value = tpl.method;
  document.getElementById("target-timeout").value = String(tpl.timeoutSeconds);
  document.getElementById("target-accept-auth").checked = Boolean(tpl.acceptAuthStatus);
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
    throw new Error(t("errNameRequired"));
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new Error(t("errUrlInvalid"));
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error(t("errUrlProtocol"));
  }

  let intervalMinutes = state.selectedInterval;
  if (intervalMinutes === "custom") {
    intervalMinutes = Number(document.getElementById("target-custom-interval").value);
  }
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 10080) {
    throw new Error(t("errIntervalRange"));
  }

  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 3 || timeoutSeconds > 60) {
    throw new Error(t("errTimeoutRange"));
  }

  const headers = [];
  document.querySelectorAll("#headers-container .header-row").forEach((row) => {
    const key = row.querySelector(".header-key").value.trim();
    const value = row.querySelector(".header-val").value.trim();
    if (!key && !value) {
      return;
    }
    if (!key) {
      throw new Error(t("errHeaderKeyMissing"));
    }
    headers.push({ key, value });
  });

  const acceptAuthStatus = document.getElementById("target-accept-auth").checked;

  return {
    name,
    url,
    method,
    intervalMinutes,
    timeoutSeconds,
    headers,
    acceptAuthStatus
  };
}

function handleUnauthorizedError(err) {
  if (err && err.status === 401) {
    clearTabSessionMarker();
    state.authenticated = false;
    state.readOnly = false;
    showLockedView();
    showToast(t("errUnauthorized"), "down");
    return true;
  }
  return false;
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
      showToast(`${target.name}: ${formatEntryError(entry)}`, "down");
    }
  } catch (err) {
    if (!handleUnauthorizedError(err)) {
      showToast(err.message || t("errTestFailed"), "down");
    }
  } finally {
    state.testingIds.delete(targetId);
    renderDashboard();
  }
}

async function handleTestAll() {
  const activeTargets = state.targets.filter((tItem) => !tItem.paused);
  if (!activeTargets.length) {
    showToast(t("toastNoActiveTest"));
    return;
  }

  const btn = document.getElementById("test-all-btn");
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(t("testing"))}</span>`;

  activeTargets.forEach((item) => state.testingIds.add(item.id));
  renderDashboard();

  let okCount = 0;
  let failCount = 0;

  try {
    const results = await Promise.all(activeTargets.map((item) => api.testTarget(item.id)));
    results.forEach((res) => {
      if (res.entry.ok) okCount += 1;
      else failCount += 1;
    });
    state.targets = await api.getTargets();
    if (failCount === 0) {
      showToast(t("toastAllOk", { count: okCount }), "up");
    } else {
      showToast(t("toastAllMixed", { ok: okCount, fail: failCount }), "down");
    }
  } catch (err) {
    if (!handleUnauthorizedError(err)) {
      showToast(err.message || t("errBatchFailed"), "down");
    }
  } finally {
    activeTargets.forEach((item) => state.testingIds.delete(item.id));
    btn.disabled = false;
    btn.innerHTML = `${ICONS.bolt}<span data-i18n="testAll">${escapeHtml(t("testAll"))}</span>`;
    renderDashboard();
  }
}

async function handleToggleTarget(targetId) {
  try {
    const updated = await api.toggleTarget(targetId);
    state.targets = await api.getTargets();
    renderDashboard();
    showToast(
      updated.paused
        ? t("toastTargetPaused", { name: updated.name })
        : t("toastTargetResumed", { name: updated.name })
    );
  } catch (err) {
    if (!handleUnauthorizedError(err)) {
      showToast(err.message || t("errActionFailed"), "down");
    }
  }
}

function openConfirmModal(config) {
  state.pendingConfirm = config.action;
  document.getElementById("confirm-title").textContent = config.title;
  document.getElementById("confirm-message").textContent = config.message;
  document.getElementById("confirm-delete-btn").textContent = config.confirmLabel;
  openModal("confirm-modal");
}

function openDeleteConfirm(targetId) {
  const target = state.targets.find((item) => item.id === targetId);
  if (!target) return;
  openConfirmModal({
    action: { type: "delete", id: targetId },
    title: t("confirmDeleteTitle"),
    message: t("confirmDeleteMsg", { name: target.name }),
    confirmLabel: t("confirmDeleteBtn")
  });
}

function openClearTargetLogsConfirm(targetId) {
  const target = state.targets.find((item) => item.id === targetId);
  if (!target) return;
  if (!target.logs.length) {
    showToast(t("toastNoLogsToClear"));
    return;
  }
  openConfirmModal({
    action: { type: "clearLogs", id: targetId, name: target.name },
    title: t("confirmClearTargetTitle"),
    message: t("confirmClearTargetMsg", { name: target.name }),
    confirmLabel: t("confirmClearBtn")
  });
}

function openClearAllLogsConfirm() {
  const hasLogs = state.targets.some((item) => item.logs && item.logs.length > 0);
  if (!hasLogs) {
    showToast(t("toastNoLogsToClear"));
    return;
  }
  openConfirmModal({
    action: { type: "clearAllLogs" },
    title: t("confirmClearAllTitle"),
    message: t("confirmClearAllMsg"),
    confirmLabel: t("confirmClearBtn")
  });
}

function applyAccessMode() {
  const readOnly = state.readOnly;
  document.getElementById("readonly-badge").hidden = !readOnly;
  document.getElementById("public-login-btn").hidden = !readOnly;
  document.getElementById("add-target-btn").hidden = readOnly;
  document.getElementById("lock-app-btn").hidden = readOnly;
  document.getElementById("test-all-btn").hidden = readOnly;
  document.getElementById("clear-all-logs-btn").hidden = readOnly;
}

function startAutoRefresh() {
  stopAutoRefresh();
  if (api.isPreview()) {
    return;
  }
  state.refreshTimer = setInterval(() => {
    if (document.hidden || state.testingIds.size > 0) {
      return;
    }
    const targetModalOpen = !document.getElementById("target-modal").hidden;
    if (targetModalOpen) {
      return;
    }
    handleRefreshTargets(true);
  }, AUTO_REFRESH_INTERVAL_MS);
}

function stopAutoRefresh() {
  if (state.refreshTimer) {
    clearInterval(state.refreshTimer);
    state.refreshTimer = null;
  }
}

async function handleRefreshTargets(silent = false) {
  if (state.isRefreshing) {
    return;
  }
  state.isRefreshing = true;
  const btn = document.getElementById("refresh-targets-btn");
  btn.classList.add("is-spinning");
  btn.disabled = true;

  try {
    state.targets = await api.getTargets();
    renderDashboard();
    if (!silent) {
      showToast(t("toastRefreshed"));
    }
  } catch (err) {
    if (!silent && !handleUnauthorizedError(err)) {
      showToast(err.message || t("errActionFailed"), "down");
    } else if (err && err.status === 401) {
      handleUnauthorizedError(err);
    }
  } finally {
    state.isRefreshing = false;
    btn.classList.remove("is-spinning");
    btn.disabled = false;
  }
}

async function loadAppData() {
  state.targets = await api.getTargets();
  applyAccessMode();
  renderDashboard();
  startAutoRefresh();
}

function showUnlockedView() {
  document.getElementById("lock-screen").hidden = true;
  document.getElementById("app-shell").hidden = false;
  applyAccessMode();
}

function showLockedView() {
  stopAutoRefresh();
  closeAnyOpenModal();
  document.getElementById("app-shell").hidden = true;
  document.getElementById("lock-screen").hidden = false;
  document.getElementById("setup-card").hidden = true;
  document.getElementById("lock-card").hidden = false;
  document.getElementById("lock-preview-hint").hidden = !api.isPreview();
  document.getElementById("back-to-public-btn").hidden = !state.publicStatus;
  const input = document.getElementById("access-key-input");
  input.value = "";
  input.type = "password";
  document.getElementById("lock-error").hidden = true;
  input.focus();
}

function showSetupView(configured) {
  stopAutoRefresh();
  closeAnyOpenModal();
  document.getElementById("app-shell").hidden = true;
  document.getElementById("lock-screen").hidden = false;
  document.getElementById("lock-card").hidden = true;
  document.getElementById("setup-card").hidden = false;

  const dbOk = Boolean(configured && configured.db);
  const keyOk = Boolean(configured && configured.accessKey);

  document.getElementById("setup-check-db").classList.toggle("is-ok", dbOk);
  document.getElementById("setup-dot-db").textContent = dbOk ? "✓" : "!";
  document.getElementById("setup-check-key").classList.toggle("is-ok", keyOk);
  document.getElementById("setup-dot-key").textContent = keyOk ? "✓" : "!";
}

async function syncSessionView() {
  const session = await api.getSession();
  const configured = session.configured || { db: false, accessKey: false };
  state.authenticated = Boolean(session.authenticated);
  state.publicStatus = Boolean(session.publicStatus);

  if (!configured.db || !configured.accessKey) {
    state.readOnly = false;
    showSetupView(configured);
    return;
  }

  const canKeepSession = hasActiveTabSession() && isReloadNavigation();
  if (state.authenticated && !canKeepSession) {
    clearTabSessionMarker();
    try {
      await api.logout({ clearAll: false });
    } catch {
    }
    state.authenticated = false;
  }

  if (state.authenticated) {
    state.readOnly = false;
    showUnlockedView();
    await loadAppData();
    return;
  }

  if (state.publicStatus) {
    state.readOnly = true;
    showUnlockedView();
    await loadAppData();
    return;
  }

  state.readOnly = false;
  showLockedView();
}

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

function bindEvents() {
  document.getElementById("theme-toggle-btn").addEventListener("click", toggleTheme);
  document.getElementById("lock-theme-btn").addEventListener("click", toggleTheme);

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setLang(btn.dataset.lang);
    });
  });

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
    btn.textContent = t("verifyingBtn");

    try {
      await api.login(input.value);
      markTabSessionActive();
      state.authenticated = true;
      state.readOnly = false;
      showUnlockedView();
      await loadAppData();
    } catch (err) {
      errorEl.textContent = err.message || t("errLoginFailed");
      errorEl.hidden = false;
      input.focus();
    } finally {
      btn.disabled = false;
      btn.textContent = t("unlockBtn");
    }
  });

  document.getElementById("lock-app-btn").addEventListener("click", handleSignOut);

  window.addEventListener("pageshow", async (e) => {
    if (!e.persisted || !state.authenticated) {
      return;
    }
    clearTabSessionMarker();
    try {
      await api.logout({ clearAll: false });
    } catch {
    }
    state.authenticated = false;
    state.readOnly = false;
    resetClientViewState();
    showLockedView();
  });

  document.getElementById("public-login-btn").addEventListener("click", () => {
    showLockedView();
  });

  document.getElementById("back-to-public-btn").addEventListener("click", async () => {
    if (!state.publicStatus) return;
    state.readOnly = true;
    showUnlockedView();
    await loadAppData();
  });

  document.getElementById("setup-recheck-btn").addEventListener("click", async () => {
    const btn = document.getElementById("setup-recheck-btn");
    btn.disabled = true;
    btn.textContent = t("setupCheckingBtn");
    try {
      await syncSessionView();
    } catch (err) {
      showToast(err.message || t("errNetwork"), "down");
    } finally {
      btn.disabled = false;
      btn.textContent = t("setupRecheckBtn");
    }
  });

  document.getElementById("refresh-targets-btn").addEventListener("click", () => {
    handleRefreshTargets(false);
  });

  document.getElementById("brand-home").addEventListener("click", () => {
    setActiveTab("dashboard");
  });

  document.getElementById("about-go-panel-btn").addEventListener("click", () => {
    setActiveTab("dashboard");
    window.scrollTo({ top: 0, behavior: "smooth" });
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
  document.getElementById("clear-all-logs-btn").addEventListener("click", openClearAllLogsConfirm);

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

  document.getElementById("target-sort").addEventListener("change", (e) => {
    state.sort = e.target.value;
    localStorage.setItem(STORAGE_KEYS.sort, state.sort);
    renderTargets();
  });

  const targetListEl = document.getElementById("target-list");

  targetListEl.addEventListener("click", (e) => {
    const actionBtn = e.target.closest("[data-action]");
    if (!actionBtn) return;

    const id = actionBtn.dataset.id;
    const action = actionBtn.dataset.action;

    if (state.readOnly && action !== "detail") {
      return;
    }

    if (action === "test") {
      handleRunTest(id);
    } else if (action === "toggle") {
      handleToggleTarget(id);
    } else if (action === "detail") {
      renderDetailModal(id);
      openModal("detail-modal");
    } else if (action === "clear-logs") {
      openClearTargetLogsConfirm(id);
    } else if (action === "edit") {
      const target = state.targets.find((item) => item.id === id);
      if (target) openTargetModal(target);
    } else if (action === "delete") {
      openDeleteConfirm(id);
    }
  });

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
  window.addEventListener("resize", hideTooltip);
  document.addEventListener("click", (e) => {
    if (!e.target.closest("[data-log-index]")) {
      hideTooltip();
    }
  });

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
        showToast(t("toastTargetUpdated"), "up");
      } else {
        await api.createTarget(payload);
        showToast(t("toastTargetAdded"), "up");
      }
      state.targets = await api.getTargets();
      closeModal("target-modal");
      setActiveTab("dashboard");
      renderDashboard();
    } catch (err) {
      if (handleUnauthorizedError(err)) {
        closeModal("target-modal");
        return;
      }
      errorEl.textContent = err.message || t("errSaveFailed");
      errorEl.hidden = false;
    }
  });

  document.getElementById("detail-test-btn").addEventListener("click", () => {
    if (state.detailTargetId) {
      handleRunTest(state.detailTargetId);
    }
  });

  document.getElementById("confirm-delete-btn").addEventListener("click", async () => {
    const pending = state.pendingConfirm;
    if (!pending) return;

    const btn = document.getElementById("confirm-delete-btn");
    btn.disabled = true;

    try {
      if (pending.type === "delete") {
        await api.deleteTarget(pending.id);
        state.targets = await api.getTargets();
        closeModal("confirm-modal");
        renderDashboard();
        showToast(t("toastTargetDeleted"));
      } else if (pending.type === "clearLogs") {
        await api.clearTargetLogs(pending.id);
        state.targets = await api.getTargets();
        closeModal("confirm-modal");
        renderDashboard();
        showToast(t("toastLogsCleared", { name: pending.name }));
      } else if (pending.type === "clearAllLogs") {
        await api.clearAllLogs();
        state.targets = await api.getTargets();
        closeModal("confirm-modal");
        renderDashboard();
        showToast(t("toastAllLogsCleared"));
      }
    } catch (err) {
      closeModal("confirm-modal");
      if (!handleUnauthorizedError(err)) {
        showToast(err.message || t("errActionFailed"), "down");
      }
    } finally {
      btn.disabled = false;
    }
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(btn.dataset.closeModal);
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop && backdrop.id !== "target-modal") {
        closeModal(backdrop.id);
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ["detail-modal", "confirm-modal"].forEach((id) => {
        const el = document.getElementById(id);
        if (el && !el.hidden) {
          closeModal(id);
        }
      });
    }
  });
}

async function init() {
  initTheme();
  initLang();
  const savedSort = localStorage.getItem(STORAGE_KEYS.sort);
  if (savedSort === "errors" || savedSort === "slowest" || savedSort === "name" || savedSort === "default") {
    state.sort = savedSort;
  }
  document.getElementById("target-sort").value = state.sort;
  applyTranslations();
  bindEvents();
  try {
    await syncSessionView();
  } catch {
    showLockedView();
  }
}

init();
