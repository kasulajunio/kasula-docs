import crypto from "node:crypto";

const ALG = "aes-256-gcm";
const ENVELOPE_VERSION = "AEGIS-ENV-AES-256-GCM-V1";

/**
 * Envelope Encryption KMS:
 *  - Master Key -> 256-bit KEK via scrypt (derived once at boot).
 *  - Each secret version generates a unique 256-bit random DEK.
 *  - DEK encrypts plaintext with AES-256-GCM + AAD (tenant:namespace:name:version).
 *  - KEK wraps DEK with AES-256-GCM + AAD.
 */
export function createKms(masterKey, keyId = "kek-v1") {
  if (!masterKey || String(masterKey).length < 16) {
    throw new Error("Master key must be at least 16 characters.");
  }
  const kek = crypto.scryptSync(String(masterKey), "aegis-kms-kek-salt-v1", 32, { N: 16384, r: 8, p: 1 });
  const fingerprint = crypto.createHash("sha256").update(kek).digest("hex").slice(0, 16);

  function encrypt(plaintext, aad = "") {
    const dek = crypto.randomBytes(32);
    try {
      const dataIv = crypto.randomBytes(12);
      const dataCipher = crypto.createCipheriv(ALG, dek, dataIv);
      if (aad) dataCipher.setAAD(Buffer.from(`${aad}:data`, "utf8"));
      const ciphertext = Buffer.concat([dataCipher.update(String(plaintext), "utf8"), dataCipher.final()]);
      const dataTag = dataCipher.getAuthTag();

      const dekIv = crypto.randomBytes(12);
      const dekCipher = crypto.createCipheriv(ALG, kek, dekIv);
      if (aad) dekCipher.setAAD(Buffer.from(`${aad}:dek`, "utf8"));
      const wrappedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
      const dekTag = dekCipher.getAuthTag();

      return {
        v: ENVELOPE_VERSION,
        kid: keyId,
        wdek: wrappedDek.toString("base64url"),
        div: dekIv.toString("base64url"),
        dtag: dekTag.toString("base64url"),
        ct: ciphertext.toString("base64url"),
        iv: dataIv.toString("base64url"),
        tag: dataTag.toString("base64url"),
      };
    } finally {
      dek.fill(0);
    }
  }

  function decrypt(envelope, aad = "") {
    const env = typeof envelope === "string" ? JSON.parse(envelope) : envelope;
    if (!env || env.v !== ENVELOPE_VERSION) {
      throw new Error("Unsupported envelope format.");
    }
    const dekDecipher = crypto.createDecipheriv(ALG, kek, Buffer.from(env.div, "base64url"));
    if (aad) dekDecipher.setAAD(Buffer.from(`${aad}:dek`, "utf8"));
    dekDecipher.setAuthTag(Buffer.from(env.dtag, "base64url"));
    const dek = Buffer.concat([dekDecipher.update(Buffer.from(env.wdek, "base64url")), dekDecipher.final()]);

    try {
      const dataDecipher = crypto.createDecipheriv(ALG, dek, Buffer.from(env.iv, "base64url"));
      if (aad) dataDecipher.setAAD(Buffer.from(`${aad}:data`, "utf8"));
      dataDecipher.setAuthTag(Buffer.from(env.tag, "base64url"));
      const plain = Buffer.concat([dataDecipher.update(Buffer.from(env.ct, "base64url")), dataDecipher.final()]);
      return plain.toString("utf8");
    } finally {
      dek.fill(0);
    }
  }

  return {
    keyId,
    algorithm: ENVELOPE_VERSION,
    fingerprint,
    encrypt,
    decrypt,
  };
}
