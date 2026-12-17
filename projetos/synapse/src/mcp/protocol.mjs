/**
 * Model Context Protocol (MCP) JSON-RPC 2.0 handler.
 * Works identically over HTTP POST /mcp and stdio (bin/synapse-mcp.mjs).
 */
export function createMcpHandler({ tools, memory, db, version = "1.0.0" }) {
  async function handleRpc(msg) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || !msg.method) {
      return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." } };
    }
    const { id = null, method, params = {} } = msg;

    try {
      if (method === "initialize") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            serverInfo: { name: "synapse-runtime", version },
            capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false } },
          },
        };
      }

      if (method === "notifications/initialized" || method === "ping") {
        return id === null ? null : { jsonrpc: "2.0", id, result: {} };
      }

      if (method === "tools/list") {
        const list = tools.list(["*"]).map((t) => ({
          name: t.name.replace(/\./g, "_"),
          description: `[${t.category}] ${t.description}`,
          inputSchema: t.inputSchema,
        }));
        return { jsonrpc: "2.0", id, result: { tools: list } };
      }

      if (method === "tools/call") {
        const rawName = String(params.name || "");
        const resolvedName = tools.has(rawName) ? rawName : rawName.replace("_", ".");
        const res = await tools.invoke(resolvedName, params.arguments || {});
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(res.output, null, 2) }],
            isError: false,
            _meta: { durationMs: res.durationMs },
          },
        };
      }

      if (method === "resources/list") {
        const files = db.prepare("SELECT path, mime FROM workspace_files ORDER BY path ASC").all();
        return {
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              { uri: "synapse://memory/graph", name: "Knowledge Graph", mimeType: "application/json" },
              { uri: "synapse://memory/recent", name: "Recent Memories", mimeType: "application/json" },
              ...files.map((f) => ({ uri: `synapse://workspace/${f.path}`, name: f.path, mimeType: f.mime || "text/plain" })),
            ],
          },
        };
      }

      if (method === "resources/read") {
        const uri = String(params.uri || "");
        if (uri === "synapse://memory/graph") {
          return { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(memory.getGraph(), null, 2) }] } };
        }
        if (uri === "synapse://memory/recent") {
          return { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(memory.list({ limit: 25 }), null, 2) }] } };
        }
        if (uri.startsWith("synapse://workspace/")) {
          const p = uri.slice("synapse://workspace/".length);
          const f = db.prepare("SELECT * FROM workspace_files WHERE path = ?").get(p);
          if (!f) throw new Error(`Resource not found: ${uri}`);
          return { jsonrpc: "2.0", id, result: { contents: [{ uri, mimeType: f.mime || "text/plain", text: f.content }] } };
        }
        throw new Error(`Unknown resource URI: ${uri}`);
      }

      if (method === "prompts/list") {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            prompts: [
              { name: "security_audit", description: "Audit logs and scan text for secret leaks or brute-force patterns." },
              { name: "recall_and_synthesize", description: "Search hybrid memory + knowledge graph and summarize key facts." },
            ],
          },
        };
      }

      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
    } catch (err) {
      return { jsonrpc: "2.0", id, error: { code: -32000, message: err?.message || "MCP execution error" } };
    }
  }

  return { handleRpc };
}
