import crypto from "node:crypto";

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  try {
    const expected = Buffer.from(hex, "hex");
    const actual = crypto.scryptSync(String(password), salt, expected.length, { N: 16384, r: 8, p: 1 });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function signJwt(payload, secret, ttlSec = 28800) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + ttlSec,
      jti: crypto.randomUUID(),
    })
  ).toString("base64url");
  const signingInput = `${header}.${body}`;
  const sig = crypto.createHmac("sha256", secret).update(signingInput).digest("base64url");
  return `${signingInput}.${sig}`;
}

export function verifyJwt(token, secret) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sigB64] = parts;
  try {
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    const expectedSig = crypto.createHmac("sha256", secret).update(`${headerB64}.${bodyB64}`).digest();
    const actualSig = Buffer.from(sigB64, "base64url");
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(bodyB64, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

export function generateApiKey(prefix = "agk_live") {
  const raw = `${prefix}_${crypto.randomBytes(24).toString("base64url")}`;
  return {
    token: raw,
    prefix: raw.slice(0, 16),
    hash: sha256Hex(raw),
  };
}

export function sha256Hex(input) {
  return crypto.createHash("sha256").update(String(input)).digest("hex");
}

export function signWebhook(secret, timestamp, rawBody) {
  const hex = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `sha256=${hex}`;
}

export function verifyWebhookSignature(secret, timestampHeader, signatureHeader, rawBody, toleranceSec = 300) {
  const ts = Number.parseInt(String(timestampHeader || ""), 10);
  if (!Number.isFinite(ts)) return { ok: false, reason: "Cabeçalho X-Aegis-Timestamp ausente ou inválido." };
  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > toleranceSec) {
    return { ok: false, reason: "Timestamp do webhook fora da janela de tolerância (proteção contra replay)." };
  }
  if (!signatureHeader || !String(signatureHeader).startsWith("sha256=")) {
    return { ok: false, reason: "Cabeçalho X-Aegis-Signature ausente ou malformado." };
  }
  const providedHex = String(signatureHeader).slice(7).trim();
  const expectedHex = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  try {
    const a = Buffer.from(providedHex, "hex");
    const b = Buffer.from(expectedHex, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: "Assinatura HMAC-SHA256 inválida." };
    }
    return { ok: true, timestamp: ts };
  } catch {
    return { ok: false, reason: "Assinatura HMAC-SHA256 inválida." };
  }
}
