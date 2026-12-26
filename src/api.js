import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  isAuthenticatedRequest,
  isPublicStatusEnabled,
  verifyAccessKey
} from "./auth.js";
import { checkTarget } from "./checker.js";
import {
  clearAllLogs,
  clearTargetLogs,
  createTarget,
  deleteTarget,
  getTargetById,
  getTargetLogs,
  listTargetsWithLogs,
  recordCheckResult,
  setTargetPaused,
  updateTarget
} from "./db.js";
import {
  checkLoginRateLimit,
  clearLoginRateLimit,
  getClientIpKey,
  recordFailedLogin
} from "./rateLimit.js";
import {
  parseJsonBody,
  sanitizeTargetForPublic,
  validateTargetPayload
} from "./validation.js";

function json(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  for (const [key, value] of Object.entries(extraHeaders)) {
    headers.set(key, value);
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function getSetupStatus(env) {
  const db = Boolean(env && env.DB);
  const accessKey = Boolean(env && env.ACCESS_KEY && String(env.ACCESS_KEY).trim());
  return { db, accessKey, ready: db && accessKey };
}

function isSameOriginMutation(request) {
  const origin = request.headers.get("Origin");
  if (!origin) {
    return true;
  }
  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function handleLogin(request, env, setup) {
  if (!setup.ready) {
    return json({ code: "SETUP_INCOMPLETE", error: "Sunucu kurulumu henüz tamamlanmadı." }, 503);
  }

  const secret = String(env.ACCESS_KEY).trim();
  const ipKey = await getClientIpKey(request, secret);
  const rateStatus = await checkLoginRateLimit(env.DB, ipKey);

  if (!rateStatus.allowed) {
    return json(
      {
        code: "RATE_LIMITED",
        retryAfterSeconds: rateStatus.retryAfterSeconds,
        error: "Çok fazla hatalı deneme yapıldı. Lütfen daha sonra tekrar deneyin."
      },
      429,
      { "Retry-After": String(rateStatus.retryAfterSeconds) }
    );
  }

  const body = await parseJsonBody(request);
  if (!body.ok) {
    return json({ code: body.code, error: body.error }, 400);
  }

  const candidate = String(body.data.accessKey || "").trim();
  if (!candidate) {
    return json({ code: "EMPTY_KEY", error: "Erişim anahtarı boş bırakılamaz." }, 400);
  }

  const valid = await verifyAccessKey(candidate, secret);
  if (!valid) {
    const failed = await recordFailedLogin(env.DB, ipKey);
    if (failed.blocked) {
      return json(
        {
          code: "RATE_LIMITED",
          retryAfterSeconds: failed.retryAfterSeconds,
          error: "Çok fazla hatalı deneme yapıldı. Lütfen daha sonra tekrar deneyin."
        },
        429,
        { "Retry-After": String(failed.retryAfterSeconds) }
      );
    }
    return json(
      {
        code: "INVALID_KEY",
        remaining: failed.remaining,
        error: "Erişim anahtarı hatalı."
      },
      401
    );
  }

  await clearLoginRateLimit(env.DB, ipKey);
  const token = await createSessionToken(secret);
  return json(
    { ok: true, authenticated: true },
    200,
    { "Set-Cookie": buildSessionCookie(token, request) }
  );
}

async function handleTargetsCollection(request, env, authenticated, publicStatus) {
  if (request.method === "GET") {
    if (!authenticated && !publicStatus) {
      return json({ code: "UNAUTHORIZED", error: "Oturum açmanız gerekiyor." }, 401);
    }
    const targets = await listTargetsWithLogs(env.DB);
    const result = authenticated ? targets : targets.map(sanitizeTargetForPublic);
    return json({ targets: result, readOnly: !authenticated });
  }

  if (request.method === "POST") {
    if (!authenticated) {
      return json({ code: "UNAUTHORIZED", error: "Oturum açmanız gerekiyor." }, 401);
    }
    const body = await parseJsonBody(request);
    if (!body.ok) {
      return json({ code: body.code, error: body.error }, 400);
    }
    const validation = validateTargetPayload(body.data);
    if (!validation.ok) {
      return json({ code: validation.code, error: validation.error }, 400);
    }
    const created = await createTarget(env.DB, validation.data);
    return json({ target: created }, 201);
  }

  return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
}

async function handleTargetItem(request, env, id, action, authenticated, publicStatus) {
  if (!id || id.length > 100) {
    return json({ code: "INVALID_ID", error: "Geçersiz hedef kimliği." }, 400);
  }

  if (action === "logs") {
    if (request.method === "GET") {
      if (!authenticated && !publicStatus) {
        return json({ code: "UNAUTHORIZED", error: "Oturum açmanız gerekiyor." }, 401);
      }
      const target = await getTargetById(env.DB, id);
      if (!target) {
        return json({ code: "NOT_FOUND", error: "Hedef bulunamadı." }, 404);
      }
      const logs = await getTargetLogs(env.DB, id);
      return json({ logs });
    }
    if (request.method === "DELETE") {
      if (!authenticated) {
        return json({ code: "UNAUTHORIZED", error: "Oturum açmanız gerekiyor." }, 401);
      }
      const updated = await clearTargetLogs(env.DB, id);
      if (!updated) {
        return json({ code: "NOT_FOUND", error: "Hedef bulunamadı." }, 404);
      }
      return json({ target: updated });
    }
    return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
  }

  if (!authenticated) {
    return json({ code: "UNAUTHORIZED", error: "Oturum açmanız gerekiyor." }, 401);
  }

  if (action === "toggle") {
    if (request.method !== "PATCH" && request.method !== "POST") {
      return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
    }
    const existing = await getTargetById(env.DB, id);
    if (!existing) {
      return json({ code: "NOT_FOUND", error: "Hedef bulunamadı." }, 404);
    }
    const updated = await setTargetPaused(env.DB, id, !existing.paused);
    return json({ target: updated });
  }

  if (action === "test") {
    if (request.method !== "POST") {
      return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
    }
    const target = await getTargetById(env.DB, id);
    if (!target) {
      return json({ code: "NOT_FOUND", error: "Hedef bulunamadı." }, 404);
    }
    const result = await checkTarget(target);
    const entry = await recordCheckResult(env.DB, target.id, result);
    const updated = await getTargetById(env.DB, id);
    updated.logs = await getTargetLogs(env.DB, id);
    return json({ target: updated, entry });
  }

  if (action) {
    return json({ code: "NOT_FOUND", error: "Uç nokta bulunamadı." }, 404);
  }

  if (request.method === "PUT") {
    const body = await parseJsonBody(request);
    if (!body.ok) {
      return json({ code: body.code, error: body.error }, 400);
    }
    const validation = validateTargetPayload(body.data);
    if (!validation.ok) {
      return json({ code: validation.code, error: validation.error }, 400);
    }
    const updated = await updateTarget(env.DB, id, validation.data);
    if (!updated) {
      return json({ code: "NOT_FOUND", error: "Hedef bulunamadı." }, 404);
    }
    return json({ target: updated });
  }

  if (request.method === "DELETE") {
    const deleted = await deleteTarget(env.DB, id);
    if (!deleted) {
      return json({ code: "NOT_FOUND", error: "Hedef bulunamadı." }, 404);
    }
    return json({ ok: true });
  }

  return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
}

export async function handleApiRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const setup = getSetupStatus(env);

  if (path === "/api/health" && request.method === "GET") {
    return json({
      ok: true,
      configured: { db: setup.db, accessKey: setup.accessKey }
    });
  }

  const isMutation = request.method !== "GET" && request.method !== "HEAD";
  if (isMutation && !isSameOriginMutation(request)) {
    return json({ code: "FORBIDDEN_ORIGIN", error: "Geçersiz istek kaynağı." }, 403);
  }

  const publicStatus = isPublicStatusEnabled(env);
  const authenticated = setup.ready ? await isAuthenticatedRequest(request, env) : false;

  if (path === "/api/auth/session") {
    if (request.method !== "GET") {
      return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
    }
    return json({
      configured: { db: setup.db, accessKey: setup.accessKey },
      authenticated,
      publicStatus
    });
  }

  if (path === "/api/auth/login") {
    if (request.method !== "POST") {
      return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
    }
    return handleLogin(request, env, setup);
  }

  if (path === "/api/auth/logout") {
    if (request.method !== "POST") {
      return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
    }
    const body = await parseJsonBody(request);
    const clearAll = Boolean(body.ok && body.data && body.data.clearAll);
    const headers = { "Set-Cookie": buildClearSessionCookie(request) };
    if (clearAll) {
      headers["Clear-Site-Data"] = '"cookies", "storage"';
    }
    return json({ ok: true, authenticated: false }, 200, headers);
  }

  if (path === "/api/logs") {
    if (!setup.ready) {
      return json({ code: "SETUP_INCOMPLETE", error: "Sunucu kurulumu henüz tamamlanmadı." }, 503);
    }
    if (request.method !== "DELETE") {
      return json({ code: "METHOD_NOT_ALLOWED", error: "Desteklenmeyen HTTP metodu." }, 405);
    }
    if (!authenticated) {
      return json({ code: "UNAUTHORIZED", error: "Oturum açmanız gerekiyor." }, 401);
    }
    const cleared = await clearAllLogs(env.DB);
    return json({ ok: true, cleared });
  }

  if (path === "/api/targets" || path.startsWith("/api/targets/")) {
    if (!setup.ready) {
      return json({ code: "SETUP_INCOMPLETE", error: "Sunucu kurulumu henüz tamamlanmadı." }, 503);
    }

    if (path === "/api/targets") {
      return handleTargetsCollection(request, env, authenticated, publicStatus);
    }

    const segments = path.slice("/api/targets/".length).split("/").filter(Boolean);
    if (segments.length === 1 || segments.length === 2) {
      let id;
      try {
        id = decodeURIComponent(segments[0]);
      } catch {
        return json({ code: "INVALID_ID", error: "Geçersiz hedef kimliği." }, 400);
      }
      const action = segments[1] || "";
      return handleTargetItem(request, env, id, action, authenticated, publicStatus);
    }
  }

  return json({ code: "NOT_FOUND", error: "Uç nokta bulunamadı." }, 404);
}
