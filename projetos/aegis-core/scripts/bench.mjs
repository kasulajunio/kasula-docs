#!/usr/bin/env node
/**
 * Reproducible micro- & end-to-end benchmark suite for Aegis Core.
 * Run with: npm run bench
 */
import os from "node:os";
import { createKms } from "../src/crypto/kms.mjs";
import { openDatabase } from "../src/db/database.mjs";
import { runMigrations } from "../src/db/migrations.mjs";
import { createAuditLedger } from "../src/core/audit.mjs";
import { createAegisServer } from "../src/server.mjs";

function pct(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function fmt(n, digits = 2) {
  return Number(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

console.log(`Aegis Core v1.0.0 Benchmark`);
console.log(`Environment: Node ${process.version} · ${os.platform()} ${os.arch()} · ${os.cpus().length} vCPU (${os.cpus()[0]?.model || "unknown"})\n`);

// 1. Cold boot + migrations + demo seed
const bootT0 = performance.now();
const app = await createAegisServer({
  dbPath: ":memory:",
  port: 0,
  demoMode: true,
  allowLoopbackSandbox: true,
  enableScheduler: false,
  logLevel: "silent",
});
await app.start();
const bootMs = performance.now() - bootT0;
const rssMb = process.memoryUsage().rss / 1024 / 1024;

// 2. KMS AES-256-GCM envelope encrypt/decrypt
const kms = createKms("bench-master-key-0123456789abcdef");
const aad = "ten_bench:production:SECRET:v1";
const KMS_ITERS = 2000;
const envelopes = new Array(KMS_ITERS);
const encT0 = performance.now();
for (let i = 0; i < KMS_ITERS; i++) {
  envelopes[i] = kms.encrypt(`sk_live_payload_value_${i}_abcdef0123456789`, aad);
}
const encMs = performance.now() - encT0;

const decT0 = performance.now();
for (let i = 0; i < KMS_ITERS; i++) {
  kms.decrypt(envelopes[i], aad);
}
const decMs = performance.now() - decT0;

// 3. Audit SHA-256 hash chain append & verify (1,000 blocks)
const auditDb = openDatabase(":memory:");
runMigrations(auditDb);
const ledger = createAuditLedger(auditDb);
const AUDIT_N = 1000;
const audAppendT0 = performance.now();
for (let i = 0; i < AUDIT_N; i++) {
  ledger.record({
    tenantId: "ten_bench",
    actorId: "usr_bench",
    actorLabel: "bench@aegis.local",
    action: "run.started",
    resourceType: "run",
    resourceId: `run_${i}`,
    payload: { i },
  });
}
const audAppendMs = performance.now() - audAppendT0;
const verifyRes = ledger.verifyChain();
auditDb.close();

// 4. End-to-end 9-node DAG execution (parallel fan-out + branch + HMAC + HTTP + KV + redaction)
const RUNS_N = 25;
const latencies = [];
for (let i = 0; i < RUNS_N; i++) {
  const t0 = performance.now();
  const run = app.engine.startRun({
    tenantId: "ten_frisblack_01",
    workflowId: "wf_zero_trust_onboard",
    input: { company: `BenchCorp ${i}`, email: `cto${i}@bench.io`, plan: "enterprise", seats: 10 + i },
    actor: { id: "usr_owner_01", label: "owner@aegis.local" },
  });
  await app.engine.waitForIdle();
  const detail = app.engine.getRunDetail("ten_frisblack_01", run.id);
  if (detail.status !== "succeeded") throw new Error(`Benchmark run failed: ${detail.status}`);
  latencies.push(performance.now() - t0);
}
latencies.sort((a, b) => a - b);

await app.close();

console.log("| Metric | Result |");
console.log("| --- | ---: |");
console.log(`| Cold boot + SQLite migration + scrypt KEK + seed | ${fmt(bootMs, 1)} ms |`);
console.log(`| Resident memory (RSS, idle after boot) | ${fmt(rssMb, 1)} MB |`);
console.log(`| KMS envelope encrypt (AES-256-GCM, ${KMS_ITERS} ops) | ${fmt((KMS_ITERS / encMs) * 1000, 0)} ops/s (${fmt(encMs / KMS_ITERS, 3)} ms/op) |`);
console.log(`| KMS envelope decrypt (AES-256-GCM, ${KMS_ITERS} ops) | ${fmt((KMS_ITERS / decMs) * 1000, 0)} ops/s (${fmt(decMs / KMS_ITERS, 3)} ms/op) |`);
console.log(`| Audit ledger append (${AUDIT_N} SHA-256 blocks) | ${fmt((AUDIT_N / audAppendMs) * 1000, 0)} blocks/s |`);
console.log(`| Audit chain full verify (${verifyRes.checked} blocks, valid=${verifyRes.valid}) | ${fmt(verifyRes.durationMs, 2)} ms |`);
console.log(`| 9-node DAG run end-to-end (p50 / p95, ${RUNS_N} runs) | ${fmt(pct(latencies, 50), 1)} ms / ${fmt(pct(latencies, 95), 1)} ms |`);
