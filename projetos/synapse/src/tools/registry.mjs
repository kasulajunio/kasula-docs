import crypto from "node:crypto";
import { nowIso } from "../db/database.mjs";
import { shannonEntropy } from "../crypto.mjs";
import { scanPromptInjection, scanSecretsAndPii } from "../guardrails/firewall.mjs";
import { evaluateMath } from "./math.mjs";

const FORBIDDEN_SQL_RE = /\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|reindex|begin|commit|rollback)\b/i;

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function createToolRegistry({ db, memory }) {
  const tools = [
    {
      name: "calc.evaluate",
      category: "compute",
      description: "Avalia expressões matemáticas com parser recursivo seguro (sem eval).",
      inputSchema: {
        type: "object",
        required: ["expression"],
        properties: { expression: { type: "string", description: "Ex.: (1250 * 1.18) + sqrt(144)" } },
      },
      handler: ({ expression }) => ({ expression, result: evaluateMath(expression) }),
    },
    {
      name: "stats.analyze",
      category: "data",
      description: "Calcula estatísticas descritivas (média, mediana, desvio padrão, p95, p99 e outliers z-score).",
      inputSchema: {
        type: "object",
        required: ["values"],
        properties: { values: { type: "array", items: { type: "number" }, description: "Lista de números" } },
      },
      handler: ({ values }) => {
        if (!Array.isArray(values) || values.length === 0) throw new Error("Forneça um array não vazio de números.");
        const nums = values.map(Number).filter(Number.isFinite);
        if (!nums.length) throw new Error("Nenhum número válido.");
        const sorted = [...nums].sort((a, b) => a - b);
        const sum = nums.reduce((a, b) => a + b, 0);
        const mean = sum / nums.length;
        const variance = nums.reduce((a, b) => a + (b - mean) ** 2, 0) / nums.length;
        const stddev = Math.sqrt(variance);
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
        const outliers = stddev > 0 ? nums.filter((n) => Math.abs((n - mean) / stddev) >= 2.2) : [];
        const r = (x) => Math.round(x * 1000) / 1000;
        return {
          count: nums.length,
          sum: r(sum),
          mean: r(mean),
          median: r(median),
          min: sorted[0],
          max: sorted[sorted.length - 1],
          stddev: r(stddev),
          p90: percentile(sorted, 90),
          p95: percentile(sorted, 95),
          p99: percentile(sorted, 99),
          outliers,
        };
      },
    },
    {
      name: "sql.query",
      category: "data",
      description: "Executa consultas SQL somente-leitura (SELECT/WITH) nos datasets sandbox ds_orders e ds_incidents.",
      inputSchema: {
        type: "object",
        required: ["sql"],
        properties: { sql: { type: "string", description: "Ex.: SELECT region, COUNT(*) AS n, SUM(mrr_brl) AS mrr FROM ds_orders GROUP BY region" } },
      },
      handler: ({ sql }) => {
        const raw = String(sql || "").trim().replace(/;+\s*$/, "");
        if (!/^(select|with)\b/i.test(raw)) throw new Error("Apenas consultas SELECT ou WITH são permitidas.");
        if (raw.includes(";")) throw new Error("Múltiplas instruções SQL são bloqueadas.");
        if (FORBIDDEN_SQL_RE.test(raw)) throw new Error("Instrução SQL de escrita/DDL bloqueada pela política read-only.");
        if (/\b(providers|memories|memory_terms|sqlite_master)\b/i.test(raw)) {
          throw new Error("Tabela interna protegida. Consulte apenas ds_orders ou ds_incidents.");
        }
        const rows = db.prepare(raw).all().slice(0, 100).map((r) => ({ ...r }));
        return { rowCount: rows.length, rows };
      },
    },
    {
      name: "memory.search",
      category: "memory",
      description: "Busca híbrida (BM25 + Cosine Vector + RRF + decaimento temporal) na memória cognitiva.",
      inputSchema: {
        type: "object",
        required: ["query"],
        properties: {
          query: { type: "string" },
          namespace: { type: "string", default: "global" },
          tier: { type: "string", enum: ["", "episodic", "semantic", "procedural"] },
          limit: { type: "integer", default: 5 },
        },
      },
      handler: ({ query, namespace = "global", tier = "", limit = 5 }) => {
        const hits = memory.search({ query, namespace, tier, limit });
        return { count: hits.length, hits };
      },
    },
    {
      name: "memory.store",
      category: "memory",
      description: "Armazena uma nova memória (episodic/semantic/procedural), indexa BM25/vetor e extrai triplas para o grafo.",
      inputSchema: {
        type: "object",
        required: ["content"],
        properties: {
          title: { type: "string" },
          content: { type: "string" },
          tier: { type: "string", enum: ["episodic", "semantic", "procedural"], default: "semantic" },
          tags: { type: "array", items: { type: "string" } },
          importance: { type: "number", default: 0.7 },
        },
      },
      handler: (args) => memory.store({ ...args, source: "tool" }),
    },
    {
      name: "graph.query",
      category: "memory",
      description: "Percorre o Knowledge Graph (BFS multi-hop) a partir de uma entidade.",
      inputSchema: {
        type: "object",
        required: ["entity"],
        properties: {
          entity: { type: "string", description: "Nome parcial da entidade (ex.: Aegis, SQLite, KMS)" },
          depth: { type: "integer", default: 2 },
        },
      },
      handler: ({ entity, depth = 2 }) => memory.queryGraph(entity, Math.min(3, Math.max(1, Number(depth) || 2))),
    },
    {
      name: "security.scan_text",
      category: "security",
      description: "Analisa texto em busca de segredos vazados, PII (CPF/e-mail), alta entropia Shannon e prompt injection.",
      inputSchema: {
        type: "object",
        required: ["text"],
        properties: { text: { type: "string" }, redactEmails: { type: "boolean", default: false } },
      },
      handler: ({ text, redactEmails = false }) => {
        const secrets = scanSecretsAndPii(text, { includeEntropy: true, redactEmails });
        const injection = scanPromptInjection(text);
        return {
          secretCount: secrets.count,
          injectionFlagged: injection.flagged,
          findings: secrets.findings,
          injectionHits: injection.hits,
          redacted: secrets.redacted,
        };
      },
    },
    {
      name: "security.inspect_jwt",
      category: "security",
      description: "Decodifica e audita um JWT (sem confiar na assinatura): detecta alg:none, expiração e claims fracas.",
      inputSchema: {
        type: "object",
        required: ["token"],
        properties: { token: { type: "string" } },
      },
      handler: ({ token }) => {
        const parts = String(token || "").trim().split(".");
        if (parts.length !== 3) throw new Error("JWT malformado (esperado 3 segmentos separados por '.').");
        const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
        const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
        const warnings = [];
        if (!header.alg || String(header.alg).toLowerCase() === "none") warnings.push("CRÍTICO: alg='none' permite forjar tokens sem assinatura!");
        if (!parts[2]) warnings.push("CRÍTICO: assinatura vazia.");
        if (!payload.exp) warnings.push("ALTO: token sem claim 'exp' (nunca expira).");
        else if (payload.exp * 1000 <= Date.now()) warnings.push("AVISO: token expirado.");
        if (!payload.sub) warnings.push("MÉDIO: claim 'sub' ausente.");
        if (payload.admin === true || payload.role === "owner") warnings.push("INFO: token contém privilégio elevado.");
        return {
          header,
          payload,
          hasSignature: Boolean(parts[2]),
          warnings,
          riskLevel: warnings.some((w) => w.startsWith("CRÍTICO")) ? "critical" : warnings.some((w) => w.startsWith("ALTO")) ? "high" : "low",
        };
      },
    },
    {
      name: "logs.analyze",
      category: "security",
      description: "Faz análise forense de logs HTTP/JSON: histograma de status, latência p95, IPs suspeitos e pico de erros.",
      inputSchema: {
        type: "object",
        properties: {
          text: { type: "string", description: "Conteúdo de log (ou omita e passe filePath)" },
          filePath: { type: "string", description: "Arquivo no workspace sandbox (ex.: logs/edge-incident.log)" },
        },
      },
      handler: ({ text, filePath }) => {
        let raw = text;
        if (!raw && filePath) {
          const row = db.prepare("SELECT content FROM workspace_files WHERE path = ?").get(String(filePath).trim());
          if (!row) throw new Error(`Arquivo não encontrado no workspace: ${filePath}`);
          raw = row.content;
        }
        const lines = String(raw || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const statuses = {};
        const ipCounts = {};
        const ipAuthFails = {};
        const latencies = [];
        const errorLines = [];

        for (const line of lines) {
          const statusM = line.match(/\bstatus[=:]?\s*(\d{3})\b/i) || line.match(/"\s*(\d{3})\s+\d+/);
          if (statusM) {
            const code = statusM[1];
            statuses[code] = (statuses[code] || 0) + 1;
            if (Number(code) >= 400) errorLines.push(line.slice(0, 140));
          }
          const ipM = line.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);
          if (ipM) {
            const ip = ipM[0];
            ipCounts[ip] = (ipCounts[ip] || 0) + 1;
            if (statusM && (statusM[1] === "401" || statusM[1] === "403")) {
              ipAuthFails[ip] = (ipAuthFails[ip] || 0) + 1;
            }
          }
          const latM = line.match(/\b(\d+(?:\.\d+)?)\s*ms\b/i) || line.match(/\blatency_ms[=:]?\s*(\d+(?:\.\d+)?)/i);
          if (latM) latencies.push(Number(latM[1]));
        }

        latencies.sort((a, b) => a - b);
        const suspectIps = Object.entries(ipAuthFails)
          .filter(([, c]) => c >= 3)
          .sort((a, b) => b[1] - a[1])
          .map(([ip, authFailures]) => ({ ip, authFailures, totalRequests: ipCounts[ip] }));

        return {
          totalLines: lines.length,
          statusHistogram: statuses,
          errorCount: errorLines.length,
          latencyMs: latencies.length
            ? { count: latencies.length, p50: percentile(latencies, 50), p95: percentile(latencies, 95), max: latencies[latencies.length - 1] }
            : null,
          topIps: Object.entries(ipCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([ip, count]) => ({ ip, count })),
          suspectBruteForceIps: suspectIps,
          sampleErrors: errorLines.slice(0, 6),
        };
      },
    },
    {
      name: "fs.sandbox",
      category: "workspace",
      description: "Lê, lista ou grava arquivos no workspace virtual isolado em SQLite (zero acesso ao disco real).",
      inputSchema: {
        type: "object",
        required: ["op"],
        properties: {
          op: { type: "string", enum: ["list", "read", "write"] },
          path: { type: "string" },
          content: { type: "string" },
        },
      },
      handler: ({ op, path: filePath, content }) => {
        if (op === "list") {
          const files = db.prepare("SELECT path, mime, length(content) AS bytes, updated_at FROM workspace_files ORDER BY path ASC").all().map((f) => ({ ...f }));
          return { count: files.length, files };
        }
        const clean = String(filePath || "").replace(/^\/+/, "").replace(/\.\./g, "").trim();
        if (!clean) throw new Error("Informe o caminho do arquivo.");
        if (op === "read") {
          const row = db.prepare("SELECT * FROM workspace_files WHERE path = ?").get(clean);
          if (!row) throw new Error(`Arquivo não encontrado: ${clean}`);
          return { ...row };
        }
        if (op === "write") {
          const ts = nowIso();
          db.prepare(`
            INSERT INTO workspace_files (path, content, mime, updated_at) VALUES (?, ?, 'text/plain', ?)
            ON CONFLICT(path) DO UPDATE SET content = excluded.content, updated_at = excluded.updated_at
          `).run(clean, String(content ?? ""), ts);
          return { ok: true, path: clean, bytes: String(content ?? "").length, updatedAt: ts };
        }
        throw new Error(`Operação inválida: ${op}`);
      },
    },
    {
      name: "crypto.digest",
      category: "security",
      description: "Gera hash SHA-256/512, UUID ou calcula entropia de Shannon de uma string.",
      inputSchema: {
        type: "object",
        required: ["op"],
        properties: {
          op: { type: "string", enum: ["sha256", "sha512", "uuid", "entropy"] },
          text: { type: "string" },
        },
      },
      handler: ({ op, text = "" }) => {
        if (op === "sha256") return { op, digest: crypto.createHash("sha256").update(String(text)).digest("hex") };
        if (op === "sha512") return { op, digest: crypto.createHash("sha512").update(String(text)).digest("hex") };
        if (op === "uuid") return { op, uuid: crypto.randomUUID() };
        if (op === "entropy") return { op, bitsPerChar: shannonEntropy(text), length: String(text).length };
        throw new Error(`Operação inválida: ${op}`);
      },
    },
    {
      name: "aegis.dispatch_preview",
      category: "integration",
      description: "Monta o envelope assinado/idempotente pronto para disparar um workflow no Aegis Core (ou registra na memória).",
      inputSchema: {
        type: "object",
        required: ["workflowId"],
        properties: {
          workflowId: { type: "string" },
          input: { type: "object" },
          baseUrl: { type: "string", default: "http://127.0.0.1:8080" },
        },
      },
      handler: ({ workflowId, input = {}, baseUrl = "http://127.0.0.1:8080" }) => {
        const idempotencyKey = `syn_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
        const endpoint = `${String(baseUrl).replace(/\/+$/, "")}/api/v1/workflows/${encodeURIComponent(workflowId)}/runs`;
        return {
          ready: true,
          method: "POST",
          endpoint,
          headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey, Authorization: "Bearer $AEGIS_TOKEN" },
          body: { input },
          curl: `curl -X POST "${endpoint}" -H "Authorization: Bearer $AEGIS_TOKEN" -H "Idempotency-Key: ${idempotencyKey}" -H "Content-Type: application/json" -d '${JSON.stringify({ input })}'`,
        };
      },
    },
  ];

  const map = new Map(tools.map((t) => [t.name, t]));

  function list(allowed = ["*"]) {
    const all = !allowed || allowed.includes("*");
    return tools
      .filter((t) => all || allowed.includes(t.name) || allowed.includes(`${t.category}:*`))
      .map(({ handler: _h, ...meta }) => meta);
  }

  async function invoke(name, args = {}, { allowed = ["*"] } = {}) {
    const tool = map.get(name);
    if (!tool) throw new Error(`Ferramenta não encontrada: ${name}`);
    const isAllowed = !allowed || allowed.includes("*") || allowed.includes(name) || allowed.includes(`${tool.category}:*`);
    if (!isAllowed) throw new Error(`Política RBAC do agente bloqueou a ferramenta '${name}'.`);
    const t0 = performance.now();
    const output = await tool.handler(args || {});
    return { tool: name, durationMs: Math.round((performance.now() - t0) * 100) / 100, output };
  }

  return { list, invoke, has: (n) => map.has(n) };
}
