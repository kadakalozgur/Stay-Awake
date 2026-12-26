import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeTargetForPublic, validateTargetPayload } from "../src/validation.js";

test("validates well-formed target payload", () => {
  const res = validateTargetPayload({
    name: "Portfolio API",
    url: "https://api.example.com/health",
    method: "get",
    intervalMinutes: 15,
    timeoutSeconds: 12,
    headers: [{ key: "x-health-key", value: "abc123" }],
    acceptAuthStatus: true
  });

  assert.equal(res.ok, true);
  assert.equal(res.data.method, "GET");
  assert.equal(res.data.acceptAuthStatus, true);
  assert.equal(res.data.headers.length, 1);
  assert.deepEqual(res.data.headers[0], { key: "x-health-key", value: "abc123" });
});

test("rejects invalid target fields and forbidden headers", () => {
  assert.equal(
    validateTargetPayload({ name: "", url: "https://example.com", method: "GET", intervalMinutes: 5 }).code,
    "INVALID_NAME"
  );
  assert.equal(
    validateTargetPayload({ name: "Bad", url: "http://127.0.0.1/health", method: "GET", intervalMinutes: 5 }).code,
    "BLOCKED_HOST"
  );
  assert.equal(
    validateTargetPayload({ name: "Bad", url: "https://example.com", method: "DELETE", intervalMinutes: 5 }).code,
    "INVALID_METHOD"
  );
  assert.equal(
    validateTargetPayload({ name: "Bad", url: "https://example.com", method: "GET", intervalMinutes: 0 }).code,
    "INVALID_INTERVAL"
  );
  assert.equal(
    validateTargetPayload({
      name: "Bad",
      url: "https://example.com",
      method: "GET",
      intervalMinutes: 10,
      timeoutSeconds: 90
    }).code,
    "INVALID_TIMEOUT"
  );
  assert.equal(
    validateTargetPayload({
      name: "Bad",
      url: "https://example.com",
      method: "GET",
      intervalMinutes: 10,
      headers: [{ key: "cf-connecting-ip", value: "1.2.3.4" }]
    }).code,
    "FORBIDDEN_HEADER"
  );
});

test("strips headers and query strings in public projection", () => {
  const sanitized = sanitizeTargetForPublic({
    id: "t1",
    name: "Supabase DB",
    url: "https://demo.supabase.co/rest/v1/?apikey=secret-token#frag",
    method: "GET",
    intervalMinutes: 720,
    timeoutSeconds: 15,
    headers: [{ key: "apikey", value: "secret-key" }],
    paused: false,
    lastCheckedAt: null,
    logs: []
  });

  assert.deepEqual(sanitized.headers, []);
  assert.equal(sanitized.url, "https://demo.supabase.co/rest/v1/");
});
