import test from "node:test";
import assert from "node:assert/strict";
import { createKms } from "../src/crypto/kms.mjs";
import { hashPassword, verifyPassword, signJwt, verifyJwt, signWebhook, verifyWebhookSignature } from "../src/crypto/auth.mjs";
import { redactValue } from "../src/crypto/redact.mjs";

const MASTER_A = "aegis-test-master-key-alpha-0123456789abcdef";
const MASTER_B = "aegis-test-master-key-bravo-fedcba9876543210";

test("KMS envelope encryption round-trip uses unique DEKs per encryption", () => {
  const kms = createKms(MASTER_A);
  const aad = "ten_1:production:API_KEY:v1";
  const env1 = kms.encrypt("super-secret-value-123", aad);
  const env2 = kms.encrypt("super-secret-value-123", aad);

  assert.equal(env1.v, "AEGIS-ENV-AES-256-GCM-V1");
  assert.notEqual(env1.wdek, env2.wdek, "wrapped DEK must differ per encryption");
  assert.notEqual(env1.ct, env2.ct, "ciphertext must differ per encryption");
  assert.notEqual(env1.iv, env2.iv, "IV must differ per encryption");

  assert.equal(kms.decrypt(env1, aad), "super-secret-value-123");
  assert.equal(kms.decrypt(env2, aad), "super-secret-value-123");
});

test("KMS rejects wrong master key, wrong AAD, and tampered ciphertext", () => {
  const kmsA = createKms(MASTER_A);
  const kmsB = createKms(MASTER_B);
  const aad = "ten_1:production:DB_PASS:v1";
  const env = kmsA.encrypt("hunter2!", aad);

  assert.throws(() => kmsB.decrypt(env, aad), "wrong master key must fail");
  assert.throws(() => kmsA.decrypt(env, "ten_2:production:DB_PASS:v1"), "wrong AAD must fail (cross-tenant replay defense)");

  const tampered = { ...env, ct: env.ct.slice(0, -2) + (env.ct.endsWith("AA") ? "BB" : "AA") };
  assert.throws(() => kmsA.decrypt(tampered, aad), "tampered ciphertext must fail GCM auth tag");
});

test("Password hashing (scrypt) and JWT HS256 signing/verification", () => {
  const hash = hashPassword("CorrectHorseBatteryStaple!");
  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(verifyPassword("CorrectHorseBatteryStaple!", hash), true);
  assert.equal(verifyPassword("wrong-password", hash), false);
  assert.equal(verifyPassword("", hash), false);

  const secret = "jwt-signing-secret-0123456789";
  const token = signJwt({ sub: "usr_1", tid: "ten_1", role: "owner" }, secret, 60);
  const payload = verifyJwt(token, secret);
  assert.equal(payload.sub, "usr_1");
  assert.equal(payload.role, "owner");

  // Reject wrong secret and alg:none forgery
  assert.equal(verifyJwt(token, "wrong-secret"), null);
  const fakeHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const [, body] = token.split(".");
  assert.equal(verifyJwt(`${fakeHeader}.${body}.`, secret), null);

  // Reject expired token
  const expired = signJwt({ sub: "usr_1" }, secret, -5);
  assert.equal(verifyJwt(expired, secret), null);
});

test("Webhook HMAC-SHA256 verification enforces signature and replay window", () => {
  const secret = "whsec_test_999";
  const body = JSON.stringify({ event: "customer.created" });
  const now = Math.floor(Date.now() / 1000);
  const sig = signWebhook(secret, now, body);

  assert.equal(verifyWebhookSignature(secret, String(now), sig, body).ok, true);
  assert.equal(verifyWebhookSignature(secret, String(now), sig, body + " ").ok, false);
  assert.equal(verifyWebhookSignature(secret, String(now), "sha256=deadbeef", body).ok, false);

  const oldTs = now - 600;
  const oldSig = signWebhook(secret, oldTs, body);
  assert.equal(verifyWebhookSignature(secret, String(oldTs), oldSig, body, 300).ok, false);
});

test("Redaction engine scrubs secrets recursively including URL-encoded forms", () => {
  const map = new Map([["PAY_KEY", "sk_live_abc+123/xyz"]]);
  const dirty = {
    header: "Bearer sk_live_abc+123/xyz",
    url: `https://example.com?k=${encodeURIComponent("sk_live_abc+123/xyz")}`,
    nested: [{ msg: "leaked sk_live_abc+123/xyz twice sk_live_abc+123/xyz" }],
  };
  const clean = redactValue(dirty, map);
  const serialized = JSON.stringify(clean);
  assert.ok(!serialized.includes("sk_live_abc+123/xyz"));
  assert.ok(!serialized.includes(encodeURIComponent("sk_live_abc+123/xyz")));
  assert.equal(clean.header, "Bearer [REDACTED:PAY_KEY]");
});
