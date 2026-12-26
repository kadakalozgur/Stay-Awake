const initializedDbs = new WeakSet();

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS targets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET',
    interval_minutes INTEGER NOT NULL DEFAULT 15,
    timeout_seconds INTEGER NOT NULL DEFAULT 10,
    headers_json TEXT NOT NULL DEFAULT '[]',
    accept_auth_status INTEGER NOT NULL DEFAULT 0,
    paused INTEGER NOT NULL DEFAULT 0,
    last_checked_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS check_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_id TEXT NOT NULL,
    checked_at INTEGER NOT NULL,
    ok INTEGER NOT NULL,
    status_code INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL,
    error_message TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (target_id) REFERENCES targets(id) ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS idx_check_logs_target_time
    ON check_logs (target_id, checked_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_check_logs_checked_at
    ON check_logs (checked_at)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    ip_key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_start INTEGER NOT NULL,
    blocked_until INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE INDEX IF NOT EXISTS idx_rate_limits_window
    ON rate_limits (window_start)`
];

const CRON_JITTER_GRACE_MS = 15000;

function parseHeaders(raw) {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item) => item && typeof item.key === "string" && item.key.trim())
      .map((item) => ({
        key: item.key.trim(),
        value: typeof item.value === "string" ? item.value : String(item.value ?? "")
      }));
  } catch {
    return [];
  }
}

function mapTargetRow(row) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    method: row.method,
    intervalMinutes: Number(row.interval_minutes),
    timeoutSeconds: Number(row.timeout_seconds),
    headers: parseHeaders(row.headers_json),
    acceptAuthStatus: Boolean(row.accept_auth_status),
    paused: Boolean(row.paused),
    lastCheckedAt: row.last_checked_at ? new Date(Number(row.last_checked_at)).toISOString() : null,
    createdAt: new Date(Number(row.created_at)).toISOString(),
    updatedAt: new Date(Number(row.updated_at)).toISOString()
  };
}

function mapLogRow(row) {
  return {
    id: Number(row.id),
    timestamp: new Date(Number(row.checked_at)).toISOString(),
    ok: Boolean(row.ok),
    status: Number(row.status_code),
    durationMs: Number(row.duration_ms),
    error: row.error_message || ""
  };
}

export async function ensureSchema(db) {
  if (initializedDbs.has(db)) {
    return;
  }
  const statements = SCHEMA_STATEMENTS.map((sql) => db.prepare(sql));
  await db.batch(statements);

  const tableInfo = await db.prepare("PRAGMA table_info(targets)").all();
  const columns = tableInfo && Array.isArray(tableInfo.results) ? tableInfo.results : [];
  if (columns.length > 0 && !columns.some((col) => col.name === "accept_auth_status")) {
    try {
      await db
        .prepare("ALTER TABLE targets ADD COLUMN accept_auth_status INTEGER NOT NULL DEFAULT 0")
        .run();
    } catch (err) {
      const msg = String(err && err.message ? err.message : "").toLowerCase();
      if (!msg.includes("duplicate column")) {
        throw err;
      }
    }
  }

  initializedDbs.add(db);
}

export async function listTargets(db) {
  await ensureSchema(db);
  const { results } = await db
    .prepare("SELECT * FROM targets ORDER BY created_at DESC")
    .all();
  return (results || []).map(mapTargetRow);
}

export async function listTargetsWithLogs(db, limitPerTarget = 50) {
  await ensureSchema(db);
  const safeLimit = Math.max(1, Math.min(200, Number(limitPerTarget) || 50));

  const [targetsRes, logsRes] = await db.batch([
    db.prepare("SELECT * FROM targets ORDER BY created_at DESC"),
    db
      .prepare(
        `SELECT id, target_id, checked_at, ok, status_code, duration_ms, error_message
         FROM (
           SELECT
             id,
             target_id,
             checked_at,
             ok,
             status_code,
             duration_ms,
             error_message,
             ROW_NUMBER() OVER (PARTITION BY target_id ORDER BY checked_at DESC, id DESC) AS rn
           FROM check_logs
         )
         WHERE rn <= ?
         ORDER BY checked_at ASC, id ASC`
      )
      .bind(safeLimit)
  ]);

  const logsByTarget = new Map();
  for (const row of logsRes.results || []) {
    const list = logsByTarget.get(row.target_id) || [];
    list.push(mapLogRow(row));
    logsByTarget.set(row.target_id, list);
  }

  return (targetsRes.results || []).map((row) => {
    const target = mapTargetRow(row);
    target.logs = logsByTarget.get(target.id) || [];
    return target;
  });
}

export async function getTargetById(db, id) {
  await ensureSchema(db);
  const row = await db
    .prepare("SELECT * FROM targets WHERE id = ?")
    .bind(id)
    .first();
  return row ? mapTargetRow(row) : null;
}

export async function getDueTargets(db, nowMs = Date.now()) {
  await ensureSchema(db);
  const { results } = await db
    .prepare(
      `SELECT * FROM targets
       WHERE paused = 0
         AND (
           last_checked_at IS NULL
           OR (? - last_checked_at) >= (interval_minutes * 60000 - ?)
         )
       ORDER BY COALESCE(last_checked_at, 0) ASC`
    )
    .bind(nowMs, CRON_JITTER_GRACE_MS)
    .all();
  return (results || []).map(mapTargetRow);
}

export async function createTarget(db, data) {
  await ensureSchema(db);
  const id = crypto.randomUUID();
  const now = Date.now();
  const headersJson = JSON.stringify(data.headers || []);
  const acceptAuthStatus = data.acceptAuthStatus ? 1 : 0;

  await db
    .prepare(
      `INSERT INTO targets (
        id, name, url, method, interval_minutes, timeout_seconds,
        headers_json, accept_auth_status, paused, last_checked_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`
    )
    .bind(
      id,
      data.name,
      data.url,
      data.method,
      data.intervalMinutes,
      data.timeoutSeconds,
      headersJson,
      acceptAuthStatus,
      now,
      now
    )
    .run();

  const created = await getTargetById(db, id);
  created.logs = [];
  return created;
}

export async function updateTarget(db, id, data) {
  await ensureSchema(db);
  const existing = await getTargetById(db, id);
  if (!existing) {
    return null;
  }

  const now = Date.now();
  const headersJson = JSON.stringify(data.headers || []);
  const acceptAuthStatus = data.acceptAuthStatus ? 1 : 0;

  await db
    .prepare(
      `UPDATE targets
       SET name = ?, url = ?, method = ?, interval_minutes = ?,
           timeout_seconds = ?, headers_json = ?, accept_auth_status = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      data.name,
      data.url,
      data.method,
      data.intervalMinutes,
      data.timeoutSeconds,
      headersJson,
      acceptAuthStatus,
      now,
      id
    )
    .run();

  const updated = await getTargetById(db, id);
  updated.logs = await getTargetLogs(db, id);
  return updated;
}

