import { nowIso, tx } from "./database.mjs";

export function seedSynapse({ db, memory }) {
  const existing = Number(db.prepare("SELECT COUNT(*) AS c FROM agents").get().c);
  if (existing > 0) return false;
  const ts = nowIso();

  tx(db, () => {
    // Default providers
    db.prepare(`INSERT INTO providers (id, name, kind, base_url, default_model, is_enabled, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?)`)
      .run("local-kernel", "Synapse Local Kernel (Offline)", "local-kernel", "", "synapse-react-v1", ts);
    db.prepare(`INSERT INTO providers (id, name, kind, base_url, default_model, is_enabled, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?)`)
      .run("ollama-local", "Ollama (Local Loopback)", "ollama", "http://127.0.0.1:11434/v1", "llama3.2", ts);
    db.prepare(`INSERT INTO providers (id, name, kind, base_url, default_model, is_enabled, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?)`)
      .run("openai-compat", "OpenAI-Compatible Gateway", "openai-compatible", "https://api.openai.com/v1", "gpt-4o-mini", ts);

    // 4 Specialist Agents
    const insAgent = db.prepare(`
      INSERT INTO agents (id, slug, name, role, color, system_prompt, tools_json, provider_id, model, max_steps, context_budget, guardrail_mode, memory_namespace, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'local-kernel', 'synapse-react-v1', 6, 8192, ?, 'global', ?)
    `);
    insAgent.run(
      "agt_nova",
      "nova",
      "Nova",
      "Arquiteta & Orquestradora",
      "#f59e0b",
      "Você é Nova, o núcleo arquiteto e orquestrador do Synapse. Quebre missões complexas em etapas verificáveis, consulte a memória híbrida, delegue tarefas especializadas para Cipher (segurança), Atlas (dados) e Mnemos (conhecimento) e sintetize respostas objetivas com evidências.",
      JSON.stringify(["*"]),
      "block",
      ts
    );
    insAgent.run(
      "agt_cipher",
      "cipher",
      "Cipher",
      "Segurança & Forense SOC",
      "#f43f5e",
      "Você é Cipher, especialista em segurança defensiva e forense. Inspecione logs, detecte força bruta, audite JWTs, escaneie vazamentos de segredos/PII por regex e entropia Shannon e proponha remediações concretas.",
      JSON.stringify(["security.scan_text", "security.inspect_jwt", "logs.analyze", "crypto.digest", "fs.sandbox", "memory.search", "aegis.dispatch_preview"]),
      "block",
      ts
    );
    insAgent.run(
      "agt_atlas",
      "atlas",
      "Atlas",
      "Analista de Dados & SQL",
      "#34d399",
      "Você é Atlas, especialista em SQL analítico e estatística. Execute consultas read-only nos datasets ds_orders e ds_incidents, calcule p95/desvio padrão/outliers e produza relatórios numéricos exatos.",
      JSON.stringify(["sql.query", "stats.analyze", "calc.evaluate", "fs.sandbox", "memory.search"]),
      "block",
      ts
    );
    insAgent.run(
      "agt_mnemos",
      "mnemos",
      "Mnemos",
      "Curador de Memória & Grafo",
      "#8b5cf6",
      "Você é Mnemos, curador do motor de memória cognitiva (BM25 + vetores + RRF) e do Knowledge Graph. Ingestione conhecimento, recupere fatos relevantes e mapeie relações multi-hop entre entidades.",
      JSON.stringify(["memory.search", "memory.store", "graph.query", "fs.sandbox"]),
      "redact",
      ts
    );

    // Sandbox analytical datasets
    const insOrder = db.prepare("INSERT INTO ds_orders VALUES (?, ?, ?, ?, ?, ?, ?)");
    const orders = [
      [1, "Atlas Cloud S.A.", "Sudeste", "enterprise", 14700, "active", "2026-10-12"],
      [2, "TechBahia Ltda", "Nordeste", "enterprise", 22050, "active", "2026-10-28"],
      [3, "NortePay Fintech", "Norte", "growth", 6400, "active", "2026-11-03"],
      [4, "Vértice Logística", "Sul", "enterprise", 18500, "active", "2026-11-11"],
      [5, "Sertão AgroTech", "Nordeste", "growth", 5200, "active", "2026-11-19"],
      [6, "Cobalto Saúde", "Sudeste", "enterprise", 31000, "active", "2026-11-24"],
      [7, "Delta Studio", "Sudeste", "starter", 1200, "churned", "2026-12-01"],
      [8, "Pampa Energy", "Sul", "growth", 8900, "active", "2026-12-05"],
      [9, "Cerrado AI Labs", "Centro-Oeste", "enterprise", 16200, "active", "2026-12-09"],
      [10, "Litoral Commerce", "Nordeste", "starter", 1450, "active", "2026-12-14"],
    ];
    for (const o of orders) insOrder.run(...o);

    const insInc = db.prepare("INSERT INTO ds_incidents VALUES (?, ?, ?, ?, ?, ?, ?)");
    const incidents = [
      ["INC-101", "auth-gateway", "P1", 18, "Spike de 401 por credential stuffing", 1, "2026-11-04"],
      ["INC-102", "billing-api", "P2", 42, "Timeout no pool SQLite sem busy_timeout", 1, "2026-11-17"],
      ["INC-103", "webhook-worker", "P2", 29, "Endpoint parceiro retornando 503 sem retry", 1, "2026-11-29"],
      ["INC-104", "edge-proxy", "P1", 14, "Certificado TLS expirado em staging", 1, "2026-12-06"],
      ["INC-105", "auth-gateway", "P1", 21, "Tentativa de força bruta a partir de 203.0.113.77", 0, "2026-12-17"],
    ];
    for (const i of incidents) insInc.run(...i);

    // Virtual sandbox workspace files
    const insFile = db.prepare("INSERT INTO workspace_files VALUES (?, ?, ?, ?)");
    insFile.run(
      "logs/edge-incident.log",
      [
        "2026-12-17T13:40:01Z ip=198.51.100.12 POST /api/v1/auth/login status=200 latency_ms=41",
        "2026-12-17T13:40:04Z ip=203.0.113.77 POST /api/v1/auth/login status=401 latency_ms=38 user=admin",
        "2026-12-17T13:40:05Z ip=203.0.113.77 POST /api/v1/auth/login status=401 latency_ms=36 user=root",
        "2026-12-17T13:40:06Z ip=203.0.113.77 POST /api/v1/auth/login status=401 latency_ms=39 user=owner@aegis.local",
        "2026-12-17T13:40:07Z ip=203.0.113.77 POST /api/v1/auth/login status=401 latency_ms=40 user=ops@aegis.local",
        "2026-12-17T13:40:08Z ip=203.0.113.77 POST /api/v1/auth/login status=429 latency_ms=4 rate_limited=true",
        "2026-12-17T13:40:11Z ip=198.51.100.19 GET /api/v1/dashboard status=200 latency_ms=14",
        "2026-12-17T13:40:15Z ip=192.0.2.55 POST /hooks/crm-new-customer status=401 latency_ms=9 err=bad_hmac",
        "2026-12-17T13:40:19Z ip=198.51.100.12 POST /api/v1/workflows/wf_1/runs status=503 latency_ms=812 upstream=siem",
        "2026-12-17T13:40:20Z ip=198.51.100.12 POST /api/v1/workflows/wf_1/runs status=202 latency_ms=22 retry=2",
        "2026-12-17T13:40:24Z ip=203.0.113.77 GET /api/v1/secrets status=403 latency_ms=5 forbidden",
        "2026-12-17T13:40:30Z ip=198.51.100.19 GET /healthz status=200 latency_ms=2",
      ].join("\n"),
      "text/plain",
      ts
    );
    insFile.run(
      "notes/architecture-brief.md",
      "# Ecossistema Fris Black Enterprise\n\n- **Aegis Core** (porta 8080): Control plane de workflows DAG, cofre KMS AES-256-GCM e auditoria SHA-256.\n- **Synapse** (porta 8090): Kernel multi-agente com memória híbrida BM25 + vetores RRF, Knowledge Graph, firewall de prompt injection e servidor MCP JSON-RPC 2.0.\n- **Integração:** Synapse detecta incidentes e gera envelopes idempotentes para disparar pipelines de remediação no Aegis Core.",
      "text/markdown",
      ts
    );
  });

  // Seed rich hybrid memories + automatic Knowledge Graph triples
  const seeds = [
    { tier: "semantic", title: "Arquitetura Aegis Core", importance: 0.92, tags: ["aegis", "arquitetura", "kms"], content: "Aegis Core uses SQLite WAL and AES-256-GCM envelope encryption. Aegis Core protects API Keys with SHA-256 hashing and records immutable SHA-256 audit chains verified in 6.9 ms per 1000 blocks." },
    { tier: "semantic", title: "Arquitetura Synapse Kernel", importance: 0.95, tags: ["synapse", "mcp", "rag"], content: "Synapse uses Node.js 22 with zero external dependencies. Synapse integrates with Aegis Core and supports MCP JSON-RPC 2.0 over HTTP and stdio." },
    { tier: "semantic", title: "Motor de Memória Híbrida", importance: 0.88, tags: ["memoria", "bm25", "vetores", "rrf"], content: "Synapse combines Okapi BM25 lexical ranking with 256-dim signed feature-hashing cosine vectors via Reciprocal Rank Fusion (RRF) plus Ebbinghaus recency decay." },
    { tier: "procedural", title: "Runbook de Força Bruta (INC-P1)", importance: 0.9, tags: ["runbook", "soc", "seguranca"], content: "Ao detectar 3 ou mais falhas 401/403 do mesmo IP em logs/edge-incident.log: confirmar rate limit 429, verificar cadeia SHA-256 de auditoria, bloquear o IP na borda e disparar o workflow wf_soc_resilience no Aegis Core." },
    { tier: "procedural", title: "Política de Deploy em Produção", importance: 0.8, tags: ["deploy", "sre"], content: "Todo deploy de produção precisa de taxa de erro canary abaixo de 1%, aprovação humana de um operador SRE no Aegis Core e verificação de ausência de innerHTML no console." },
    { tier: "episodic", title: "Benchmarks v1.0.0 do Aegis Core", importance: 0.72, tags: ["benchmark", "performance"], content: "Em 2 vCPU com Node 22.22.3: cold boot em 161.1 ms, RSS em 80.8 MB, KMS encrypt em 34.322 ops/s, decrypt em 70.831 ops/s e DAG de 9 nós com p50 de 8.6 ms." },
    { tier: "semantic", title: "Firewall de Guardrails", importance: 0.85, tags: ["guardrails", "prompt-injection", "pii"], content: "Synapse Guardrails protects agents against prompt injection, delimiter spoofing, Unicode bidi attacks, and secret leaks via Shannon entropy scanning." },
  ];
  for (const s of seeds) memory.store({ ...s, source: "seed", autoGraph: true });

  // Explicit curated relations for a sharp initial Knowledge Graph
  const rels = [
    ["Synapse", "uses", "SQLite WAL", "system", "storage"],
    ["Synapse", "uses", "BM25 + RRF", "system", "algorithm"],
    ["Synapse", "exposes", "MCP JSON-RPC 2.0", "system", "protocol"],
    ["Synapse", "includes", "Guardrails Firewall", "system", "security"],
    ["Synapse", "integrates_with", "Aegis Core", "system", "system"],
    ["Aegis Core", "uses", "SQLite WAL", "system", "storage"],
    ["Aegis Core", "uses", "AES-256-GCM", "system", "security"],
    ["Aegis Core", "maintains", "SHA-256 Audit Ledger", "system", "security"],
    ["Guardrails Firewall", "blocks", "Prompt Injection", "security", "threat"],
    ["Guardrails Firewall", "detects", "Secret Leaks", "security", "threat"],
    ["BM25 + RRF", "powers", "Knowledge Graph", "algorithm", "storage"],
    ["Nova", "orchestrates", "Cipher", "agent", "agent"],
    ["Nova", "orchestrates", "Atlas", "agent", "agent"],
    ["Nova", "orchestrates", "Mnemos", "agent", "agent"],
  ];
  for (const [source, relation, target, sourceKind, targetKind] of rels) {
    memory.addRelation({ source, relation, target, sourceKind, targetKind });
  }

  return true;
}
