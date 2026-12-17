import test from "node:test";
import assert from "node:assert/strict";
import { createAegisServer } from "../src/server.mjs";
import { DEMO_CREDENTIALS } from "../src/db/seed.mjs";
import { signWebhook } from "../src/crypto/auth.mjs";
import { AegisClient } from "../sdk/aegis-client.mjs";

test("Full HTTP API integration: Auth, RBAC, multi-tenant isolation, Vault, API keys, webhooks, idempotency, rate limit, SSE, OpenAPI, metrics", async () => {
  const app = await createAegisServer({
    dbPath: ":memory:",
    port: 0,
    demoMode: true,
    allowLoopbackSandbox: true,
    enableScheduler: false,
    rateLimitRpm: 120,
    logLevel: "silent",
  });
  const { url } = await app.start();

  try {
    // Probes & OpenAPI & Prometheus
    const health = await fetch(`${url}/healthz`).then((r) => r.json());
    assert.equal(health.status, "ok");
    const ready = await fetch(`${url}/readyz`).then((r) => r.json());
    assert.equal(ready.status, "ready");
    const metricsRes = await fetch(`${url}/metrics`);
    assert.equal(metricsRes.status, 200);
    assert.ok((await metricsRes.text()).includes("aegis_memory_rss_bytes"));
    const spec = await fetch(`${url}/api/v1/openapi.json`).then((r) => r.json());
    assert.equal(spec.openapi, "3.1.0");

    // Unauthenticated rejected
    const unauth = await fetch(`${url}/api/v1/workflows`);
    assert.equal(unauth.status, 401);

    // Login via SDK
    const owner = new AegisClient({ baseUrl: url });
    const session = await owner.login(DEMO_CREDENTIALS.owner.email, DEMO_CREDENTIALS.owner.password);
    assert.equal(session.user.role, "owner");

    const viewer = new AegisClient({ baseUrl: url });
    await viewer.login(DEMO_CREDENTIALS.viewer.email, DEMO_CREDENTIALS.viewer.password);

    // Wrong password -> 401
    await assert.rejects(() => new AegisClient({ baseUrl: url }).login(DEMO_CREDENTIALS.owner.email, "nope"), (e) => e.status === 401);

    // RBAC: viewer can read workflows & secret metadata, cannot execute/write/reveal
    const wfs = await viewer.workflows.list();
    assert.equal(wfs.items.length, 3);
    const secs = await viewer.secrets.list();
    assert.ok(secs.items.length >= 4);
    assert.equal(secs.items[0].value, undefined, "secret list must never leak plaintext");
    await assert.rejects(() => viewer.workflows.trigger("wf_zero_trust_onboard"), (e) => e.status === 403);
    await assert.rejects(() => viewer.secrets.reveal(secs.items[0].id, "curiosity"), (e) => e.status === 403);
    await assert.rejects(() => viewer.audit.list(), (e) => e.status === 403);

    // Owner Vault lifecycle: create -> rotate -> reveal (audited) -> delete
    const created = await owner.secrets.create({ namespace: "staging", name: "TEST_TOKEN", value: "v1-secret" });
    assert.equal(created.currentVersion, 1);
    const rotated = await owner.secrets.rotate(created.id, "v2-secret");
    assert.equal(rotated.currentVersion, 2);
    const revealed = await owner.secrets.reveal(created.id, "Integration test check");
    assert.equal(revealed.value, "v2-secret");
    await owner.secrets.delete(created.id);

    // Multi-tenant isolation: switch owner to staging-lab, cannot read fris-black workflow
    const switched = await owner.request("POST", "/api/v1/auth/switch-tenant", { body: { tenantId: "ten_sandbox_02" } });
    owner.setToken(switched.token);
    const labWfs = await owner.workflows.list();
    assert.equal(labWfs.items.length, 1);
    assert.equal(labWfs.items[0].id, "wf_lab_ping");
    await assert.rejects(() => owner.workflows.get("wf_zero_trust_onboard"), (e) => e.status === 404);
    // Viewer cannot switch into staging-lab (no membership)
    await assert.rejects(() => viewer.request("POST", "/api/v1/auth/switch-tenant", { body: { tenantId: "ten_sandbox_02" } }), (e) => e.status === 403);

    // Switch back to fris-black
    const back = await owner.request("POST", "/api/v1/auth/switch-tenant", { body: { tenantId: "ten_frisblack_01" } });
    owner.setToken(back.token);

    // Scoped API Key creation, usage, and revocation
    const keyRes = await owner.request("POST", "/api/v1/apikeys", {
      body: { name: "CI Runner", role: "operator", scopes: ["workflows:read", "runs:execute"] },
    });
    assert.ok(keyRes.token.startsWith("agk_live_"));
    const keyClient = new AegisClient({ baseUrl: url, token: keyRes.token });
    assert.ok((await keyClient.workflows.list()).items.length === 3);
    // Out-of-scope permission rejected even for operator role
    await assert.rejects(() => keyClient.audit.list(), (e) => e.status === 403);
    await owner.request("DELETE", `/api/v1/apikeys/${keyRes.id}`);
    await assert.rejects(() => keyClient.workflows.list(), (e) => e.status === 401);

    // Idempotency key returns identical run on duplicate trigger
    const rA = await owner.workflows.trigger("wf_zero_trust_onboard", { company: "Idem" }, { idempotencyKey: "idem-key-1" });
    const rB = await owner.workflows.trigger("wf_zero_trust_onboard", { company: "Idem" }, { idempotencyKey: "idem-key-1" });
    assert.equal(rA.id, rB.id);

    // Inbound HMAC webhook: valid succeeds, forged rejected
    const wh = await owner.request("POST", "/api/v1/webhooks", {
      body: { name: "Test Hook", slug: "test-hook-1", workflowId: "wf_zero_trust_onboard" },
    });
    const rawBody = JSON.stringify({ company: "Hook Co", email: "a@hook.io", seats: 3 });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = signWebhook(wh.signingSecret, ts, rawBody);

    const badWh = await fetch(`${url}/hooks/test-hook-1`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-aegis-timestamp": ts, "x-aegis-signature": "sha256=00" },
      body: rawBody,
    });
    assert.equal(badWh.status, 401);

    const goodWh = await fetch(`${url}/hooks/test-hook-1`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-aegis-timestamp": ts, "x-aegis-signature": sig },
      body: rawBody,
    });
    assert.equal(goodWh.status, 202);

    // SSE stream connects with Bearer header and emits 'connected'
    const sseCtrl = new AbortController();
    const sseRes = await fetch(`${url}/api/v1/events`, {
      headers: { authorization: `Bearer ${owner.token}` },
      signal: sseCtrl.signal,
    });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const firstChunk = new TextDecoder().decode((await reader.read()).value);
    assert.ok(firstChunk.includes("event: connected"));
    sseCtrl.abort();

    // Workflow cycle rejection -> 422
    await assert.rejects(
      () =>
        owner.workflows.create({
          name: "Bad",
          slug: "bad-cycle",
          definition: { nodes: [{ id: "a", name: "A", type: "delay", dependsOn: ["b"] }, { id: "b", name: "B", type: "delay", dependsOn: ["a"] }] },
        }),
      (e) => e.status === 422
    );

    // Audit chain remains intact after all operations
    await app.engine.waitForIdle();
    const chain = await owner.audit.verify();
    assert.equal(chain.valid, true);
    assert.ok(chain.checked >= 10);

    // External unauthenticated sandbox call is rejected (cannot spoof internal header)
    const spoof = await fetch(`${url}/api/v1/sandbox/echo`, {
      method: "POST",
      headers: { "x-aegis-internal-token": "wrong", "x-aegis-internal-tenant": "ten_frisblack_01", "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(spoof.status, 401);
  } finally {
    await app.close();
  }
});

test("Rate limiter returns 429 with Retry-After when bucket is exhausted", async () => {
  const app = await createAegisServer({
    dbPath: ":memory:",
    port: 0,
    demoMode: false,
    enableScheduler: false,
    rateLimitRpm: 5,
    logLevel: "silent",
  });
  const { url } = await app.start();
  try {
    let saw429 = false;
    for (let i = 0; i < 8; i++) {
      const r = await fetch(`${url}/api/v1/config/public`);
      if (r.status === 429) {
        saw429 = true;
        assert.ok(r.headers.get("retry-after"));
        break;
      }
    }
    assert.equal(saw429, true);
  } finally {
    await app.close();
  }
});
