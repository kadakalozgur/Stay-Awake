import test from "node:test";
import assert from "node:assert/strict";
import { handleApiRequest } from "../src/api.js";

function createMockD1() {
  const targets = new Map();
  const logs = [];
  const rateLimits = new Map();
  let nextLogId = 1;

  function makeStatement(sql, params = []) {
    const normalized = sql.replace(/\s+/g, " ").trim();
    return {
      bind(...args) {
        return makeStatement(sql, args);
      },
      async first() {
        if (normalized.startsWith("SELECT * FROM targets WHERE id = ?")) {
          return targets.get(params[0]) || null;
        }
        if (normalized.startsWith("SELECT attempts, window_start, blocked_until FROM rate_limits WHERE ip_key = ?")) {
          return rateLimits.get(params[0]) || null;
        }
        return null;
      },
      async all() {
        if (normalized.startsWith("PRAGMA table_info(targets)")) {
          return { results: [{ name: "id" }, { name: "accept_auth_status" }] };
        }
        if (normalized.startsWith("SELECT * FROM targets ORDER BY created_at DESC")) {
          const rows = [...targets.values()].sort((a, b) => b.created_at - a.created_at);
          return { results: rows };
        }
        if (normalized.includes("FROM check_logs") && normalized.includes("PARTITION BY target_id")) {
          return { results: [...logs] };
        }
        if (normalized.includes("FROM check_logs") && normalized.includes("WHERE target_id = ?")) {
          return { results: logs.filter((l) => l.target_id === params[0]) };
        }
        return { results: [] };
      },
      async run() {
        if (normalized.startsWith("CREATE TABLE") || normalized.startsWith("CREATE INDEX") || normalized.startsWith("ALTER TABLE")) {
          return { meta: { changes: 0 } };
        }
        if (normalized.startsWith("INSERT INTO targets")) {
          const [
            id,
            name,
            url,
            method,
            intervalMinutes,
            timeoutSeconds,
            headersJson,
            acceptAuthStatus,
            createdAt,
            updatedAt
          ] = params;
          targets.set(id, {
            id,
            name,
            url,
            method,
            interval_minutes: intervalMinutes,
            timeout_seconds: timeoutSeconds,
            headers_json: headersJson,
            accept_auth_status: acceptAuthStatus,
            paused: 0,
            last_checked_at: null,
            created_at: createdAt,
            updated_at: updatedAt
          });
          return { meta: { changes: 1 } };
        }
        if (normalized.startsWith("UPDATE targets SET name = ?")) {
          const [
            name,
            url,
            method,
            intervalMinutes,
            timeoutSeconds,
            headersJson,
            acceptAuthStatus,
            updatedAt,
            id
          ] = params;
          const existing = targets.get(id);
          if (!existing) return { meta: { changes: 0 } };
          targets.set(id, {
            ...existing,
            name,
            url,
            method,
            interval_minutes: intervalMinutes,
            timeout_seconds: timeoutSeconds,
            headers_json: headersJson,
            accept_auth_status: acceptAuthStatus,
            updated_at: updatedAt
          });
          return { meta: { changes: 1 } };
        }
        if (normalized.startsWith("UPDATE targets SET paused = ?")) {
          const [paused, updatedAt, id] = params;
          const existing = targets.get(id);
          if (!existing) return { meta: { changes: 0 } };
          targets.set(id, { ...existing, paused, updated_at: updatedAt });
          return { meta: { changes: 1 } };
        }
        if (normalized.startsWith("UPDATE targets SET last_checked_at = NULL, updated_at = ? WHERE id = ?")) {
          const [updatedAt, id] = params;
          const existing = targets.get(id);
          if (!existing) return { meta: { changes: 0 } };
          targets.set(id, { ...existing, last_checked_at: null, updated_at: updatedAt });
          return { meta: { changes: 1 } };
        }
        if (normalized.startsWith("UPDATE targets SET last_checked_at = NULL, updated_at = ?")) {
          const [updatedAt] = params;
          for (const [id, existing] of targets.entries()) {
            targets.set(id, { ...existing, last_checked_at: null, updated_at: updatedAt });
          }
          return { meta: { changes: targets.size } };
        }
        if (normalized === "DELETE FROM check_logs") {
          const count = logs.length;
          logs.length = 0;
          return { meta: { changes: count } };
        }
        if (normalized.startsWith("DELETE FROM check_logs WHERE target_id = ?")) {
          for (let i = logs.length - 1; i >= 0; i -= 1) {
            if (logs[i].target_id === params[0]) logs.splice(i, 1);
          }
          return { meta: { changes: 1 } };
        }
        if (normalized.startsWith("DELETE FROM targets WHERE id = ?")) {
          const existed = targets.delete(params[0]);
          return { meta: { changes: existed ? 1 : 0 } };
        }
        if (normalized.startsWith("INSERT INTO check_logs")) {
          const [targetId, checkedAt, ok, statusCode, durationMs, errorMessage] = params;
          const id = nextLogId++;
          logs.push({
            id,
            target_id: targetId,
            checked_at: checkedAt,
            ok,
            status_code: statusCode,
            duration_ms: durationMs,
            error_message: errorMessage
          });
          return { meta: { changes: 1, last_row_id: id } };
        }
        if (normalized.startsWith("INSERT INTO rate_limits")) {
          const [ipKey, attempts, windowStart, blockedUntil] = params;
          rateLimits.set(ipKey, {
            ip_key: ipKey,
            attempts,
            window_start: windowStart,
            blocked_until: blockedUntil
          });
          return { meta: { changes: 1 } };
        }
        if (normalized.startsWith("DELETE FROM rate_limits WHERE ip_key = ?")) {
          rateLimits.delete(params[0]);
          return { meta: { changes: 1 } };
        }
        return { meta: { changes: 0 } };
      }
    };
  }

  return {
    prepare(sql) {
      return makeStatement(sql);
    },
    async batch(statements) {
      const results = [];
      for (const stmt of statements) {
        const out = await stmt.all();
        const runRes = await stmt.run();
        results.push({ results: out.results, meta: runRes.meta });
      }
      return results;
    }
  };
}

