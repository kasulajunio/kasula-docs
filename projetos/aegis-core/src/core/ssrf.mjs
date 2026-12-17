import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "metadata",
  "instance-data",
]);

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 10) return true; // RFC1918
  if (a === 127) return true; // loopback
  if (a === 0) return true; // "this" network
  if (a === 169 && b === 254) return true; // link-local / AWS/GCP/Azure IMDS
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
  if (a === 192 && b === 168) return true; // RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpv6(ip) {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return true;
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
  if (lower.startsWith("::ffff:")) {
    return isPrivateIpv4(lower.slice(7));
  }
  return false;
}

export function validateOutboundUrl(rawUrl, { allowLoopbackSandbox = false, sandboxPort = null, allowlist = [] } = {}) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl));
  } catch {
    return { ok: false, reason: "URL inválida." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: `Protocolo bloqueado por SSRF: ${parsed.protocol}` };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(host)) {
    return { ok: false, reason: `Host de metadados bloqueado por SSRF: ${host}` };
  }

  if (allowlist.includes(host) || allowlist.includes(parsed.host.toLowerCase())) {
    return { ok: true, url: parsed };
  }

  const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (isLoopback) {
    const port = Number(parsed.port || (parsed.protocol === "https:" ? 443 : 80));
    if (allowLoopbackSandbox && sandboxPort && port === Number(sandboxPort) && parsed.pathname.startsWith("/api/v1/sandbox/")) {
      return { ok: true, url: parsed, isSandbox: true };
    }
    return { ok: false, reason: `Destino loopback bloqueado por política SSRF (${parsed.host}).` };
  }

  const ipVer = net.isIP(host);
  if (ipVer === 4 && isPrivateIpv4(host)) {
    return { ok: false, reason: `Endereço IPv4 privado/reservado bloqueado por SSRF: ${host}` };
  }
  if (ipVer === 6 && isPrivateIpv6(host)) {
    return { ok: false, reason: `Endereço IPv6 privado/reservado bloqueado por SSRF: ${host}` };
  }
  if (host.endsWith(".local") || host.endsWith(".internal")) {
    return { ok: false, reason: `Domínio interno bloqueado por SSRF: ${host}` };
  }

  return { ok: true, url: parsed };
}
