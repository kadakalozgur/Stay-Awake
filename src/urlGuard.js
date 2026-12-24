const MAX_URL_LENGTH = 2048;

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog"
]);

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan"
];

function parseIpv4Parts(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) {
    return null;
  }
  const parts = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4])
  ];
  if (parts.some((n) => n < 0 || n > 255)) {
    return null;
  }
  return parts;
}

function isPrivateIpv4Parts(parts) {
  const [a, b] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function parseMappedIpv6ToIpv4(host) {
  if (!host.startsWith("::ffff:")) {
    return null;
  }
  const suffix = host.slice(7);
  const dotted = parseIpv4Parts(suffix);
  if (dotted) {
    return dotted;
  }
  const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(suffix);
  if (!hexMatch) {
    return null;
  }
  const high = parseInt(hexMatch[1], 16);
  const low = parseInt(hexMatch[2], 16);
  return [(high >> 8) & 255, high & 255, (low >> 8) & 255, low & 255];
}

function isPrivateIpv6(host) {
  if (!host.includes(":")) {
    return false;
  }
  if (host === "::" || host === "::1") {
    return true;
  }
  const mappedParts = parseMappedIpv6ToIpv4(host);
  if (mappedParts) {
    return isPrivateIpv4Parts(mappedParts);
  }
  if (/^f[cd][0-9a-f]{2}:/.test(host)) {
    return true;
  }
  if (/^fe[89ab][0-9a-f]:/.test(host)) {
    return true;
  }
  if (host.startsWith("ff")) {
    return true;
  }
  return false;
}

export function isBlockedHostname(rawHost) {
  const host = String(rawHost || "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");

  if (!host) {
    return true;
  }

  if (BLOCKED_HOSTNAMES.has(host)) {
    return true;
  }

  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return true;
  }

  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) {
    return true;
  }

  const ipv4Parts = parseIpv4Parts(host);
  if (ipv4Parts) {
    return isPrivateIpv4Parts(ipv4Parts);
  }

  if (isPrivateIpv6(host)) {
    return true;
  }

  return false;
}

export function validateTargetUrl(rawUrl) {
  const input = String(rawUrl || "").trim();
  if (!input || input.length > MAX_URL_LENGTH) {
    return { ok: false, code: "INVALID_URL", error: "Geçersiz URL uzunluğu." };
  }

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return { ok: false, code: "INVALID_URL", error: "Geçerli bir URL formatı girin." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      code: "INVALID_PROTOCOL",
      error: "Yalnızca http:// ve https:// adresleri desteklenir."
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: "CREDENTIALS_NOT_ALLOWED",
      error: "URL içinde kullanıcı adı veya parola kullanılamaz."
    };
  }

  if (isBlockedHostname(parsed.hostname)) {
    return {
      ok: false,
      code: "BLOCKED_HOST",
      error: "Yerel veya özel ağ adreslerine istek gönderilemez."
    };
  }

  return { ok: true, url: parsed.toString() };
}
