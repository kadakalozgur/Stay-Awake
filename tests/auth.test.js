import test from "node:test";
import assert from "node:assert/strict";
import {
  buildClearSessionCookie,
  buildSessionCookie,
  createSessionToken,
  isPublicStatusEnabled,
  readSessionCookie,
  verifyAccessKey,
  verifySessionToken
} from "../src/auth.js";

test("verifies access key accurately", async () => {
  assert.equal(await verifyAccessKey("my-secret-key", "my-secret-key"), true);
  assert.equal(await verifyAccessKey(" my-secret-key ", "my-secret-key"), true);
  assert.equal(await verifyAccessKey("wrong-key", "my-secret-key"), false);
  assert.equal(await verifyAccessKey("", "my-secret-key"), false);
  assert.equal(await verifyAccessKey("my-secret-key", ""), false);
});

test("signs and verifies session tokens with expiry and rotation", async () => {
  const now = 1700000000000;
  const token = await createSessionToken("secret-1", { nowMs: now, ttlSeconds: 60 });

  assert.equal(await verifySessionToken(token, "secret-1", { nowMs: now + 30000 }), true);
  assert.equal(await verifySessionToken(token, "secret-1", { nowMs: now + 61000 }), false);
  assert.equal(await verifySessionToken(token, "secret-2", { nowMs: now + 10000 }), false);
  assert.equal(await verifySessionToken(token + "x", "secret-1", { nowMs: now + 10000 }), false);
});

test("builds and reads session cookies safely", () => {
  const httpsReq = new Request("https://stay-awake.example.workers.dev/api/auth/login");
  const httpReq = new Request("http://localhost:8787/api/auth/login");

  const httpsCookie = buildSessionCookie("tok.sig", httpsReq);
  assert.match(httpsCookie, /HttpOnly/);
  assert.match(httpsCookie, /SameSite=Lax/);
  assert.match(httpsCookie, /Secure/);
  assert.doesNotMatch(httpsCookie, /Max-Age=/);

  const httpCookie = buildSessionCookie("tok.sig", httpReq);
  assert.match(httpCookie, /HttpOnly/);
  assert.doesNotMatch(httpCookie, /Secure/);
  assert.doesNotMatch(httpCookie, /Max-Age=/);

  const cleared = buildClearSessionCookie(httpsReq);
  assert.match(cleared, /Max-Age=0/);

  const withCookies = new Request("https://stay-awake.example.workers.dev/api/targets", {
    headers: { Cookie: "other=1; stay_awake_session=abc.def; theme=dark" }
  });
  assert.equal(readSessionCookie(withCookies), "abc.def");
});

test("defaults public status mode strictly to false", () => {
  assert.equal(isPublicStatusEnabled({}), false);
  assert.equal(isPublicStatusEnabled({ PUBLIC_STATUS: "false" }), false);
  assert.equal(isPublicStatusEnabled({ PUBLIC_STATUS: "1" }), false);
  assert.equal(isPublicStatusEnabled({ PUBLIC_STATUS: "true" }), true);
  assert.equal(isPublicStatusEnabled({ PUBLIC_STATUS: "TRUE" }), true);
});
