#!/usr/bin/env node
import crypto from "node:crypto";
import { SynapseClient } from "../sdk/synapse-client.mjs";

const [cmd, sub, ...rest] = process.argv.slice(2);
const client = new SynapseClient({ baseUrl: process.env.SYNAPSE_URL || "http://127.0.0.1:8090", apiKey: process.env.SYNAPSE_API_KEY || "" });

function help() {
  console.log(`Synapse CLI v1.0.0

Uso:
  synapse keygen                      Gera chave 256-bit hex (SYNAPSE_API_KEY / MASTER_KEY)
  synapse server                      Inicia o servidor HTTP + Console Web
  synapse mcp                         Inicia o servidor MCP JSON-RPC 2.0 via stdio
  synapse status                      Verifica /readyz da instância
  synapse ask "<prompt>" [--swarm]    Executa missão no kernel de agentes
  synapse memory search "<query>"     Busca híbrida BM25 + vetor + RRF
  synapse memory add "<texto>"        Armazena memória semântica
  synapse scan "<texto>"              Escaneia prompt injection, segredos e PII
  synapse eval                        Executa a suíte de 9 avaliações de agentes
`);
}

async function main() {
  if (!cmd || cmd === "-h" || cmd === "--help") return help();
  if (cmd === "keygen") return console.log(crypto.randomBytes(32).toString("hex"));
  if (cmd === "server") { await import("../src/index.mjs"); return; }
  if (cmd === "mcp") { await import("./synapse-mcp.mjs"); return; }
  if (cmd === "status") return console.log(JSON.stringify(await client.ready(), null, 2));
  if (cmd === "ask") {
    const swarmMode = [sub, ...rest].includes("--swarm");
    const prompt = [sub, ...rest].filter((a) => a && a !== "--swarm").join(" ");
    const res = await client.run(prompt, { swarmMode });
    console.log(`\n[${res.agent.name} · ${res.status} · ${res.durationMs} ms]\n`);
    console.log(res.answer);
    return;
  }
  if (cmd === "memory" && sub === "search") {
    const { items } = await client.memory.search(rest.join(" "));
    console.table(items.map((m) => ({ id: m.id, tier: m.tier, title: m.title.slice(0, 36), bm25: m.scores?.bm25, cos: m.scores?.cosine, rrf: m.scores?.rrf })));
    return;
  }
  if (cmd === "memory" && sub === "add") {
    console.log(JSON.stringify(await client.memory.store({ content: rest.join(" ") }), null, 2));
    return;
  }
  if (cmd === "scan") return console.log(JSON.stringify(await client.guardrails.scan([sub, ...rest].join(" ")), null, 2));
  if (cmd === "eval") {
    const r = await client.evals.run();
    console.log(`Score: ${r.passed}/${r.total} (${r.scorePct}%) em ${r.durationMs} ms`);
    console.table(r.results.map((x) => ({ id: x.id, passed: x.passed ? "PASS" : "FAIL", ms: x.durationMs, note: x.note })));
    return;
  }
  help();
  process.exitCode = 1;
}

main().catch((e) => { console.error("Erro:", e.message); process.exit(1); });
