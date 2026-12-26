const ICONS = {
  cloud: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"></path></svg>`,
  database: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="8" ry="3"></ellipse><path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"></path><path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"></path></svg>`,
  globe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18"></path><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z"></path></svg>`,
  alert: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
  pauseTile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>`,
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5.25a1 1 0 0 1 1.52-.85l10.5 6.75a1 1 0 0 1 0 1.7l-10.5 6.75A1 1 0 0 1 7 18.75V5.25z"></path></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>`,
  doc: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="13" y2="17"></line></svg>`,
  edit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`,
  externalLink: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4.5 13.5h6L9.5 22 19.5 10.5h-6L13 2z"></path></svg>`,
  eraser: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20H7L3 16a1 1 0 0 1 0-1.41l9.59-9.59a2 2 0 0 1 2.82 0l5.18 5.18a2 2 0 0 1 0 2.82L13.5 20"></path><path d="M8.5 10.5l5 5"></path></svg>`
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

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
  if (status === "up") return t("statusUp");
  if (status === "down") return t("statusDown");
  return t("statusPaused");
}

function getTargetVisual(target, status) {
  if (status === "down") {
    return { accent: "down", tileTone: "down", icon: ICONS.alert };
  }
  if (status === "paused") {
    return { accent: "paused", tileTone: "paused", icon: ICONS.pauseTile };
  }

  const hint = `${target.name} ${target.url}`.toLowerCase();
  if (hint.includes("supabase") || hint.includes("db") || hint.includes("database") || hint.includes("rest/v1")) {
    return { accent: "up", tileTone: "neutral", icon: ICONS.database };
  }
  if (target.method === "HEAD" || hint.includes("blog") || hint.includes("site")) {
    return { accent: "up", tileTone: "neutral", icon: ICONS.globe };
  }
  return { accent: "up", tileTone: "neutral", icon: ICONS.cloud };
}

function formatInterval(minutes) {
  if (minutes < 60) {
    return t("unitMin", { n: minutes });
  }
  if (minutes % 60 === 0) {
    return t("unitHour", { n: minutes / 60 });
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return t("unitHourMin", { h: hours, m: rem });
}

function formatRelativeTime(isoString) {
  if (!isoString) {
    return t("noCheckYet");
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoString).getTime()) / 1000));
  if (diffSec < 45) return t("justNow");
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return t("minAgo", { n: diffMin });
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return t("hourAgo", { n: diffHour });
  const diffDay = Math.floor(diffHour / 24);
  return t("dayAgo", { n: diffDay });
}

function formatDateTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString(getLocale(), {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function formatShortTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleTimeString(getLocale(), {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatStatusCode(entry) {
  if (entry.status === 0) {
    return t("timedOut");
  }
  return `HTTP ${entry.status}`;
}

function formatEntryError(entry) {
  if (entry.ok) {
    return "";
  }
  if (entry.status === 0) {
    const sec = Math.max(1, Math.round(entry.durationMs / 1000));
    return t("errTimeoutDetail", { sec });
  }
  return entry.error || formatStatusCode(entry);
}

function formatPercent(value) {
  const fixed = value.toFixed(1);
  return getLang() === "en" ? `${fixed}%` : `%${fixed}`;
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
  document.getElementById("floating-tooltip").hidden = true;
}

function buildCheckTooltipHtml(entry) {
  const statusClass = entry.ok ? "text-up" : "text-down";
  const statusText = formatStatusCode(entry);
  const errText = formatEntryError(entry);
  const errorRow = errText ? `<div class="tooltip-error">${escapeHtml(errText)}</div>` : "";

  return `
    <div class="tooltip-time">${escapeHtml(formatDateTime(entry.timestamp))}</div>
    <div class="tooltip-row">
      <span>${escapeHtml(t("tooltipStatus"))}</span>
      <strong class="${statusClass}">${escapeHtml(statusText)}</strong>
    </div>
    <div class="tooltip-row">
      <span>${escapeHtml(t("tooltipLatency"))}</span>
      <strong>${entry.durationMs} ms</strong>
    </div>
    ${errorRow}
  `;
}
