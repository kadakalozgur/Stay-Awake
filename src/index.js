import { runScheduledChecks } from "./cron.js";

function withSecurityHeaders(response) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function jsonResponse(data, status = 200) {
  return withSecurityHeaders(
    new Response(JSON.stringify(data), {
      status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store"
      }
    })
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return jsonResponse({
        ok: true,
        configured: {
          db: Boolean(env && env.DB),
          accessKey: Boolean(env && env.ACCESS_KEY)
        }
      });
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "API endpoints pending Stage 3." }, 501);
    }

    if (env && env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      return withSecurityHeaders(assetResponse);
    }

    return jsonResponse({ error: "Static assets binding is missing." }, 500);
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduledChecks(env));
  }
};
