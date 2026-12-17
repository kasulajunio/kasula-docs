#!/usr/bin/env node
/**
 * Synapse MCP JSON-RPC 2.0 stdio server.
 * Connect any MCP-compatible editor/client to Synapse's 12 tools, hybrid memory & knowledge graph.
 */
import readline from "node:readline";
import { loadConfig } from "../src/config.mjs";
import { migrate, openDatabase } from "../src/db/database.mjs";
import { seedSynapse } from "../src/db/seed.mjs";
import { createMemoryEngine } from "../src/memory/engine.mjs";
import { createToolRegistry } from "../src/tools/registry.mjs";
import { createMcpHandler } from "../src/mcp/protocol.mjs";

const config = loadConfig({ logLevel: "silent" });
const db = openDatabase(config.dbPath);
migrate(db);
const memory = createMemoryEngine(db);
if (config.localMode) seedSynapse({ db, memory });
const tools = createToolRegistry({ db, memory });
const mcp = createMcpHandler({ tools, memory, db, version: config.version });

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = await mcp.handleRpc(req);
    if (res !== null) process.stdout.write(JSON.stringify(res) + "\n");
  } catch (err) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: err.message } }) + "\n");
  }
});
rl.on("close", () => { try { db.close(); } catch { /* ignore */ } });
