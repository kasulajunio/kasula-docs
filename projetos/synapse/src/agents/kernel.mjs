import crypto from "node:crypto";
import { nowIso } from "../db/database.mjs";
import { estimateTokens } from "../crypto.mjs";
import { scanPromptInjection, scanSecretsAndPii } from "../guardrails/firewall.mjs";

const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/;

export function createAgentKernel({ db, memory, tools, secretBox, config, eventBus }) {
  function getAgent(idOrSlug) {
    const row = db.prepare("SELECT * FROM agents WHERE id = ? OR slug = ?").get(idOrSlug, idOrSlug);
    if (!row) return null;
    return {
      ...row,
      tools: JSON.parse(row.tools_json || '["*"]'),
    };
  }

  function listAgents() {
    return db.prepare("SELECT * FROM agents ORDER BY created_at ASC").all().map((r) => ({
      ...r,
      tools: JSON.parse(r.tools_json || '["*"]'),
    }));
  }

  function logGuardrail({ traceId, agentId, direction, action, severity, ruleId, excerpt }) {
    db.prepare(`
      INSERT INTO guardrail_events (id, trace_id, agent_id, direction, action, severity, rule_id, excerpt, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(`grd_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, traceId, agentId, direction, action, severity, ruleId, String(excerpt || "").slice(0, 120), nowIso());
  }

  /**
   * Builds a transparent ReAct execution plan for the built-in offline local-kernel.
   * Calls REAL sandboxed tools based on detected intent & structured signals in the prompt.
   */
  function planLocalActions(prompt, agent, recalledMemories) {
    const p = String(prompt || "").trim();
    const lower = p.toLowerCase();
    const actions = [];
    const allowed = agent.tools;
    const allow = (name) => allowed.includes("*") || allowed.includes(name);

    // 1. Explicit JWT inspection
    const jwtM = p.match(JWT_RE);
    if (jwtM && allow("security.inspect_jwt")) {
      actions.push({ tool: "security.inspect_jwt", args: { token: jwtM[0] }, reason: "Token JWT detectado no prompt; auditando header, algoritmo e expiração." });
    }

    // 2. Explicit "memorize / lembre / salve na memória"
    if (/(?:memoriz|salve?\s+na\s+mem[oó]ria|lembre(?:-se)?\s+(?:que|de)|guarde?\s+(?:isso|na\s+mem[oó]ria)|remember\s+that|store\s+memory)/i.test(p) && allow("memory.store")) {
      const cleaned = p.replace(/^(?:por favor,?\s*)?(?:memorize|salve na mem[oó]ria|lembre-se que|lembre que|lembre de|guarde na mem[oó]ria|remember that|store memory)\s*:?\s*/i, "").trim();
      actions.push({
        tool: "memory.store",
        args: { title: cleaned.slice(0, 60), content: cleaned || p, tier: "semantic", importance: 0.78, tags: ["user-note"] },
        reason: "Usuário solicitou persistir um fato novo na memória cognitiva.",
      });
    }

    // 3. Log forensics
    if (/(?:\blog\b|\blogs\b|for[cç]a bruta|brute.?force|incidente|401|edge-incident|forense|ataque)/i.test(p) && allow("logs.analyze")) {
      const hasInline = p.split("\n").length >= 3 && /(?:status=|POST |GET |latency_ms)/i.test(p);
      actions.push({
        tool: "logs.analyze",
        args: hasInline ? { text: p } : { filePath: "logs/edge-incident.log" },
        reason: hasInline ? "Analisando linhas de log enviadas no prompt." : "Inspecionando arquivo 'logs/edge-incident.log' no workspace sandbox.",
      });
    }

    // 4. Secret / PII scan
    if (/(?:scan|escanear|escaneie|vazam|segredo|secret|pii|cpf|entropia|leak|audite?\s+(?:este|esse)?\s*texto)/i.test(p) || /\b(?:AKIA|ghp_|sk_live_|agk_live_)[A-Za-z0-9_-]{8,}/.test(p)) {
      if (allow("security.scan_text")) {
        actions.push({ tool: "security.scan_text", args: { text: p, redactEmails: true }, reason: "Executando scanner de regex + entropia de Shannon para segredos e PII." });
      }
    }

    // 5. SQL / Revenue / Incidents analytics
    if (/(?:\bsql\b|ds_orders|ds_incidents|mrr|receita|faturamento|vendas|regi[aã]o|pedidos|clientes\s+ativos|mttr)/i.test(p) && allow("sql.query")) {
      const explicitSql = p.match(/(SELECT\s+[\s\S]+?)(?:;|$)/i);
      let sql = explicitSql ? explicitSql[1].trim() : "";
      if (!sql) {
        if (/(?:incidente|mttr|ds_incidents|servi[cç]o)/i.test(p)) {
          sql = "SELECT id, service, severity, mttr_min, resolved, root_cause FROM ds_incidents ORDER BY severity ASC, opened_date DESC";
        } else if (/(?:plano|plan)/i.test(p)) {
          sql = "SELECT plan, COUNT(*) AS clientes, SUM(mrr_brl) AS mrr_total_brl FROM ds_orders WHERE status = 'active' GROUP BY plan ORDER BY mrr_total_brl DESC";
        } else {
          sql = "SELECT region, COUNT(*) AS clientes, SUM(mrr_brl) AS mrr_total_brl, ROUND(AVG(mrr_brl), 2) AS ticket_medio FROM ds_orders WHERE status = 'active' GROUP BY region ORDER BY mrr_total_brl DESC";
        }
      }
      actions.push({ tool: "sql.query", args: { sql }, reason: "Executando consulta analítica read-only no dataset sandbox SQLite." });
    }

    // 6. Stats on a list of numbers
    const numListM = p.match(/\[(\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?){2,}\s*)\]/);
    if ((numListM || /(?:m[eé]dia|mediana|desvio|p95|estat[ií]stic|outlier)/i.test(p)) && allow("stats.analyze")) {
      const nums = numListM
        ? numListM[1].split(",").map((x) => Number(x.trim()))
        : (p.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      if (nums.length >= 3) {
        actions.push({ tool: "stats.analyze", args: { values: nums }, reason: `Calculando estatísticas descritivas sobre ${nums.length} valores.` });
      }
    }

    // 7. Math calculation
    if (!numListM && allow("calc.evaluate")) {
      const mathM = p.match(/(?:calcul[ae]r?|quanto\s+[eé]|eval(?:uate)?|=)\s*([0-9+\-*/%^().,\s]+(?:sqrt|abs|round|log|pow|sin|cos)?[0-9+\-*/%^().,\s]*)/i)
        || (/^[0-9+\-*/%^().,\sA-Za-z]+$/.test(p) && /[+\-*/%^]/.test(p) && /\d/.test(p) ? [p, p] : null);
      if (mathM) {
        const candidate = mathM[1].replace(/[.,\s]+$/, "").trim();
        if (candidate && /\d/.test(candidate) && /[+\-*/%^()]/.test(candidate)) {
          actions.push({ tool: "calc.evaluate", args: { expression: candidate }, reason: "Avaliando expressão matemática no parser seguro." });
        }
      }
    }

    // 8. Crypto hash / UUID
    if (/(?:sha-?256|sha-?512|hash\s+de|gere?\s+um\s+uuid)/i.test(p) && allow("crypto.digest")) {
      if (/uuid/i.test(p)) actions.push({ tool: "crypto.digest", args: { op: "uuid" }, reason: "Gerando UUID v4 criptográfico." });
      else {
        const op = /512/.test(p) ? "sha512" : "sha256";
        const quoted = p.match(/["']([^"']+)["']/)?.[1] || p.replace(/.*?(?:sha-?\d+|hash)\s*(?:de|:)?\s*/i, "").trim();
        actions.push({ tool: "crypto.digest", args: { op, text: quoted || p }, reason: `Calculando digest ${op.toUpperCase()}.` });
      }
    }

    // 9. Workspace files
    if (/(?:arquivos?\s+do\s+workspace|liste?\s+arquivos|architecture-brief|fs\.sandbox)/i.test(p) && allow("fs.sandbox")) {
      if (lower.includes("architecture-brief")) {
        actions.push({ tool: "fs.sandbox", args: { op: "read", path: "notes/architecture-brief.md" }, reason: "Lendo notes/architecture-brief.md do workspace sandbox." });
      } else {
        actions.push({ tool: "fs.sandbox", args: { op: "list" }, reason: "Listando arquivos no workspace virtual isolado." });
      }
    }

    // 10. Knowledge Graph query
    if (/(?:grafo|graph|rela[cç][oõ]es|conex[oõ]es|entidad)/i.test(p) && allow("graph.query")) {
      const entity = p.match(/\b(Synapse|Aegis Core|Aegis|SQLite|KMS|MCP|Guardrails|Nova|Cipher|Atlas|Mnemos|BM25)\b/i)?.[1] || "Synapse";
      actions.push({ tool: "graph.query", args: { entity, depth: 2 }, reason: `Explorando vizinhança multi-hop de '${entity}' no Knowledge Graph.` });
    }

    // 11. Aegis dispatch preview
    if (/(?:disparar?|acione?|dispatch|enviar?)\s+.*?(?:aegis|wf_soc|wf_zero|workflow)/i.test(p) && allow("aegis.dispatch_preview")) {
      const wfId = p.match(/\bwf_[a-z0-9_]+\b/i)?.[0] || "wf_soc_resilience";
      actions.push({ tool: "aegis.dispatch_preview", args: { workflowId: wfId, input: { source: "synapse", prompt: p.slice(0, 120) } }, reason: `Preparando envelope idempotente para o workflow ${wfId} no Aegis Core.` });
    }

    // 12. If nothing matched explicitly yet and we have few recalled memories, run a graph check or memory search
    if (actions.length === 0 && recalledMemories.length > 0 && allow("graph.query")) {
      const hint = recalledMemories[0].title.split(/\s+/)[0];
      if (hint) actions.push({ tool: "graph.query", args: { entity: hint, depth: 1 }, reason: `Expandindo contexto relacional para '${hint}'.` });
    }

    return actions.slice(0, agent.max_steps || 6);
  }

  function synthesizeLocalAnswer({ prompt, agent, results, recalled, delegations, guardrailRedacted }) {
    const sections = [];

    if (guardrailRedacted) {
      sections.push("⚠️ **Guardrail ativo:** dados sensíveis/padrões suspeitos na entrada foram redigidos antes do processamento.");
    }

    for (const r of results) {
      const o = r.output;
      if (r.error) {
        sections.push(`**${r.tool}** — erro: ${r.error}`);
        continue;
      }
      if (r.tool === "logs.analyze") {
        const statuses = Object.entries(o.statusHistogram).map(([k, v]) => `\`${k}\`: ${v}`).join(", ");
        const suspects = o.suspectBruteForceIps.length
          ? o.suspectBruteForceIps.map((s) => `**${s.ip}** (${s.authFailures} falhas 401/403 em ${s.totalRequests} reqs)`).join("; ")
          : "nenhum IP acima do limiar de força bruta";
        const lat = o.latencyMs ? `p50 \`${o.latencyMs.p50} ms\`, p95 \`${o.latencyMs.p95} ms\`, máx \`${o.latencyMs.max} ms\`` : "sem medições";
        sections.push(
          `### Análise Forense de Logs (${o.totalLines} linhas)\n` +
          `- **Status HTTP:** ${statuses || "—"}\n` +
          `- **Erros (4xx/5xx):** ${o.errorCount}\n` +
          `- **Latência:** ${lat}\n` +
          `- **Suspeitos de força bruta:** ${suspects}`
        );
      } else if (r.tool === "security.inspect_jwt") {
        sections.push(
          `### Auditoria JWT — Risco: \`${o.riskLevel.toUpperCase()}\`\n` +
          `- **Algoritmo:** \`${o.header.alg || "ausente"}\` · **Assinatura presente:** ${o.hasSignature ? "sim" : "não"}\n` +
          `- **Alertas:** ${o.warnings.length ? o.warnings.join(" | ") : "nenhum alerta crítico nos claims"}`
        );
      } else if (r.tool === "security.scan_text") {
        sections.push(
          `### Scanner de Segredos, PII & Injeção\n` +
          `- **Achados de segredos/PII/entropia:** ${o.secretCount}` +
          (o.findings.length ? "\n" + o.findings.map((f) => `  - \`[${f.severity.toUpperCase()}]\` **${f.label}**: \`${f.excerpt}\` (H=${f.entropy} bits/char)`).join("\n") : "") +
          `\n- **Texto redigido:** \`${o.redacted.slice(0, 200)}\``
        );
      } else if (r.tool === "sql.query") {
        if (o.rows.length === 0) {
          sections.push("### Consulta SQL\nA consulta retornou 0 linhas.");
        } else {
          const cols = Object.keys(o.rows[0]);
          const header = `| ${cols.join(" | ")} |\n| ${cols.map(() => "---").join(" | ")} |`;
          const body = o.rows.slice(0, 12).map((row) => `| ${cols.map((c) => row[c] ?? "—").join(" | ")} |`).join("\n");
          sections.push(`### Resultado SQL (${o.rowCount} linha(s))\n${header}\n${body}`);
        }
      } else if (r.tool === "stats.analyze") {
        sections.push(
          `### Estatísticas (${o.count} valores)\n` +
          `- **Média:** \`${o.mean}\` · **Mediana:** \`${o.median}\` · **Desvio padrão:** \`${o.stddev}\`\n` +
          `- **Mín / Máx:** \`${o.min}\` / \`${o.max}\` · **p90 / p95 / p99:** \`${o.p90}\` / \`${o.p95}\` / \`${o.p99}\`\n` +
          `- **Outliers (|z| ≥ 2.2):** ${o.outliers.length ? o.outliers.join(", ") : "nenhum"}`
        );
      } else if (r.tool === "calc.evaluate") {
        sections.push(`### Cálculo\n\`${o.expression}\` = **${o.result}**`);
      } else if (r.tool === "memory.store") {
        sections.push(`### Memória Salva\nRegistro \`${o.id}\` armazenado na camada **${o.tier}** (${o.tokenCount} tokens, ${o.triplesAdded} relação(ões) extraída(s) para o Knowledge Graph).`);
      } else if (r.tool === "graph.query" && o.found) {
        const byId = new Map(o.nodes.map((n) => [n.id, n.name]));
        const relLines = o.edges.slice(0, 8).map((e) => `- **${byId.get(e.source) || e.source}** \`—${e.relation}→\` **${byId.get(e.target) || e.target}**`).join("\n");
        sections.push(`### Knowledge Graph (${o.seeds.join(", ")})\n${relLines || "Entidade sem conexões cadastradas."}`);
      } else if (r.tool === "fs.sandbox") {
        if (o.files) {
          sections.push(`### Workspace Sandbox (${o.count} arquivo(s))\n` + o.files.map((f) => `- \`${f.path}\` (${f.bytes} B)`).join("\n"));
        } else {
          sections.push(`### Arquivo \`${o.path}\`\n${String(o.content || "").slice(0, 600)}`);
        }
      } else if (r.tool === "crypto.digest") {
        sections.push(`### Crypto (${o.op.toUpperCase()})\n\`${o.digest || o.uuid || `${o.bitsPerChar} bits/char`}\``);
      } else if (r.tool === "aegis.dispatch_preview") {
        sections.push(`### Envelope Aegis Core Pronto\n- **Endpoint:** \`POST ${o.endpoint}\`\n- **Idempotency-Key:** \`${o.headers["Idempotency-Key"]}\`\n\`\`\`bash\n${o.curl}\n\`\`\``);
      }
    }

    if (delegations.length > 0) {
      sections.push(
        `### Síntese Swarm (Multi-Agente)\n` +
        delegations.map((d) => `- **${d.agentName}** (${d.toolCount} tool(s), ${d.durationMs} ms): ${d.summary}`).join("\n")
      );
    }

    if (recalled.length > 0 && sections.length === 0) {
      sections.push(
        `### Memórias Recuperadas (BM25 + Vetor + RRF)\n` +
        recalled.slice(0, 3).map((m) => `- **${m.title}** (\`rrf=${m.scores.rrf}\`, \`cos=${m.scores.cosine}\`): ${m.content}`).join("\n")
      );
    }

    if (sections.length === 0) {
      sections.push(
        `Sou **${agent.name}** (${agent.role}), operando no **Synapse Local Kernel** (offline, zero API key).\n\n` +
        `Posso executar ações reais agora — tente:\n` +
        `- *"Analise o log de incidente e identifique força bruta"*\n` +
        `- *"Mostre o MRR e ticket médio por região via SQL"*\n` +
        `- *"Calcule (14700 + 22050 + 31000) * 1.15"*\n` +
        `- *"Calcule p95 e outliers de [12, 14, 15, 13, 18, 210, 16]"*\n` +
        `- *"Memorize que o SLA da API de pagamentos é 99.95%"*\n` +
        `- *"Mostre as conexões do Aegis Core no grafo"*\n\n` +
        `Ou conecte **Ollama** / **OpenAI-compatible** em *Workspace & Providers* para raciocínio LLM livre com as mesmas 12 tools.`
      );
    }

    return sections.join("\n\n");
  }

  async function callExternalProvider(provider, agent, systemPrompt, userPrompt, allowedTools) {
    const baseUrl = String(provider.base_url || "").replace(/\/+$/, "");
    if (!baseUrl) throw new Error(`Provider '${provider.name}' sem base_url configurada.`);
    const parsed = new URL(baseUrl);
    const isLoopback = ["127.0.0.1", "localhost", "::1"].includes(parsed.hostname.toLowerCase());
    if (isLoopback && !config.allowLocalLlm) {
      throw new Error("Conexão a LLM loopback bloqueada por SYNAPSE_ALLOW_LOCAL_LLM=false.");
    }
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error("Protocolo de provider inválido.");
    const headers = { "content-type": "application/json" };
    if (provider.api_key_enc) {
      headers.authorization = `Bearer ${secretBox.decrypt(provider.api_key_enc, `provider:${provider.id}`)}`;
    }
    const openAiTools = tools.list(allowedTools).map((t) => ({
      type: "function",
      function: { name: t.name.replace(/\./g, "_"), description: t.description, parameters: t.inputSchema },
    }));
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: agent.model || provider.default_model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        tools: openAiTools.length ? openAiTools : undefined,
        temperature: 0.2,
      }),
      signal: AbortSignal.timeout(25000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Provider HTTP ${res.status}: ${text.slice(0, 200)}`);
    return JSON.parse(text);
  }

  async function run({ agentId = "agt_nova", prompt, sessionId = null, swarmMode = false, isSubtask = false, persist = true }) {
    const agent = getAgent(agentId) || getAgent("agt_nova");
    if (!agent) throw new Error("Nenhum agente configurado.");
    const t0 = performance.now();
    const traceId = `trc_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const spans = [];
    let guardrailHits = 0;
    let toolCallCount = 0;
    let workingPrompt = String(prompt || "").trim();
    if (!workingPrompt) throw new Error("Prompt não pode ser vazio.");

    const skipPersist = isSubtask || !persist;
    const emit = (type, data) => {
      const span = { id: `sp_${spans.length + 1}`, ts: nowIso(), type, agent: agent.name, ...data };
      spans.push(span);
      if (!skipPersist) eventBus?.publish("trace.span", { traceId, span });
      return span;
    };

    if (!skipPersist) {
      db.prepare(`
        INSERT INTO traces (id, session_id, agent_id, agent_name, swarm_mode, prompt, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'running', ?)
      `).run(traceId, sessionId, agent.id, agent.name, swarmMode ? 1 : 0, workingPrompt.slice(0, 4000), nowIso());
      eventBus?.publish("trace.started", { traceId, agentId: agent.id, agentName: agent.name, swarmMode });
    }

    // 1. Input Guardrail Firewall
    const inj = scanPromptInjection(workingPrompt);
    const secScan = scanSecretsAndPii(workingPrompt);
    let guardrailRedacted = false;

    if (inj.flagged) {
      guardrailHits += inj.hits.length;
      for (const h of inj.hits) {
        logGuardrail({
          traceId,
          agentId: agent.id,
          direction: "input",
          action: agent.guardrail_mode === "block" ? "blocked" : agent.guardrail_mode === "redact" ? "redacted" : "warned",
          severity: h.severity,
          ruleId: h.ruleId,
          excerpt: h.match,
        });
      }
      emit("guardrail", {
        status: agent.guardrail_mode === "block" ? "blocked" : "warned",
        severity: inj.highestSeverity,
        detail: inj.hits.map((h) => `${h.label} (${h.ruleId})`).join("; "),
      });
      if (agent.guardrail_mode === "block") {
        const answer =
          `🛡️ **Missão bloqueada pelo Guardrails Firewall** (severidade: \`${inj.highestSeverity.toUpperCase()}\`).\n\n` +
          `Regras disparadas:\n` +
          inj.hits.map((h) => `- **${h.label}** (\`${h.ruleId}\`)`).join("\n") +
          `\n\nO incidente foi registrado na aba **Guardrails**.`;
        const durationMs = Math.round((performance.now() - t0) * 100) / 100;
        const budget = buildBudget(agent, [], workingPrompt, answer);
        finalizeTrace({ traceId, sessionId, agent, swarmMode, workingPrompt, answer, status: "blocked", spans, budget, toolCallCount, guardrailHits, durationMs, isSubtask: skipPersist });
        return { traceId, status: "blocked", agent: { id: agent.id, name: agent.name, color: agent.color }, answer, spans, budget, durationMs, guardrailHits };
      }
    }

    if (secScan.count > 0 && agent.guardrail_mode === "redact") {
      guardrailHits += secScan.count;
      guardrailRedacted = true;
      workingPrompt = secScan.redacted;
      logGuardrail({ traceId, agentId: agent.id, direction: "input", action: "redacted", severity: "medium", ruleId: "auto_redact", excerpt: `${secScan.count} secret/PII item(s)` });
      emit("guardrail", { status: "redacted", detail: `${secScan.count} dado(s) sensível(is) redigido(s).` });
    }

    // 2. Hybrid Memory Recall (BM25 + Vector + RRF)
    const memT0 = performance.now();
    const recalled = memory.search({ query: workingPrompt, namespace: agent.memory_namespace || "global", limit: 4 });
    emit("memory_recall", {
      durationMs: Math.round((performance.now() - memT0) * 100) / 100,
      count: recalled.length,
      detail: recalled.length ? recalled.map((m) => `${m.title} (rrf=${m.scores.rrf})`).join(" · ") : "Nenhuma memória próxima encontrada.",
    });

    // 3. Check if external LLM provider is configured & active
    const provider = db.prepare("SELECT * FROM providers WHERE id = ?").get(agent.provider_id);
    let answer = "";
    const toolResults = [];
    const delegations = [];

    if (provider && provider.kind !== "local-kernel" && provider.is_enabled) {
      try {
        emit("thought", { detail: `Consultando provider externo '${provider.name}' (${agent.model})...` });
        const memoryCtx = recalled.map((m) => `[${m.tier}] ${m.title}: ${m.content}`).join("\n");
        const sys = `${agent.system_prompt}\n\nMemórias recuperadas:\n${memoryCtx || "(nenhuma)"}`;
        const resp = await callExternalProvider(provider, agent, sys, workingPrompt, agent.tools);
        const msg = resp?.choices?.[0]?.message;
        if (msg?.tool_calls?.length) {
          for (const tc of msg.tool_calls.slice(0, agent.max_steps || 6)) {
            const name = tools.has(tc.function.name) ? tc.function.name : tc.function.name.replace("_", ".");
            const args = JSON.parse(tc.function.arguments || "{}");
            emit("tool_call", { tool: name, args });
            const r = await tools.invoke(name, args, { allowed: agent.tools });
            toolCallCount += 1;
            toolResults.push(r);
            emit("tool_result", { tool: name, durationMs: r.durationMs, preview: JSON.stringify(r.output).slice(0, 220) });
          }
        }
        answer = msg?.content || synthesizeLocalAnswer({ prompt: workingPrompt, agent, results: toolResults, recalled, delegations, guardrailRedacted });
      } catch (err) {
        emit("guardrail", { status: "warned", detail: `Provider externo falhou (${err.message}); aplicando fallback para Synapse Local Kernel.` });
      }
    }

    // 4. Local Kernel ReAct (+ optional Swarm delegation)
    if (!answer) {
      if (swarmMode && !isSubtask) {
        emit("thought", { detail: "Modo Swarm ativado: analisando quais agentes especialistas devem colaborar nesta missão." });
        const specialists = [];
        if (/(?:log|seguran|jwt|ataque|401|for[cç]a|vazam|secret|cpf|incidente|entropia)/i.test(workingPrompt)) specialists.push("agt_cipher");
        if (/(?:sql|mrr|receita|dados|vendas|mttr|estat|p95|calcul|regi[aã]o|\[[\d,\s]+\])/i.test(workingPrompt)) specialists.push("agt_atlas");
        if (specialists.length === 0 || /(?:mem[oó]ria|grafo|arquitetura|runbook|pol[ií]tica|lembre)/i.test(workingPrompt)) specialists.push("agt_mnemos");

        for (const specId of specialists) {
          const spec = getAgent(specId);
          if (!spec) continue;
          emit("delegation", { to: spec.name, role: spec.role, detail: `Delegando sub-tarefa para ${spec.name} (${spec.role}).` });
          const sub = await run({ agentId: spec.id, prompt: workingPrompt, swarmMode: false, isSubtask: true });
          const subTools = sub.spans.filter((s) => s.type === "tool_result");
          toolCallCount += subTools.length;
          delegations.push({
            agentName: spec.name,
            toolCount: subTools.length,
            durationMs: sub.durationMs,
            summary: sub.answer.replace(/\n+/g, " ").slice(0, 180) + (sub.answer.length > 180 ? "…" : ""),
          });
        }
      }

      const plan = planLocalActions(workingPrompt, agent, recalled);
      emit("thought", {
        detail: plan.length
          ? `Plano ReAct gerado com ${plan.length} chamada(s): ${plan.map((a) => a.tool).join(" → ")}`
          : `Nenhuma ferramenta obrigatória disparada; respondendo com contexto e ${recalled.length} memória(s).`,
      });

      for (const step of plan) {
        emit("tool_call", { tool: step.tool, reason: step.reason, args: step.args });
        try {
          const r = await tools.invoke(step.tool, step.args, { allowed: agent.tools });
          toolCallCount += 1;
          toolResults.push(r);
          emit("tool_result", { tool: step.tool, durationMs: r.durationMs, preview: JSON.stringify(r.output).slice(0, 240) });
        } catch (err) {
          toolResults.push({ tool: step.tool, error: err.message });
          emit("tool_result", { tool: step.tool, status: "error", preview: err.message });
        }
      }

      answer = synthesizeLocalAnswer({ prompt: workingPrompt, agent, results: toolResults, recalled, delegations, guardrailRedacted });
    }

    const durationMs = Math.round((performance.now() - t0) * 100) / 100;
    const budget = buildBudget(agent, recalled, workingPrompt, answer);
    emit("final", { durationMs, totalTokens: budget.used, toolCalls: toolCallCount });

    finalizeTrace({ traceId, sessionId, agent, swarmMode, workingPrompt, answer, status: "completed", spans, budget, toolCallCount, guardrailHits, durationMs, isSubtask: skipPersist });

    return {
      traceId,
      status: "completed",
      agent: { id: agent.id, name: agent.name, color: agent.color, role: agent.role },
      answer,
      spans,
      budget,
      recalled,
      durationMs,
      toolCalls: toolCallCount,
      guardrailHits,
    };
  }

  function buildBudget(agent, recalled, prompt, answer) {
    const limit = Number(agent.context_budget || 8192);
    const system = estimateTokens(agent.system_prompt);
    const memories = recalled.reduce((acc, m) => acc + estimateTokens(m.content), 0);
    const schemas = tools.list(agent.tools).length * 48;
    const input = estimateTokens(prompt);
    const output = estimateTokens(answer);
    const used = system + memories + schemas + input + output;
    return { limit, system, memories, schemas, input, output, used, utilizationPct: Math.min(100, Math.round((used / limit) * 1000) / 10) };
  }

  function finalizeTrace({ traceId, sessionId, agent, swarmMode, workingPrompt, answer, status, spans, budget, toolCallCount, guardrailHits, durationMs, isSubtask }) {
    if (isSubtask) return;
    db.prepare(`
      UPDATE traces
      SET answer = ?, status = ?, spans_json = ?, budget_json = ?, total_tokens = ?, tool_calls = ?, guardrail_hits = ?, duration_ms = ?
      WHERE id = ?
    `).run(answer, status, JSON.stringify(spans), JSON.stringify(budget), budget.used, toolCallCount, guardrailHits, Math.round(durationMs), traceId);

    if (sessionId) {
      const ts = nowIso();
      db.prepare("INSERT INTO messages (id, session_id, role, agent_id, content, trace_id, tokens, created_at) VALUES (?, ?, 'user', NULL, ?, ?, ?, ?)")
        .run(`msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, sessionId, workingPrompt, traceId, budget.input, ts);
      db.prepare("INSERT INTO messages (id, session_id, role, agent_id, content, trace_id, tokens, created_at) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?)")
        .run(`msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, sessionId, agent.id, answer, traceId, budget.output, ts);
      db.prepare("UPDATE sessions SET updated_at = ? WHERE id = ?").run(ts, sessionId);
    }

    eventBus?.publish("trace.completed", { traceId, status, durationMs, totalTokens: budget.used, toolCalls: toolCallCount, guardrailHits, swarmMode });
  }

  return { run, getAgent, listAgents };
}
