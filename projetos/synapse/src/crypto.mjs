import crypto from "node:crypto";

const ALG = "aes-256-gcm";

export function createSecretBox(masterKey) {
  const key = crypto.scryptSync(String(masterKey), "synapse-provider-salt-v1", 32, { N: 16384, r: 8, p: 1 });
  const fingerprint = crypto.createHash("sha256").update(key).digest("hex").slice(0, 14);

  function encrypt(plaintext, aad = "") {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALG, key, iv);
    if (aad) cipher.setAAD(Buffer.from(aad, "utf8"));
    const ct = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return JSON.stringify({ iv: iv.toString("base64url"), ct: ct.toString("base64url"), tag: tag.toString("base64url") });
  }

  function decrypt(blob, aad = "") {
    const { iv, ct, tag } = JSON.parse(blob);
    const decipher = crypto.createDecipheriv(ALG, key, Buffer.from(iv, "base64url"));
    if (aad) decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
  }

  return { encrypt, decrypt, fingerprint };
}

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length === 0 || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function shannonEntropy(str) {
  const s = String(str || "");
  if (s.length === 0) return 0;
  const freq = new Map();
  for (const ch of s) freq.set(ch, (freq.get(ch) || 0) + 1);
  let h = 0;
  for (const count of freq.values()) {
    const p = count / s.length;
    h -= p * Math.log2(p);
  }
  return Math.round(h * 1000) / 1000;
}

export function estimateTokens(text) {
  if (!text) return 0;
  const s = typeof text === "string" ? text : JSON.stringify(text);
  return Math.max(1, Math.ceil(s.length / 3.8));
}
