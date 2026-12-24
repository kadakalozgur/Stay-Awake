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
      const visual = getTargetVisual(target, status);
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
        <article class="target-card accent-${visual.accent}${target.paused ? " is-paused" : ""}" data-card-id="${escapeHtml(target.id)}">
          <div class="target-icon-tile is-${visual.tileTone}" aria-hidden="true">${visual.icon}</div>

          <div class="target-body">
            <div class="target-top">
              <div class="target-info">
                <div class="target-head">
                  <span class="status-badge is-${status}">${getStatusLabel(status)}</span>
                  <h3 class="target-name">${escapeHtml(target.name)}</h3>
                </div>
                <a class="target-url" href="${escapeHtml(target.url)}" target="_blank" rel="noopener noreferrer">
                  <span>${escapeHtml(target.url)}</span>
                  ${ICONS.externalLink}
                </a>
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
                <button type="button" class="btn btn-primary btn-sm" data-action="test" data-id="${escapeHtml(target.id)}"${isTesting ? " disabled" : ""}>
                  ${isTesting ? '<span class="spinner" aria-hidden="true"></span><span>Test ediliyor...</span>' : `${ICONS.play}<span>Şimdi Test Et</span>`}
                </button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="toggle" data-id="${escapeHtml(target.id)}">
                  ${target.paused ? `${ICONS.play}<span>Başlat</span>` : `${ICONS.pause}<span>Duraklat</span>`}
                </button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="detail" data-id="${escapeHtml(target.id)}">
                  ${ICONS.doc}<span>Detay &amp; Loglar</span>
                </button>
              </div>
              <div class="target-actions-right">
                <button type="button" class="btn btn-ghost btn-sm" data-action="edit" data-id="${escapeHtml(target.id)}">
                  ${ICONS.edit}<span>Düzenle</span>
                </button>
                <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete" data-id="${escapeHtml(target.id)}">
                  ${ICONS.trash}<span>Sil</span>
                </button>
              </div>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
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
          <stop offset="0%" stop-color="var(--accent-light)" stop-opacity="0.26"></stop>
          <stop offset="100%" stop-color="var(--accent-light)" stop-opacity="0"></stop>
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
    : `${ICONS.play}<span>Şimdi Test Et</span>`;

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

function renderDashboard() {
  renderSummary();
  renderTargets();
  if (state.detailTargetId) {
    renderDetailModal(state.detailTargetId);
  }
}
