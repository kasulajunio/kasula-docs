import test from "node:test";
import assert from "node:assert/strict";
import { validateDag } from "../src/core/dag.mjs";
import { evaluateSandboxed } from "../src/core/sandbox.mjs";
import { validateOutboundUrl } from "../src/core/ssrf.mjs";
import { createAegisServer } from "../src/server.mjs";

test("Kahn DAG validator accepts valid diamond DAG and rejects cycles/missing deps", () => {
  const ok = validateDag({
    nodes: [
      { id: "a", name: "A", type: "transform", dependsOn: [] },
      { id: "b", name: "B", type: "transform", dependsOn: ["a"] },
      { id: "c", name: "C", type: "transform", dependsOn: ["a"] },
      { id: "d", name: "D", type: "transform", dependsOn: ["b", "c"] },
    ],
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.order[0], "a");
  assert.equal(ok.order[3], "d");

  const cyclic = validateDag({
    nodes: [
      { id: "a", name: "A", type: "transform", dependsOn: ["c"] },
      { id: "b", name: "B", type: "transform", dependsOn: ["a"] },
      { id: "c", name: "C", type: "transform", dependsOn: ["b"] },
    ],
  });
  assert.equal(cyclic.ok, false);
  assert.ok(cyclic.errors[0].includes("Ciclo"));

  const missing = validateDag({
    nodes: [{ id: "a", name: "A", type: "transform", dependsOn: ["ghost"] }],
  });
  assert.equal(missing.ok, false);
});

test("Sandbox blocks escape identifiers and enforces timeout", () => {
  assert.equal(evaluateSandboxed("input.x * 2 + 1", { input: { x: 20 } }), 41);
  assert.throws(() => evaluateSandboxed("process.exit(1)", {}));
  assert.throws(() => evaluateSandboxed("this.constructor.constructor('return 1')()", {}));
  assert.throws(() => evaluateSandboxed("while (true) {}", {}, 60));
});

test("SSRF guard blocks cloud metadata, private IPs, and non-http protocols", () => {
  assert.equal(validateOutboundUrl("http://169.254.169.254/latest/meta-data/").ok, false);
  assert.equal(validateOutboundUrl("http://metadata.google.internal/").ok, false);
  assert.equal(validateOutboundUrl("http://10.0.0.1/admin").ok, false);
  assert.equal(validateOutboundUrl("http://192.168.1.1/").ok, false);
  assert.equal(validateOutboundUrl("http://127.0.0.1:8080/api/v1/secrets").ok, false);
  assert.equal(validateOutboundUrl("file:///etc/passwd").ok, false);
  assert.equal(validateOutboundUrl("https://api.github.com/zen").ok, true);
  // Sandbox path allowed only when explicitly enabled on matching port
  assert.equal(
    validateOutboundUrl("http://127.0.0.1:9999/api/v1/sandbox/echo", { allowLoopbackSandbox: true, sandboxPort: 9999 }).ok,
    true
  );
  assert.equal(
    validateOutboundUrl("http://127.0.0.1:9999/api/v1/secrets", { allowLoopbackSandbox: true, sandboxPort: 9999 }).ok,
    false
  );
});

test("DAG engine runs parallel fan-out, branches, scrubs secrets, retries flaky HTTP, and supports HITL approval", async () => {
  const app = await createAegisServer({
    dbPath: ":memory:",
    port: 0,
    demoMode: true,
    allowLoopbackSandbox: true,
    enableScheduler: false,
    logLevel: "silent",
  });
  await app.start();

  try {
    // 1. Onboarding Zero-Trust (parallel + condition + HTTP echo + KV + secret redaction)
    const run1 = app.engine.startRun({
      tenantId: "ten_frisblack_01",
      workflowId: "wf_zero_trust_onboard",
      input: { company: "Acme BR", email: "ceo@acme.com.br", plan: "enterprise", seats: 10 },
      actor: { id: "usr_owner_01", label: "owner@aegis.local" },
    });
    await app.engine.waitForIdle();
    const d1 = app.engine.getRunDetail("ten_frisblack_01", run1.id);
    assert.equal(d1.status, "succeeded");
    const escalated = d1.steps.find((s) => s.nodeId === "escalate_soc");
    const provisioned = d1.steps.find((s) => s.nodeId === "provision_api");
    assert.equal(escalated.status, "skipped");
    assert.equal(provisioned.status, "succeeded");
    // Ensure secret was scrubbed from persisted step input/output/logs
    const rawDetail = JSON.stringify(d1);
    assert.ok(!rawDetail.includes("sk_live_demo_9f8e7d6c5b4a3210fedcba"), "PAYMENTS_API_KEY must be redacted");
    assert.ok(rawDetail.includes("[REDACTED:PAYMENTS_API_KEY]"));

    // 2. High-risk branch goes to escalate_soc and skips provision_api
    const run2 = app.engine.startRun({
      tenantId: "ten_frisblack_01",
      workflowId: "wf_zero_trust_onboard",
      input: { company: "Suspect", email: "x@tempmail.com", plan: "starter", seats: 1 },
      actor: { id: "usr_owner_01", label: "owner@aegis.local" },
    });
    await app.engine.waitForIdle();
    const d2 = app.engine.getRunDetail("ten_frisblack_01", run2.id);
    assert.equal(d2.status, "succeeded");
    assert.equal(d2.steps.find((s) => s.nodeId === "escalate_soc").status, "succeeded");
    assert.equal(d2.steps.find((s) => s.nodeId === "provision_api").status, "skipped");
    assert.equal(d2.steps.find((s) => s.nodeId === "persist_kv").status, "skipped");

    // 3. Flaky HTTP succeeds on 3rd attempt (failTimes = 2)
    const run3 = app.engine.startRun({
      tenantId: "ten_frisblack_01",
      workflowId: "wf_soc_resilience",
      input: { incidentId: "INC-1", severity: "critical", failTimes: 2 },
      actor: { id: "usr_owner_01", label: "owner@aegis.local" },
    });
    await app.engine.waitForIdle();
    const d3 = app.engine.getRunDetail("ten_frisblack_01", run3.id);
    assert.equal(d3.status, "succeeded");
    assert.equal(d3.steps.find((s) => s.nodeId === "dispatch_siem").attempt, 3);

    // 4. Human-in-the-loop approval pauses then resumes to completion
    const run4 = app.engine.startRun({
      tenantId: "ten_frisblack_01",
      workflowId: "wf_deploy_approval",
      actor: { id: "usr_owner_01", label: "owner@aegis.local" },
    });
    await app.engine.waitForIdle();
    const paused = app.engine.getRunDetail("ten_frisblack_01", run4.id);
    assert.equal(paused.status, "waiting_approval");
    assert.equal(paused.approvals.length, 1);

    app.engine.decideApproval({
      tenantId: "ten_frisblack_01",
      approvalId: paused.approvals[0].id,
      decision: "approved",
      comment: "Canary verde",
      actor: { id: "usr_owner_01", label: "owner@aegis.local" },
    });
    await app.engine.waitForIdle();
    const resumed = app.engine.getRunDetail("ten_frisblack_01", run4.id);
    assert.equal(resumed.status, "succeeded");
    assert.equal(resumed.steps.find((s) => s.nodeId === "announce").status, "succeeded");

    // 5. Failed run enters DLQ & replay reuses succeeded upstream steps
    const run5 = app.engine.startRun({
      tenantId: "ten_frisblack_01",
      workflowId: "wf_soc_resilience",
      input: { incidentId: "INC-FAIL", severity: "critical", failTimes: 10 },
      actor: { id: "usr_owner_01", label: "owner@aegis.local" },
    });
    await app.engine.waitForIdle();
    const d5 = app.engine.getRunDetail("ten_frisblack_01", run5.id);
    assert.equal(d5.status, "failed");
    const dlqRow = app.db.prepare("SELECT * FROM dlq_items WHERE run_id = ?").get(run5.id);
    assert.ok(dlqRow, "failed run must create DLQ entry");

    const replayed = app.engine.replayRun("ten_frisblack_01", run5.id, { id: "usr_owner_01", label: "owner@aegis.local" });
    await app.engine.waitForIdle();
    assert.equal(replayed.parentRunId, run5.id);
    const classifyOrig = d5.steps.find((s) => s.nodeId === "classify");
    const classifyReplay = app.engine.getRunDetail("ten_frisblack_01", replayed.id).steps.find((s) => s.nodeId === "classify");
    assert.equal(classifyReplay.finishedAt, classifyOrig.finishedAt, "upstream succeeded step must be reused on replay");
  } finally {
    await app.close();
  }
});