test("blocks targets api when setup is incomplete", async () => {
  const env = { DB: createMockD1() };
  const res = await handleApiRequest(new Request("https://app.workers.dev/api/targets"), env);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.equal(body.code, "SETUP_INCOMPLETE");
});

test("enforces auth, rate limit, csrf, and target lifecycle", async () => {
  const env = { DB: createMockD1(), ACCESS_KEY: "super-secret-pass", PUBLIC_STATUS: "false" };

  const unauthRes = await handleApiRequest(new Request("https://app.workers.dev/api/targets"), env);
  assert.equal(unauthRes.status, 401);

  const csrfRes = await handleApiRequest(
    new Request("https://app.workers.dev/api/auth/login", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ accessKey: "super-secret-pass" })
    }),
    env
  );
  assert.equal(csrfRes.status, 403);

  for (let i = 0; i < 4; i += 1) {
    const wrong = await handleApiRequest(
      new Request("https://app.workers.dev/api/auth/login", {
        method: "POST",
        headers: { "CF-Connecting-IP": "203.0.113.10", "Content-Type": "application/json" },
        body: JSON.stringify({ accessKey: "wrong" })
      }),
      env
    );
    assert.equal(wrong.status, 401);
  }

  const fifthWrong = await handleApiRequest(
    new Request("https://app.workers.dev/api/auth/login", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.10", "Content-Type": "application/json" },
      body: JSON.stringify({ accessKey: "wrong" })
    }),
    env
  );
  assert.equal(fifthWrong.status, 429);
  assert.ok(fifthWrong.headers.get("Retry-After"));

  const loginRes = await handleApiRequest(
    new Request("https://app.workers.dev/api/auth/login", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.20", "Content-Type": "application/json" },
      body: JSON.stringify({ accessKey: "super-secret-pass" })
    }),
    env
  );
  assert.equal(loginRes.status, 200);
  const cookieHeader = loginRes.headers.get("Set-Cookie").split(";")[0];

  const createRes = await handleApiRequest(
    new Request("https://app.workers.dev/api/targets", {
      method: "POST",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Azure API",
        url: "https://my-api.azurewebsites.net/health?token=hide-me",
        method: "GET",
        intervalMinutes: 15,
        timeoutSeconds: 10,
        headers: [{ key: "x-health-key", value: "top-secret" }],
        acceptAuthStatus: true
      })
    }),
    env
  );
  assert.equal(createRes.status, 201);
  const { target } = await createRes.json();
  assert.equal(target.name, "Azure API");
  assert.equal(target.acceptAuthStatus, true);

  env.PUBLIC_STATUS = "true";
  const publicRes = await handleApiRequest(new Request("https://app.workers.dev/api/targets"), env);
  assert.equal(publicRes.status, 200);
  const publicData = await publicRes.json();
  assert.equal(publicData.readOnly, true);
  assert.deepEqual(publicData.targets[0].headers, []);
  assert.equal(publicData.targets[0].url, "https://my-api.azurewebsites.net/health");

  const publicCreate = await handleApiRequest(
    new Request("https://app.workers.dev/api/targets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Hack", url: "https://example.com", method: "GET", intervalMinutes: 5 })
    }),
    env
  );
  assert.equal(publicCreate.status, 401);

  const toggleRes = await handleApiRequest(
    new Request(`https://app.workers.dev/api/targets/${target.id}/toggle`, {
      method: "PATCH",
      headers: { Cookie: cookieHeader }
    }),
    env
  );
  assert.equal(toggleRes.status, 200);
  const toggled = await toggleRes.json();
  assert.equal(toggled.target.paused, true);

  const unauthClear = await handleApiRequest(
    new Request("https://app.workers.dev/api/logs", { method: "DELETE" }),
    env
  );
  assert.equal(unauthClear.status, 401);

  const clearTargetRes = await handleApiRequest(
    new Request(`https://app.workers.dev/api/targets/${target.id}/logs`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader }
    }),
    env
  );
  assert.equal(clearTargetRes.status, 200);
  const clearedTargetBody = await clearTargetRes.json();
  assert.deepEqual(clearedTargetBody.target.logs, []);

  const clearAllRes = await handleApiRequest(
    new Request("https://app.workers.dev/api/logs", {
      method: "DELETE",
      headers: { Cookie: cookieHeader }
    }),
    env
  );
  assert.equal(clearAllRes.status, 200);
  const clearAllBody = await clearAllRes.json();
  assert.equal(clearAllBody.ok, true);

  const deleteRes = await handleApiRequest(
    new Request(`https://app.workers.dev/api/targets/${target.id}`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader }
    }),
    env
  );
  assert.equal(deleteRes.status, 200);

  const logoutRes = await handleApiRequest(
    new Request("https://app.workers.dev/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookieHeader, "Content-Type": "application/json" },
      body: JSON.stringify({ clearAll: true })
    }),
    env
  );
  assert.equal(logoutRes.status, 200);
  assert.match(logoutRes.headers.get("Set-Cookie") || "", /Max-Age=0/);
  assert.equal(logoutRes.headers.get("Clear-Site-Data"), '"cookies", "storage"');
});