export async function setTargetPaused(db, id, paused) {
  await ensureSchema(db);
  const existing = await getTargetById(db, id);
  if (!existing) {
    return null;
  }

  const now = Date.now();
  await db
    .prepare("UPDATE targets SET paused = ?, updated_at = ? WHERE id = ?")
    .bind(paused ? 1 : 0, now, id)
    .run();

  const updated = await getTargetById(db, id);
  updated.logs = await getTargetLogs(db, id);
  return updated;
}

export async function deleteTarget(db, id) {
  await ensureSchema(db);
  const [, deleteRes] = await db.batch([
    db.prepare("DELETE FROM check_logs WHERE target_id = ?").bind(id),
    db.prepare("DELETE FROM targets WHERE id = ?").bind(id)
  ]);
  return Boolean(deleteRes.meta && deleteRes.meta.changes > 0);
}

export async function clearTargetLogs(db, targetId) {
  await ensureSchema(db);
  const existing = await getTargetById(db, targetId);
  if (!existing) {
    return null;
  }

  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM check_logs WHERE target_id = ?").bind(targetId),
    db.prepare("UPDATE targets SET last_checked_at = NULL, updated_at = ? WHERE id = ?").bind(now, targetId)
  ]);

  const updated = await getTargetById(db, targetId);
  updated.logs = [];
  return updated;
}

export async function clearAllLogs(db) {
  await ensureSchema(db);
  const now = Date.now();
  const [deleteRes] = await db.batch([
    db.prepare("DELETE FROM check_logs"),
    db.prepare("UPDATE targets SET last_checked_at = NULL, updated_at = ?").bind(now)
  ]);
  return deleteRes.meta ? Number(deleteRes.meta.changes || 0) : 0;
}

export async function recordCheckResult(db, targetId, result) {
  await ensureSchema(db);
  const checkedAt = result.checkedAtMs || Date.now();
  const ok = result.ok ? 1 : 0;
  const statusCode = Number(result.status || 0);
  const durationMs = Math.max(0, Math.round(Number(result.durationMs || 0)));
  const errorMessage = String(result.error || "").slice(0, 300);

  const [insertRes] = await db.batch([
    db
      .prepare(
        `INSERT INTO check_logs (target_id, checked_at, ok, status_code, duration_ms, error_message)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(targetId, checkedAt, ok, statusCode, durationMs, errorMessage),
    db
      .prepare("UPDATE targets SET last_checked_at = ? WHERE id = ?")
      .bind(checkedAt, targetId)
  ]);

  return {
    id: insertRes.meta ? Number(insertRes.meta.last_row_id || 0) : 0,
    timestamp: new Date(checkedAt).toISOString(),
    ok: Boolean(ok),
    status: statusCode,
    durationMs,
    error: errorMessage
  };
}

export async function getTargetLogs(db, targetId, limit = 50) {
  await ensureSchema(db);
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const { results } = await db
    .prepare(
      `SELECT id, checked_at, ok, status_code, duration_ms, error_message
       FROM (
         SELECT id, checked_at, ok, status_code, duration_ms, error_message
         FROM check_logs
         WHERE target_id = ?
         ORDER BY checked_at DESC, id DESC
         LIMIT ?
       )
       ORDER BY checked_at ASC, id ASC`
    )
    .bind(targetId, safeLimit)
    .all();

  return (results || []).map(mapLogRow);
}

export async function pruneOldLogs(db, retentionDays = 30, nowMs = Date.now()) {
  await ensureSchema(db);
  const days = Math.max(1, Math.min(365, Number(retentionDays) || 30));
  const logCutoff = nowMs - days * 24 * 60 * 60 * 1000;
  const rateLimitCutoff = nowMs - 24 * 60 * 60 * 1000;

  const [logsRes] = await db.batch([
    db.prepare("DELETE FROM check_logs WHERE checked_at < ?").bind(logCutoff),
    db
      .prepare("DELETE FROM rate_limits WHERE window_start < ? AND blocked_until < ?")
      .bind(rateLimitCutoff, nowMs)
  ]);

  return logsRes.meta ? Number(logsRes.meta.changes || 0) : 0;
}
