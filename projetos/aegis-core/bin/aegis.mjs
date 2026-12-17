#!/usr/bin/env node
import crypto from "node:crypto";
import { AegisClient } from "../sdk/aegis-client.mjs";

const args = process.argv.slice(2);
const baseUrl = process.env.AEGIS_URL || "http://127.0.0.1:8080";
const token = process.env.AEGIS_TOKEN || "";

function help() {
  console.log(`Aegis Core CLI v1.0.0

Uso:
  aegis keygen                                   Gera chave mestra AES-256 (32 bytes hex)
  aegis server                                   Inicia o servidor Aegis Core
  aegis status                                   Verifica /readyz da instância
  aegis workflows list                           Lista workflows do tenant
  aegis workflows trigger <id> [jsonInput]       Dispara uma execução
  aegis runs list [limit]                        Lista execuções recentes
  aegis runs get <runId>                         Inspeciona detalhes da execução
  aegis runs replay <runId>                      Reexecuta a partir do passo que falhou
  aegis secrets list                             Lista metadados do Vault (sem valores)
  aegis secrets set <ns> <NAME> <value>          Cria segredo criptografado no Vault
  aegis audit verify                             Verifica integridade SHA-256 da cadeia
  aegis audit list [limit]                       Lista entradas recentes de auditoria

Variáveis de ambiente:
  AEGIS_URL    URL base da API (padrão: http://127.0.0.1:8080)
  AEGIS_TOKEN  JWT de sessão ou API key (agk_live_...)
`);
}

async function main() {
  const [cmd, sub, ...rest] = args;
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") return help();

  if (cmd === "keygen") {
    console.log(crypto.randomBytes(32).toString("hex"));
    return;
  }

  if (cmd === "server") {
    await import("../src/index.mjs");
    return;
  }

  const client = new AegisClient({ baseUrl, token });

  if (cmd === "status") {
    console.log(JSON.stringify(await client.ready(), null, 2));
    return;
  }
  if (cmd === "workflows" && sub === "list") {
    const { items } = await client.workflows.list();
    console.table(items.map((w) => ({ id: w.id, slug: w.slug, v: `v${w.currentVersion}`, nodes: w.nodeCount, runs: w.totalRuns, last: w.lastStatus || "-" })));
    return;
  }
  if (cmd === "workflows" && sub === "trigger") {
    const [id, rawJson] = rest;
    if (!id) throw new Error("Informe o ID do workflow.");
    const input = rawJson ? JSON.parse(rawJson) : {};
    const run = await client.workflows.trigger(id, input);
    console.log(JSON.stringify({ runId: run.id, status: run.status, workflow: run.workflowSlug }, null, 2));
    return;
  }
  if (cmd === "runs" && sub === "list") {
    const { items } = await client.runs.list({ limit: Number(rest[0]) || 20 });
    console.table(items.map((r) => ({ id: r.id, workflow: r.workflow_slug, status: r.status, ms: r.duration_ms ?? "-", trigger: r.trigger_type })));
    return;
  }
  if (cmd === "runs" && sub === "get") {
    if (!rest[0]) throw new Error("Informe o runId.");
    console.log(JSON.stringify(await client.runs.get(rest[0]), null, 2));
    return;
  }
  if (cmd === "runs" && sub === "replay") {
    if (!rest[0]) throw new Error("Informe o runId.");
    const run = await client.runs.replay(rest[0]);
    console.log(JSON.stringify({ replayedRunId: run.id, parentRunId: run.parentRunId, status: run.status }, null, 2));
    return;
  }
  if (cmd === "secrets" && sub === "list") {
    const { items } = await client.secrets.list();
    console.table(items.map((s) => ({ id: s.id, namespace: s.namespace, name: s.name, v: `v${s.current_version}`, expired: s.expired })));
    return;
  }
  if (cmd === "secrets" && sub === "set") {
    const [namespace, name, value] = rest;
    if (!namespace || !name || !value) throw new Error("Uso: aegis secrets set <namespace> <NAME> <value>");
    console.log(JSON.stringify(await client.secrets.create({ namespace, name, value }), null, 2));
    return;
  }
  if (cmd === "audit" && sub === "verify") {
    const res = await client.audit.verify();
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exitCode = 2;
    return;
  }
  if (cmd === "audit" && sub === "list") {
    const { items } = await client.audit.list({ limit: Number(rest[0]) || 25 });
    console.table(items.map((i) => ({ seq: i.seq, action: i.action, actor: i.actorLabel, resource: `${i.resourceType}:${i.resourceId}`, hash: i.entryHash.slice(0, 12) })));
    return;
  }

  help();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`Erro: ${err.message}`);
  if (err.details) console.error(JSON.stringify(err.details, null, 2));
  process.exit(1);
});
