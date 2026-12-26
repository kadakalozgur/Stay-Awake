import test from "node:test";
import assert from "node:assert/strict";
import { checkTarget } from "../src/checker.js";

test("checks healthy target and forwards custom headers", async () => {
  let receivedHeaders = null;
  let now = 1000;

  const mockFetch = async (url, init) => {
    receivedHeaders = init.headers;
    now += 145;
    return new Response("ok", { status: 200, statusText: "OK" });
  };

  const result = await checkTarget(
    {
      url: "https://api.example.com/health",
      method: "GET",
      timeoutSeconds: 10,
      headers: [{ key: "x-health-key", value: "secret-1" }]
    },
    { fetchFn: mockFetch, nowFn: () => now }
  );

  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.durationMs, 145);
  assert.equal(receivedHeaders.get("x-health-key"), "secret-1");
});

test("blocks redirect to private metadata ip", async () => {
  const mockFetch = async () =>
    new Response(null, {
      status: 302,
      headers: { Location: "http://169.254.169.254/latest/meta-data" }
    });

  const result = await checkTarget(
    { url: "https://public.example.com/jump", method: "GET", timeoutSeconds: 10, headers: [] },
    { fetchFn: mockFetch }
  );

  assert.equal(result.ok, false);
  assert.equal(result.status, 0);
});

test("strips custom headers on cross-origin redirect", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, key: init.headers.get("apikey") });
    if (calls.length === 1) {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://other-origin.example.org/done" }
      });
    }
    return new Response("ok", { status: 200 });
  };

  const result = await checkTarget(
    {
      url: "https://origin-a.example.com/start",
      method: "GET",
      timeoutSeconds: 10,
      headers: [{ key: "apikey", value: "top-secret" }]
    },
    { fetchFn: mockFetch }
  );

  assert.equal(result.ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].key, "top-secret");
  assert.equal(calls[1].key, null);
});

test("reports 5xx responses as failed checks", async () => {
  const mockFetch = async () => new Response("down", { status: 503, statusText: "Service Unavailable" });

  const result = await checkTarget(
    { url: "https://api.example.com/ping", method: "GET", timeoutSeconds: 10, headers: [] },
    { fetchFn: mockFetch }
  );

  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
  assert.match(result.error, /503/);
});

test("treats 401 and 403 as healthy only when acceptAuthStatus is enabled and keeps 404 failing", async () => {
  const fetch401 = async () => new Response("Unauthorized", { status: 401, statusText: "Unauthorized" });
  const fetch403 = async () => new Response("Forbidden", { status: 403, statusText: "Forbidden" });
  const fetch404 = async () => new Response("Not Found", { status: 404, statusText: "Not Found" });

  const strict401 = await checkTarget(
    { url: "https://api.example.com/private", method: "GET", timeoutSeconds: 10, headers: [] },
    { fetchFn: fetch401 }
  );
  assert.equal(strict401.ok, false);
  assert.equal(strict401.status, 401);

  const allowed401 = await checkTarget(
    {
      url: "https://api.example.com/private",
      method: "GET",
      timeoutSeconds: 10,
      headers: [],
      acceptAuthStatus: true
    },
    { fetchFn: fetch401 }
  );
  assert.equal(allowed401.ok, true);
  assert.equal(allowed401.status, 401);
  assert.equal(allowed401.error, "");

  const allowed403 = await checkTarget(
    {
      url: "https://api.example.com/admin",
      method: "GET",
      timeoutSeconds: 10,
      headers: [],
      acceptAuthStatus: true
    },
    { fetchFn: fetch403 }
  );
  assert.equal(allowed403.ok, true);
  assert.equal(allowed403.status, 403);

  const stillFail404 = await checkTarget(
    {
      url: "https://api.example.com/missing",
      method: "GET",
      timeoutSeconds: 10,
      headers: [],
      acceptAuthStatus: true
    },
    { fetchFn: fetch404 }
  );
  assert.equal(stillFail404.ok, false);
  assert.equal(stillFail404.status, 404);
});
