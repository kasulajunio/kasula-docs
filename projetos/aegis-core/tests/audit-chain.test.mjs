import test from "node:test";
import assert from "node:assert/strict";
import { openDatabase } from "../src/db/database.mjs";
import { runMigrations } from "../src/db/migrations.mjs";
import { createAuditLedger } from "../src/core/audit.mjs";

test("Audit ledger builds a valid SHA-256 hash chain and detects payload tampering", () => {
  const db = openDatabase(":memory:");
  runMigrations(db);
  const audit = createAuditLedger(db);

  audit.record({ tenantId: "ten_1", actorId: "u1", actorLabel: "a@b.com", action: "secret.created", resourceType: "secret", resourceId: "s1", payload: { v: 1 } });
  audit.record({ tenantId: "ten_1", actorId: "u1", actorLabel: "a@b.com", action: "secret.revealed", resourceType: "secret", resourceId: "s1", payload: { reason: "incident-42" } });
  audit.record({ tenantId: "ten_1", actorId: "u2", actorLabel: "c@b.com", action: "run.started", resourceType: "run", resourceId: "r1", payload: {} });

  const ok = audit.verifyChain();
  assert.equal(ok.valid, true);
  assert.equal(ok.checked, 3);
  assert.equal(ok.headHash.length, 64);

  // Directly tamper with block #2 in SQLite (simulating rogue DB attacker)
  db.prepare("UPDATE audit_log SET payload_json = ? WHERE seq = 2").run(JSON.stringify({ reason: "authorized" }));

  const tampered = audit.verifyChain();
  assert.equal(tampered.valid, false);
  assert.equal(tampered.brokenAtSeq, 2);
  db.close();
});

test("Audit ledger detects sequence gap (deleted row)", () => {
  const db = openDatabase(":memory:");
  runMigrations(db);
  const audit = createAuditLedger(db);

  audit.record({ tenantId: "ten_1", actorId: "u1", actorLabel: "a@b.com", action: "a1", resourceType: "x", resourceId: "1" });
  audit.record({ tenantId: "ten_1", actorId: "u1", actorLabel: "a@b.com", action: "a2", resourceType: "x", resourceId: "2" });
  audit.record({ tenantId: "ten_1", actorId: "u1", actorLabel: "a@b.com", action: "a3", resourceType: "x", resourceId: "3" });

  db.prepare("DELETE FROM audit_log WHERE seq = 2").run();
  const broken = audit.verifyChain();
  assert.equal(broken.valid, false);
  assert.equal(broken.brokenAtSeq, 3);
  db.close();
});
