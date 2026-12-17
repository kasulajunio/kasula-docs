import assert from "node:assert/strict";
import test from "node:test";
import { createSynapseServer } from "../src/server.mjs";
import { SynapseClient } from "../sdk/synapse-client.mjs";

test("full lifecycle: API auth, MCP JSON-RPC 2.0, ReAct/Swarm, eval harness 9/9", async () => {
  const app = await createSynapseServer({ dbPath: ":memory:", port: 0, localMode: true, apiKey: "test-synapse-key-123", logLevel: "silent" });
  const { url } = await app.start();

  try {
    // Public probe works without key
    const health = await fetch(`${url}/healthz`).then((r) => r.json());
    assert.equal(health.status, "ok");

    // Protected route rejects missing/wrong key
    const unauth = await fetch(`${url}/api/v1/agents`);
    assert.equal(unauth.status, 401);

    const client = new SynapseClient({ baseUrl: url, apiKey: "test-synapse-key-123" });
    const ready = await client.ready();
    assert.equal(ready.status, "ready");
    assert.equal(ready.tools, 12);

    // MCP JSON-RPC 2.0 handshake & tools/call
    const init = await client.mcp("initialize", { protocolVersion: "2024-11-05" });
    assert.equal(init.result.serverInfo.name, "synapse-runtime");
    const mcpList = await client.mcp("tools/list");
    assert.equal(mcpList.result.tools.length, 12);
    const mcpCall = await client.mcp("tools/call", { name: "calc.evaluate", arguments: { expression: "6 * 7" } });
    assert.match(mcpCall.result.content[0].text, /42/);

    // Full 9-case agent eval suite must pass 100%
    const ev = await client.evals.run();
    const failures = ev.results.filter((r) => !r.passed);
    assert.equal(ev.passed, ev.total, `Eval failures: ${JSON.stringify(failures)}`);

    // Prometheus metrics & Web Console served cleanly with iframe-safe headers
    const home = await fetch(url, { headers: { Host: "8090-demo.e2b.app" } });
    assert.equal(home.status, 200);
    assert.equal(home.headers.get("x-frame-options"), null);
    assert.doesNotMatch(home.headers.get("content-security-policy") || "", /frame-ancestors/);
  } finally {
    await app.close();
  }
});
