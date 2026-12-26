import { handleApiRequest } from "./api.js";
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      try {
        const apiResponse = await handleApiRequest(request, env);
        return withSecurityHeaders(apiResponse);
      } catch {
        return withSecurityHeaders(
          new Response(JSON.stringify({ code: "INTERNAL_ERROR", error: "Beklenmeyen sunucu hatası." }), {
            status: 500,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Cache-Control": "no-store"
            }
          })
        );
      }
    }

    if (env && env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      return withSecurityHeaders(assetResponse);
    }

    return withSecurityHeaders(
      new Response(JSON.stringify({ code: "MISSING_ASSETS", error: "Static assets binding is missing." }), {
        status: 500,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store"
        }
      })
    );
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runScheduledChecks(env));
  }
};
