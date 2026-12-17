import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { loadConfig } from "./config.mjs";
import { createSecretBox, safeEqual } from "./crypto.mjs";
import { migrate, nowIso, openDatabase } from "./db/database.mjs";
import { seedSynapse } from "./db/seed.mjs";
import { createMemoryEngine } from "./memory/engine.mjs";
import { INJECTION_RULES, scanPromptInjection, scanSecretsAndPii, SECRET_RULES } from "./guardrails/firewall.mjs";
import { createToolRegistry } from "./tools/registry.mjs";
import { createMcpHandler } from "./mcp/protocol.mjs";
import { createAgentKernel } from "./agents/kernel.mjs";
import { createEvalHarness } from "./evals/harness.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

function sendJson(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

async function readJson(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error("Payload excede o limite permitido."), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch { reject(Object.assign(new Error("JSON inválido."), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

export async function createSynapseServer(overrides = {}) {
  const config = loadConfig(overrides);
  const db = openDatabase(config.dbPath);
  migrate(db);
  const secretBox = createSecretBox(config.masterKey);
  const memory = createMemoryEngine(db);
  const tools = createToolRegistry({ db, memory });
  const mcp = createMcpHandler({ tools, memory, db, version: config.version });

  const sseClients = new Set();
  const eventBus = {
    publish(type, data) {
      const msg = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type, ts: nowIso(), data };
      for (const fn of [...sseClients]) {
        try { fn(msg); } catch { /* closed */ }
      }
    },
    subscribe(fn) {
      sseClients.add(fn);
      return () => sseClients.delete(fn);
    },
    count: () => sseClients.size,
  };

  const kernel = createAgentKernel({ db, memory, tools, secretBox, config, eventBus });
  const evals = createEvalHarness({ db, kernel });

  if (config.localMode || overrides.seed) {
    seedSynapse({ db, memory });
  }

  // Simple token-bucket rate limiter
  const buckets = new Map();
  const refillPerMs = config.rateLimitRpm / 60000;
  function checkRate(key) {
    const now = Date.now();
    let b = buckets.get(key);
    if (!b) { b = { tokens: config.rateLimitRpm, ts: now }; buckets.set(key, b); }
    else { b.tokens = Math.min(config.rateLimitRpm, b.tokens + (now - b.ts) * refillPerMs); b.ts = now; }
    if (b.tokens >= 1) { b.tokens -= 1; return { ok: true, rem: Math.floor(b.tokens) }; }
    return { ok: false, rem: 0, retryAfter: Math.max(1, Math.ceil((1 - b.tokens) / Math.max(refillPerMs * 1000, 0.001))) };
  }

  const requiresAuth = !config.localMode || Boolean(config.apiKey);
  function checkAuth(req) {
    if (!requiresAuth) return true;
    const hdr = req.headers.authorization || "";
    if (!hdr.startsWith("Bearer ")) return false;
    if (!config.apiKey) return false;
    return safeEqual(hdr.slice(7).trim(), config.apiKey);
  }

  const startedAt = Date.now();
  let reqCount = 0;

  function serveStatic(req, res, pathname) {
    let rel = pathname === "/" ? "/index.html" : pathname;
    try { rel = decodeURIComponent(rel); } catch { return sendJson(res, 400, { error: "Caminho inválido." }); }
    const full = path.resolve(config.publicDir, "." + rel);
    if (!full.startsWith(config.publicDir + path.sep) && full !== config.publicDir) {
      return sendJson(res, 403, { error: "Acesso negado." });
    }
    let target = full;
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      if (!pathname.startsWith("/api/") && !path.extname(pathname)) target = path.join(config.publicDir, "index.html");
      else return sendJson(res, 404, { error: "Arquivo não encontrado." });
    }
    const ext = path.extname(target).toLowerCase();
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", ext === ".html" ? "no-cache" : "public, max-age=300");
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(target).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    reqCount += 1;
    const requestId = `syn_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    // Omit frame-ancestors so reverse-proxy preview iframes can embed the console.
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'self'");

    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const p = url.pathname;
    const m = (req.method || "GET").toUpperCase();

    try {
      // Public probes
      if (m === "GET" && p === "/healthz") return sendJson(res, 200, { status: "ok", service: "synapse", version: config.version, ts: nowIso() });
      if (m === "GET" && p === "/readyz") {
        db.prepare("SELECT 1").get();
        return sendJson(res, 200, {
          status: "ready",
          version: config.version,
          db: "sqlite-wal",
          agents: Number(db.prepare("SELECT COUNT(*) AS c FROM agents").get().c),
          memories: Number(db.prepare("SELECT COUNT(*) AS c FROM memories").get().c),
          tools: tools.list(["*"]).length,
          sseClients: eventBus.count(),
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
          memoryMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
        });
      }
      if (m === "GET" && p === "/metrics") {
        const lines = [
          `synapse_http_requests_total ${reqCount}`,
          `synapse_traces_total ${Number(db.prepare("SELECT COUNT(*) AS c FROM traces").get().c)}`,
          `synapse_memories_total ${Number(db.prepare("SELECT COUNT(*) AS c FROM memories").get().c)}`,
          `synapse_kg_entities_total ${Number(db.prepare("SELECT COUNT(*) AS c FROM kg_entities").get().c)}`,
          `synapse_guardrail_events_total ${Number(db.prepare("SELECT COUNT(*) AS c FROM guardrail_events").get().c)}`,
          `synapse_sse_clients ${eventBus.count()}`,
          `synapse_memory_rss_bytes ${process.memoryUsage().rss}`,
          `synapse_uptime_seconds ${Math.floor((Date.now() - startedAt) / 1000)}`,
        ];
        res.statusCode = 200;
        res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
        return res.end(lines.join("\n") + "\n");
      }
      if (m === "GET" && p === "/api/v1/config") {
        return sendJson(res, 200, { version: config.version, localMode: config.localMode, requiresAuth, vaultFingerprint: secretBox.fingerprint });
      }

      // Protected API & MCP
      if (p.startsWith("/api/") || p === "/mcp") {
        if (!checkAuth(req)) {
          return sendJson(res, 401, { error: "Autenticação obrigatória (envie Authorization: Bearer <SYNAPSE_API_KEY>)." });
        }
        if (p !== "/api/v1/events") {
          const rlKey = req.socket?.remoteAddress || "local";
          const rl = checkRate(rlKey);
          res.setHeader("X-RateLimit-Limit", String(config.rateLimitRpm));
          res.setHeader("X-RateLimit-Remaining", String(rl.rem));
          if (!rl.ok) {
            res.setHeader("Retry-After", String(rl.retryAfter));
            return sendJson(res, 429, { error: "Limite de requisições excedido." });
          }
        }
      }

      // MCP JSON-RPC 2.0 endpoint
      if (m === "POST" && p === "/mcp") {
        const body = await readJson(req, config.maxBodyBytes);
        if (Array.isArray(body)) {
          const responses = (await Promise.all(body.map((item) => mcp.handleRpc(item)))).filter(Boolean);
          return sendJson(res, 200, responses);
        }
        const reply = await mcp.handleRpc(body);
        if (reply === null) { res.statusCode = 204; return res.end(); }
        return sendJson(res, 200, reply);
      }

      // SSE Telemetry Stream
      if (m === "GET" && p === "/api/v1/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ts: nowIso(), version: config.version })}\n\n`);
        const unsub = eventBus.subscribe((ev) => res.write(`id: ${ev.id}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`));
        const ping = setInterval(() => res.write(`: ping\n\n`), 20000);
        ping.unref?.();
        const done = () => { clearInterval(ping); unsub(); };
        req.on("close", done);
        req.on("error", done);
        return;
      }

      // Overview
      if (m === "GET" && p === "/api/v1/overview") {
        const traces = db.prepare("SELECT status, total_tokens, tool_calls, duration_ms FROM traces").all();
        const avgMs = traces.length ? Math.round(traces.reduce((a, t) => a + Number(t.duration_ms || 0), 0) / traces.length) : 0;
        const totalTokens = traces.reduce((a, t) => a + Number(t.total_tokens || 0), 0);
        const totalToolCalls = traces.reduce((a, t) => a + Number(t.tool_calls || 0), 0);
        return sendJson(res, 200, {
          agents: Number(db.prepare("SELECT COUNT(*) AS c FROM agents").get().c),
          memories: Number(db.prepare("SELECT COUNT(*) AS c FROM memories").get().c),
          entities: Number(db.prepare("SELECT COUNT(*) AS c FROM kg_entities").get().c),
          relations: Number(db.prepare("SELECT COUNT(*) AS c FROM kg_relations").get().c),
          tools: tools.list(["*"]).length,
          traces: traces.length,
          blocked: traces.filter((t) => t.status === "blocked").length,
          guardrailEvents: Number(db.prepare("SELECT COUNT(*) AS c FROM guardrail_events").get().c),
          avgLatencyMs: avgMs,
          totalTokens,
          totalToolCalls,
          memoryMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
          uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
          nodeVersion: process.version,
          sseClients: eventBus.count(),
        });
      }

      // Agents CRUD
      if (m === "GET" && p === "/api/v1/agents") return sendJson(res, 200, { items: kernel.listAgents() });
      if (m === "POST" && p === "/api/v1/agents") {
        const b = await readJson(req, config.maxBodyBytes);
        const name = String(b.name || "").trim().slice(0, 60);
        const slug = String(b.slug || name).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "");
        if (!name || !slug) return sendJson(res, 400, { error: "Nome e slug obrigatórios." });
        const id = `agt_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
        db.prepare(`
          INSERT INTO agents (id, slug, name, role, color, system_prompt, tools_json, provider_id, model, max_steps, context_budget, guardrail_mode, memory_namespace, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'global', ?)
        `).run(
          id, slug, name, String(b.role || "Especialista").slice(0, 80), String(b.color || "#8b5cf6").slice(0, 20),
          String(b.systemPrompt || "Você é um agente especialista do Synapse.").slice(0, 4000),
          JSON.stringify(Array.isArray(b.tools) && b.tools.length ? b.tools : ["memory.search", "calc.evaluate"]),
          String(b.providerId || "local-kernel"), String(b.model || "synapse-react-v1"),
          Math.min(12, Math.max(1, Number(b.maxSteps) || 6)),
          Math.min(128000, Math.max(1024, Number(b.contextBudget) || 8192)),
          ["block", "warn", "redact"].includes(b.guardrailMode) ? b.guardrailMode : "block",
          nowIso()
        );
        return sendJson(res, 201, kernel.getAgent(id));
      }
      const agtMatch = p.match(/^\/api\/v1\/agents\/([^/]+)$/);
      if (agtMatch && m === "PATCH") {
        const id = decodeURIComponent(agtMatch[1]);
        const cur = kernel.getAgent(id);
        if (!cur) return sendJson(res, 404, { error: "Agente não encontrado." });
        const b = await readJson(req, config.maxBodyBytes);
        db.prepare(`
          UPDATE agents SET guardrail_mode = ?, provider_id = ?, model = ?, tools_json = ?, system_prompt = ?, context_budget = ?, max_steps = ?
          WHERE id = ?
        `).run(
          ["block", "warn", "redact"].includes(b.guardrailMode) ? b.guardrailMode : cur.guardrail_mode,
          b.providerId ? String(b.providerId) : cur.provider_id,
          b.model ? String(b.model) : cur.model,
          Array.isArray(b.tools) ? JSON.stringify(b.tools) : cur.tools_json,
          b.systemPrompt !== undefined ? String(b.systemPrompt).slice(0, 4000) : cur.system_prompt,
          b.contextBudget ? Math.min(128000, Math.max(1024, Number(b.contextBudget))) : cur.context_budget,
          b.maxSteps ? Math.min(12, Math.max(1, Number(b.maxSteps))) : cur.max_steps,
          cur.id
        );
        return sendJson(res, 200, kernel.getAgent(cur.id));
      }
      if (agtMatch && m === "DELETE") {
        const id = decodeURIComponent(agtMatch[1]);
        const r = db.prepare("DELETE FROM agents WHERE id = ?").run(id);
        if (r.changes === 0) return sendJson(res, 404, { error: "Agente não encontrado." });
        return sendJson(res, 200, { deleted: true });
      }

      // Run Agent / Mission
      if (m === "POST" && p === "/api/v1/run") {
        const b = await readJson(req, config.maxBodyBytes);
        const result = await kernel.run({
          agentId: b.agentId || "agt_nova",
          prompt: b.prompt,
          sessionId: b.sessionId || null,
          swarmMode: Boolean(b.swarmMode),
        });
        return sendJson(res, 200, result);
      }

      // Memory & Knowledge Graph
      if (m === "GET" && p === "/api/v1/memory") {
        const q = url.searchParams.get("q") || "";
        const tier = url.searchParams.get("tier") || "";
        const limit = Number(url.searchParams.get("limit")) || 30;
        const items = q.trim() ? memory.search({ query: q, tier, limit }) : memory.list({ tier, limit });
        return sendJson(res, 200, { items, query: q });
      }
      if (m === "POST" && p === "/api/v1/memory") {
        const b = await readJson(req, config.maxBodyBytes);
        const tags = Array.isArray(b.tags) ? b.tags : String(b.tags || "").split(",").map((s) => s.trim()).filter(Boolean);
        return sendJson(res, 201, memory.store({ title: b.title, content: b.content, tier: b.tier, tags, importance: b.importance }));
      }
      if (m === "POST" && p === "/api/v1/memory/consolidate") {
        return sendJson(res, 200, memory.consolidate("global"));
      }
      const memMatch = p.match(/^\/api\/v1\/memory\/([^/]+)$/);
      if (memMatch && m === "DELETE") {
        const ok = memory.remove(decodeURIComponent(memMatch[1]));
        return sendJson(res, ok ? 200 : 404, ok ? { deleted: true } : { error: "Memória não encontrada." });
      }
      if (m === "GET" && p === "/api/v1/graph") return sendJson(res, 200, memory.getGraph());
      if (m === "POST" && p === "/api/v1/graph/relations") {
        const b = await readJson(req, config.maxBodyBytes);
        const rel = memory.addRelation({ source: b.source, relation: b.relation, target: b.target, sourceKind: b.sourceKind || "concept", targetKind: b.targetKind || "concept" });
        if (!rel) return sendJson(res, 400, { error: "Informe origem, relação e destino distintos." });
        return sendJson(res, 201, rel);
      }

      // Tools Playground
      if (m === "GET" && p === "/api/v1/tools") return sendJson(res, 200, { items: tools.list(["*"]) });
      if (m === "POST" && p === "/api/v1/tools/invoke") {
        const b = await readJson(req, config.maxBodyBytes);
        return sendJson(res, 200, await tools.invoke(String(b.name || ""), b.args || {}));
      }

      // Guardrails
      if (m === "GET" && p === "/api/v1/guardrails") {
        const events = db.prepare("SELECT * FROM guardrail_events ORDER BY created_at DESC LIMIT 80").all().map((e) => ({ ...e }));
        return sendJson(res, 200, {
          events,
          rules: {
            injection: INJECTION_RULES.map(({ re: _r, ...meta }) => meta),
            secrets: SECRET_RULES.map(({ re: _r, ...meta }) => meta),
          },
        });
      }
      if (m === "POST" && p === "/api/v1/guardrails/scan") {
        const b = await readJson(req, config.maxBodyBytes);
        return sendJson(res, 200, {
          injection: scanPromptInjection(b.text),
          secrets: scanSecretsAndPii(b.text, { includeEntropy: true, redactEmails: Boolean(b.redactEmails) }),
        });
      }

      // Traces & Evals
      if (m === "GET" && p === "/api/v1/traces") {
        const limit = Math.min(100, Number(url.searchParams.get("limit")) || 40);
        const items = db.prepare("SELECT * FROM traces ORDER BY created_at DESC LIMIT ?").all(limit).map((t) => ({
          ...t,
          swarmMode: Boolean(t.swarm_mode),
          spans: JSON.parse(t.spans_json || "[]"),
          budget: JSON.parse(t.budget_json || "{}"),
        }));
        return sendJson(res, 200, { items });
      }
      if (m === "GET" && p === "/api/v1/evals") return sendJson(res, 200, { runs: evals.listRuns(), cases: evals.cases });
      if (m === "POST" && p === "/api/v1/evals/run") return sendJson(res, 200, await evals.runSuite());

      // Workspace Sandbox Files
      if (m === "GET" && p === "/api/v1/workspace") {
        const items = db.prepare("SELECT path, mime, content, updated_at FROM workspace_files ORDER BY path ASC").all().map((f) => ({ ...f }));
        return sendJson(res, 200, { items });
      }
      if (m === "PUT" && p === "/api/v1/workspace") {
        const b = await readJson(req, config.maxBodyBytes);
        const out = await tools.invoke("fs.sandbox", { op: "write", path: b.path, content: b.content });
        return sendJson(res, 200, out.output);
      }

      // Providers
      if (m === "GET" && p === "/api/v1/providers") {
        const items = db.prepare("SELECT id, name, kind, base_url, default_model, api_key_enc IS NOT NULL AS has_key, is_enabled, updated_at FROM providers").all().map((r) => ({
          ...r,
          hasKey: Boolean(r.has_key),
          isEnabled: Boolean(r.is_enabled),
        }));
        return sendJson(res, 200, { items, vaultFingerprint: secretBox.fingerprint });
      }
      const provMatch = p.match(/^\/api\/v1\/providers\/([^/]+)$/);
      if (provMatch && m === "PATCH") {
        const id = decodeURIComponent(provMatch[1]);
        const cur = db.prepare("SELECT * FROM providers WHERE id = ?").get(id);
        if (!cur) return sendJson(res, 404, { error: "Provider não encontrado." });
        const b = await readJson(req, config.maxBodyBytes);
        const encKey = b.apiKey ? secretBox.encrypt(String(b.apiKey), `provider:${id}`) : cur.api_key_enc;
        db.prepare("UPDATE providers SET base_url = ?, default_model = ?, api_key_enc = ?, is_enabled = ?, updated_at = ? WHERE id = ?").run(
          b.baseUrl !== undefined ? String(b.baseUrl).trim() : cur.base_url,
          b.defaultModel !== undefined ? String(b.defaultModel).trim() : cur.default_model,
          encKey,
          b.isEnabled !== undefined ? (b.isEnabled ? 1 : 0) : cur.is_enabled,
          nowIso(),
          id
        );
        return sendJson(res, 200, { ok: true, id });
      }

      // Static Web Console
      if (m === "GET" || m === "HEAD") return serveStatic(req, res, p);
      return sendJson(res, 404, { error: `Rota não encontrada: ${m} ${p}` });
    } catch (err) {
      if (res.headersSent) { try { res.end(); } catch { /* ignore */ } return; }
      return sendJson(res, err.status || 400, { error: err.message || "Erro interno.", requestId });
    }
  });

  let boundPort = config.port;
  async function start() {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(config.port, config.host, () => {
        server.off("error", reject);
        const addr = server.address();
        boundPort = typeof addr === "object" && addr ? addr.port : config.port;
        resolve();
      });
    });
    if (config.logLevel !== "silent") {
      console.log(JSON.stringify({
        ts: nowIso(), level: "info", service: "synapse", msg: "server_started",
        host: config.host, port: boundPort, dbPath: config.dbPath, localMode: config.localMode,
        requiresAuth, tools: tools.list(["*"]).length, vaultFingerprint: secretBox.fingerprint,
      }));
    }
    return { host: config.host, port: boundPort, url: `http://127.0.0.1:${boundPort}` };
  }

  async function close() {
    server.closeIdleConnections?.();
    await new Promise((resolve) => server.close(() => resolve()));
    server.closeAllConnections?.();
    try { db.close(); } catch { /* ignore */ }
  }

  return { server, db, memory, tools, mcp, kernel, evals, config, start, close, get port() { return boundPort; } };
}
