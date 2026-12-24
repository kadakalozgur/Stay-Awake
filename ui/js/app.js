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
    btn.innerHTML = `${ICONS.bolt}<span>Tümünü Test Et</span>`;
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
