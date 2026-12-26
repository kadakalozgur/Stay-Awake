import test from "node:test";
import assert from "node:assert/strict";
import { isBlockedHostname, validateTargetUrl } from "../src/urlGuard.js";

test("allows public http and https urls", () => {
  const validUrls = [
    "https://my-api.azurewebsites.net/api/health",
    "https://demo.supabase.co/rest/v1/",
    "https://service.onrender.com/ping",
    "http://example.com/status"
  ];

  for (const url of validUrls) {
    const res = validateTargetUrl(url);
    assert.equal(res.ok, true, url);
  }
});

test("blocks localhost and internal domains", () => {
  const blocked = [
    "http://localhost:3000/health",
    "https://app.localhost/ping",
    "http://printer.local",
    "http://db.internal",
    "http://metadata.google.internal/computeMetadata/v1/"
  ];

  for (const url of blocked) {
    const res = validateTargetUrl(url);
    assert.equal(res.ok, false, url);
    assert.equal(res.code, "BLOCKED_HOST");
  }
});

test("blocks private and reserved ipv4 addresses", () => {
  const blockedHosts = [
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.5",
    "172.31.255.254",
    "192.168.1.10",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.0.1",
    "224.0.0.1"
  ];

  for (const host of blockedHosts) {
    assert.equal(isBlockedHostname(host), true, host);
  }
  assert.equal(isBlockedHostname("1.1.1.1"), false);
  assert.equal(isBlockedHostname("8.8.8.8"), false);
});

test("blocks private ipv6 and ipv4-mapped ipv6 addresses", () => {
  const blockedHosts = [
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:7f00:1"
  ];

  for (const host of blockedHosts) {
    assert.equal(isBlockedHostname(host), true, host);
  }
});

test("blocks unsupported protocols and embedded credentials", () => {
  assert.equal(validateTargetUrl("ftp://example.com/file").code, "INVALID_PROTOCOL");
  assert.equal(validateTargetUrl("file:///etc/passwd").code, "INVALID_PROTOCOL");
  assert.equal(validateTargetUrl("https://user:pass@example.com").code, "CREDENTIALS_NOT_ALLOWED");
  assert.equal(validateTargetUrl("not-a-url").code, "INVALID_URL");
});
