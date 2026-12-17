import crypto from "node:crypto";
import { hashPassword } from "../crypto/auth.mjs";
import { validateDag } from "../core/dag.mjs";
import { nowIso, transaction } from "./database.mjs";

export const DEMO_CREDENTIALS = {
  owner: { email: "owner@aegis.local", password: "Aegis!Owner2026", name: "Fabio7X (Owner)", role: "owner" },
  operator: { email: "ops@aegis.local", password: "Aegis!Ops2026", name: "Marina Silva (SRE)", role: "operator" },
  viewer: { email: "audit@aegis.local", password: "Aegis!View2026", name: "Lucas Costa (Auditor)", role: "viewer" },
};

export function seedDemoData({ db, kms, audit }) {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM tenants").get().c;
  if (Number(existing) > 0) return false;

  const ts = nowIso();
  const tProd = "ten_frisblack_01";
  const tLab = "ten_sandbox_02";

  transaction(db, () => {
    // 2 isolated tenants for real multi-tenant RBAC testing
    db.prepare("INSERT INTO tenants (id, slug, name, plan, created_at) VALUES (?, ?, ?, ?, ?)").run(
      tProd,
      "fris-black",
      "Fris Black Enterprise",
      "enterprise",
      ts
    );
    db.prepare("INSERT INTO tenants (id, slug, name, plan, created_at) VALUES (?, ?, ?, ?, ?)").run(
      tLab,
      "staging-lab",
      "Aegis Staging Lab",
      "enterprise",
      ts
    );

    const uOwner = "usr_owner_01";
    const uOps = "usr_ops_02";
    const uView = "usr_viewer_03";
    const insertUser = db.prepare("INSERT INTO users (id, email, name, password_hash, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)");
    insertUser.run(uOwner, DEMO_CREDENTIALS.owner.email, DEMO_CREDENTIALS.owner.name, hashPassword(DEMO_CREDENTIALS.owner.password), ts);
    insertUser.run(uOps, DEMO_CREDENTIALS.operator.email, DEMO_CREDENTIALS.operator.name, hashPassword(DEMO_CREDENTIALS.operator.password), ts);
    insertUser.run(uView, DEMO_CREDENTIALS.viewer.email, DEMO_CREDENTIALS.viewer.name, hashPassword(DEMO_CREDENTIALS.viewer.password), ts);

    const insertMember = db.prepare("INSERT INTO memberships (tenant_id, user_id, role, created_at) VALUES (?, ?, ?, ?)");
    insertMember.run(tProd, uOwner, "owner", ts);
    insertMember.run(tLab, uOwner, "owner", ts);
    insertMember.run(tProd, uOps, "operator", ts);
    insertMember.run(tProd, uView, "viewer", ts);

    // Seed encrypted secrets (AES-256-GCM envelope encryption)
    const secrets = [
      { ns: "production", name: "PAYMENTS_API_KEY", desc: "Chave de gateway de pagamentos (rotação 90d)", val: "sk_live_demo_9f8e7d6c5b4a3210fedcba" },
      { ns: "production", name: "WEBHOOK_SIGNING_KEY", desc: "Segredo HMAC-SHA256 para eventos outbound", val: "whsec_aegis_77c4b219e0f843a1bc9920" },
      { ns: "production", name: "SIEM_INGEST_TOKEN", desc: "Token Bearer para pipeline de alertas SOC", val: "siem_tok_4410a9e8c3d7b6f2a10048ff" },
      { ns: "staging", name: "OPENAI_GATEWAY_KEY", desc: "Chave proxy do gateway de agentes de IA", val: "ag_ai_stg_001928374655aabbccddeeff" },
    ];
    for (const s of secrets) {
      const sid = `sec_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
      const aad = `${tProd}:${s.ns}:${s.name}:v1`;
      const env = kms.encrypt(s.val, aad);
      db.prepare(`
        INSERT INTO secrets (id, tenant_id, namespace, name, description, current_version, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
      `).run(sid, tProd, s.ns, s.name, s.desc, DEMO_CREDENTIALS.owner.email, ts, ts);
      db.prepare(`
        INSERT INTO secret_versions (id, secret_id, version, envelope_json, key_id, created_by, created_at)
        VALUES (?, ?, 1, ?, ?, ?, ?)
      `).run(`scv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, sid, JSON.stringify(env), kms.keyId, DEMO_CREDENTIALS.owner.email, ts);
    }

    // 3 rich enterprise workflows
    const workflows = [
      {
        id: "wf_zero_trust_onboard",
        slug: "onboarding-zero-trust",
        name: "Onboarding Zero-Trust de Cliente",
        desc: "Valida payload, calcula hash de identidade em paralelo com score de risco, ramifica aprovação ou provisionamento e assina webhook HMAC.",
        tags: ["zero-trust", "crm", "hmac", "producao"],
        def: {
          defaultInput: {
            company: "TechBahia Soluções Ltda",
            email: "cto@techbahia.com.br",
            plan: "enterprise",
            country: "BR",
            seats: 45,
          },
          nodes: [
            {
              id: "normalize",
              name: "Validar & Normalizar",
              type: "transform",
              dependsOn: [],
              position: { x: 40, y: 170 },
              config: {
                expression: `return {
                  company: String(input.company || "Sem Nome").trim(),
                  email: String(input.email || "").trim().toLowerCase(),
                  domain: String(input.email || "").split("@")[1] || "unknown",
                  plan: input.plan || "starter",
                  seats: clamp(input.seats, 1, 5000),
                  mrrBrl: (input.plan === "enterprise" ? 490 : 120) * clamp(input.seats, 1, 5000)
                };`,
              },
            },
            {
              id: "identity_hash",
              name: "Gerar ID Criptográfico",
              type: "crypto",
              dependsOn: ["normalize"],
              position: { x: 310, y: 60 },
              config: { operation: "sha256", data: "{{steps.normalize.output.email}}|{{steps.normalize.output.company}}" },
            },
            {
              id: "risk_score",
              name: "Avaliar Risco (KYC)",
              type: "transform",
              dependsOn: ["normalize"],
              position: { x: 310, y: 190 },
              config: {
                expression: `const d = steps.normalize.output;
                const freeDomains = ["tempmail.com", "mailinator.com", "10minutemail.com"];
                const score = freeDomains.includes(d.domain) ? 88 : (d.seats > 200 ? 42 : 12);
                return { score, tier: score >= 70 ? "HIGH" : score >= 35 ? "MEDIUM" : "LOW", checkedAt: now() };`,
              },
            },
            {
              id: "sign_event",
              name: "Assinar HMAC Outbound",
              type: "crypto",
              dependsOn: ["normalize"],
              position: { x: 310, y: 320 },
              config: {
                operation: "hmac-sha256",
                key: "{{secret.WEBHOOK_SIGNING_KEY}}",
                data: "{{steps.normalize.output.email}}:{{steps.normalize.output.plan}}",
              },
            },
            {
              id: "risk_gate",
              name: "Risco Baixo?",
              type: "condition",
              dependsOn: ["identity_hash", "risk_score", "sign_event"],
              position: { x: 590, y: 170 },
              config: { expression: "steps.risk_score.output.score < 50" },
            },
            {
              id: "provision_api",
              name: "Provisionar Tenant (HTTP)",
              type: "http",
              dependsOn: ["risk_gate"],
              when: { node: "risk_gate", equals: true },
              position: { x: 860, y: 80 },
              retry: { maxAttempts: 3, backoffMs: 200, maxBackoffMs: 2000 },
              config: {
                method: "POST",
                url: "sandbox://echo",
                headers: {
                  "x-signature": "{{steps.sign_event.output.digest}}",
                  "authorization": "Bearer {{secret.PAYMENTS_API_KEY}}",
                },
                body: {
                  customerId: "{{steps.identity_hash.output.digest}}",
                  company: "{{steps.normalize.output.company}}",
                  plan: "{{steps.normalize.output.plan}}",
                  mrrBrl: "{{steps.normalize.output.mrrBrl}}",
                },
              },
            },
            {
              id: "persist_kv",
              name: "Salvar no KV State",
              type: "kv",
              dependsOn: ["provision_api"],
              position: { x: 1130, y: 80 },
              config: {
                operation: "set",
                key: "customer:{{steps.normalize.output.domain}}",
                value: {
                  company: "{{steps.normalize.output.company}}",
                  plan: "{{steps.normalize.output.plan}}",
                  risk: "{{steps.risk_score.output.tier}}",
                },
              },
            },
            {
              id: "escalate_soc",
              name: "Escalar para Compliance",
              type: "notify",
              dependsOn: ["risk_gate"],
              when: { node: "risk_gate", equals: false },
              position: { x: 860, y: 270 },
              config: {
                channel: "compliance",
                severity: "warning",
                message: "Onboarding bloqueado para revisão: {{steps.normalize.output.company}} (score {{steps.risk_score.output.score}})",
              },
            },
            {
              id: "notify_done",
              name: "Notificar Provisionamento",
              type: "notify",
              dependsOn: ["persist_kv"],
              position: { x: 1390, y: 80 },
              config: {
                channel: "onboarding",
                severity: "info",
                message: "Tenant provisionado: {{steps.normalize.output.company}} (MRR R$ {{steps.normalize.output.mrrBrl}})",
              },
            },
          ],
        },
      },
      {
        id: "wf_deploy_approval",
        slug: "deploy-producao-aprovado",
        name: "Pipeline de Deploy com Aprovação Humana",
        desc: "Audita artefato, simula canary check com resiliência, pausa no gate de aprovação SRE e envia webhook final após liberação.",
        tags: ["devops", "sre", "approval", "ci-cd"],
        def: {
          defaultInput: {
            service: "billing-gateway",
            release: "v2.14.0",
            commit: "a84c91f",
            author: "fabio7x",
            canaryErrorRate: 0.08,
          },
          nodes: [
            {
              id: "verify_artifact",
              name: "Checksum do Artefato",
              type: "crypto",
              dependsOn: [],
              position: { x: 50, y: 150 },
              config: { operation: "sha256", data: "{{input.service}}@{{input.release}}#{{input.commit}}" },
            },
            {
              id: "canary_check",
              name: "Verificar Saúde Canary",
              type: "transform",
              dependsOn: ["verify_artifact"],
              position: { x: 320, y: 150 },
              config: {
                expression: `const err = Number(input.canaryErrorRate || 0);
                return { healthy: err < 1.0, errorRatePct: err, slaOk: err < 0.5, checkedAt: now() };`,
              },
            },
            {
              id: "sre_approval",
              name: "Gate de Aprovação SRE",
              type: "approval",
              dependsOn: ["canary_check"],
              position: { x: 590, y: 150 },
              config: {
                title: "Aprovar deploy {{input.service}} {{input.release}}",
                instructions: "Taxa de erro no canary: {{steps.canary_check.output.errorRatePct}}%. Commit: {{input.commit}}. Confirme a promoção para 100% do tráfego.",
                requiredRole: "operator",
              },
            },
            {
              id: "promote_prod",
              name: "Promover Tráfego (HTTP)",
              type: "http",
              dependsOn: ["sre_approval"],
              position: { x: 860, y: 150 },
              retry: { maxAttempts: 3, backoffMs: 250, maxBackoffMs: 2000 },
              config: {
                method: "POST",
                url: "sandbox://inbox/deployments",
                body: {
                  service: "{{input.service}}",
                  release: "{{input.release}}",
                  digest: "{{steps.verify_artifact.output.digest}}",
                  approvedBy: "{{steps.sre_approval.output.by}}",
                },
              },
            },
            {
              id: "announce",
              name: "Publicar Release Note",
              type: "notify",
              dependsOn: ["promote_prod"],
              position: { x: 1130, y: 150 },
              config: {
                channel: "releases",
                severity: "info",
                message: "Deploy concluído: {{input.service}} {{input.release}} promovido para produção.",
              },
            },
          ],
        },
      },
      {
        id: "wf_soc_resilience",
        slug: "triagem-soc-resiliencia",
        name: "Triagem SOC & Teste de Chaos/Retry",
        desc: "Demonstra retries com backoff exponencial contra endpoint instável (sandbox://flaky), proteção por Circuit Breaker e envio para DLQ.",
        tags: ["soc", "chaos", "resiliencia", "circuit-breaker"],
        def: {
          defaultInput: {
            incidentId: "INC-2026-091",
            sourceIp: "198.51.100.42",
            severity: "critical",
            failTimes: 2,
          },
          nodes: [
            {
              id: "classify",
              name: "Classificar Severidade",
              type: "transform",
              dependsOn: [],
              position: { x: 60, y: 150 },
              config: {
                expression: `const sev = String(input.severity || "low").toLowerCase();
                const priority = sev === "critical" ? "P1" : sev === "high" ? "P2" : "P3";
                return { incidentId: input.incidentId, priority, escalate: priority === "P1", sourceIp: input.sourceIp };`,
              },
            },
            {
              id: "dispatch_siem",
              name: "Enviar ao SIEM (Retry ×3)",
              type: "http",
              dependsOn: ["classify"],
              position: { x: 350, y: 150 },
              retry: { maxAttempts: 4, backoffMs: 180, maxBackoffMs: 1500 },
              config: {
                method: "POST",
                url: "sandbox://flaky?key={{run.id}}&fail={{input.failTimes}}",
                headers: { authorization: "Bearer {{secret.SIEM_INGEST_TOKEN}}" },
                body: { incident: "{{steps.classify.output.incidentId}}", priority: "{{steps.classify.output.priority}}" },
              },
            },
            {
              id: "alert_team",
              name: "Alertar Plantão SOC",
              type: "notify",
              dependsOn: ["dispatch_siem"],
              position: { x: 650, y: 150 },
              config: {
                channel: "soc-p1",
                severity: "critical",
                message: "Incidente {{steps.classify.output.incidentId}} ({{steps.classify.output.priority}}) ingerido no SIEM após resiliência.",
              },
            },
          ],
        },
      },
    ];

    for (const w of workflows) {
      const check = validateDag(w.def);
      if (!check.ok) throw new Error(`Seed DAG inválido (${w.slug}): ${check.errors.join("; ")}`);
      db.prepare(`
        INSERT INTO workflows (id, tenant_id, slug, name, description, tags_json, is_enabled, current_version, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
      `).run(w.id, tProd, w.slug, w.name, w.desc, JSON.stringify(w.tags), DEMO_CREDENTIALS.owner.email, ts, ts);
      db.prepare(`
        INSERT INTO workflow_versions (id, workflow_id, version, definition_json, changelog, checksum, created_by, created_at)
        VALUES (?, ?, 1, ?, 'Versão inicial enterprise', ?, ?, ?)
      `).run(`wfv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, w.id, JSON.stringify(check.definition), check.checksum, DEMO_CREDENTIALS.owner.email, ts);
    }

    // 1 isolated workflow in second tenant (for multi-tenant switching showcase)
    const labDef = validateDag({
      defaultInput: { ping: "staging-ok" },
      nodes: [
        { id: "echo", name: "Health Transform", type: "transform", dependsOn: [], config: { expression: "({ ok: true, env: 'staging-lab', ping: input.ping, at: now() })" } },
      ],
    });
    db.prepare(`
      INSERT INTO workflows (id, tenant_id, slug, name, description, tags_json, is_enabled, current_version, created_by, created_at, updated_at)
      VALUES ('wf_lab_ping', ?, 'staging-health-ping', 'Staging Health Ping', 'Workflow isolado do tenant Aegis Staging Lab.', '["staging","health"]', 1, 1, ?, ?, ?)
    `).run(tLab, DEMO_CREDENTIALS.owner.email, ts, ts);
    db.prepare(`
      INSERT INTO workflow_versions (id, workflow_id, version, definition_json, changelog, checksum, created_by, created_at)
      VALUES ('wfv_lab_01', 'wf_lab_ping', 1, ?, 'v1', ?, ?, ?)
    `).run(JSON.stringify(labDef.definition), labDef.checksum, DEMO_CREDENTIALS.owner.email, ts);

    // 1 inbound signed webhook trigger
    const whId = "whk_onboard_01";
    const whSecret = "whsec_inbound_demo_aegis_2026_9981";
    const whEnv = kms.encrypt(whSecret, `${tProd}:webhook:${whId}`);
    db.prepare(`
      INSERT INTO webhooks (id, tenant_id, workflow_id, slug, name, signing_secret_envelope, is_enabled, created_by, created_at)
      VALUES (?, ?, 'wf_zero_trust_onboard', 'crm-new-customer', 'CRM · Novo Cliente', ?, 1, ?, ?)
    `).run(whId, tProd, JSON.stringify(whEnv), DEMO_CREDENTIALS.owner.email, ts);

    // 1 paused schedule (so it doesn't spam unexpectedly until user enables it)
    const nextRun = new Date(Date.now() + 3600_000).toISOString();
    db.prepare(`
      INSERT INTO schedules (id, tenant_id, workflow_id, name, interval_sec, input_json, is_enabled, next_run_at, created_by, created_at)
      VALUES ('sch_soc_pulse', ?, 'wf_soc_resilience', 'Simulação SOC (a cada 1h)', 3600, '{"incidentId":"INC-AUTO-PULSE","severity":"high","failTimes":1}', 0, ?, ?, ?)
    `).run(tProd, nextRun, DEMO_CREDENTIALS.owner.email, ts);

    // Seed a few historical completed runs so dashboard charts/metrics look real from second 1
    const nowMs = Date.now();
    const history = [
      { wf: "wf_zero_trust_onboard", status: "succeeded", dur: 184, agoMin: 140, trigger: "webhook", company: "Atlas Cloud S.A." },
      { wf: "wf_soc_resilience", status: "succeeded", dur: 642, agoMin: 112, trigger: "schedule", company: null },
      { wf: "wf_zero_trust_onboard", status: "succeeded", dur: 152, agoMin: 88, trigger: "api", company: "NortePay Fintech" },
      { wf: "wf_soc_resilience", status: "failed", dur: 910, agoMin: 61, trigger: "manual", company: null },
      { wf: "wf_zero_trust_onboard", status: "succeeded", dur: 169, agoMin: 34, trigger: "webhook", company: "Vértice Logística" },
    ];
    for (let i = 0; i < history.length; i++) {
      const h = history[i];
      const rid = `run_seed_hist_0${i + 1}`;
      const st = new Date(nowMs - h.agoMin * 60000).toISOString();
      const fn = new Date(nowMs - h.agoMin * 60000 + h.dur).toISOString();
      const inp = h.company ? { company: h.company, email: "ops@cliente.com.br", plan: "enterprise", seats: 25 } : { incidentId: `INC-2026-08${i}`, severity: "critical", failTimes: h.status === "failed" ? 5 : 1 };
      db.prepare(`
        INSERT INTO runs (id, tenant_id, workflow_id, workflow_version, status, trigger_type, triggered_by, input_json, output_json, error_json, started_at, finished_at, duration_ms, created_at)
        VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        rid,
        tProd,
        h.wf,
        h.status,
        h.trigger,
        DEMO_CREDENTIALS.operator.email,
        JSON.stringify(inp),
        h.status === "succeeded" ? JSON.stringify({ summary: "ok" }) : null,
        h.status === "failed" ? JSON.stringify({ nodeId: "dispatch_siem", error: { message: "HTTP 503 simulado após 4 tentativas" } }) : null,
        st,
        fn,
        h.dur,
        st
      );
      const wfDef = JSON.parse(db.prepare("SELECT definition_json FROM workflow_versions WHERE workflow_id = ? AND version = 1").get(h.wf).definition_json);
      let cursor = nowMs - h.agoMin * 60000;
      for (const n of wfDef.nodes) {
        const ndur = Math.max(12, Math.round(h.dur / wfDef.nodes.length));
        let nStatus = "succeeded";
        if (h.status === "failed" && n.id === "dispatch_siem") nStatus = "failed";
        else if (h.status === "failed" && n.id === "alert_team") nStatus = "skipped";
        else if (n.id === "escalate_soc") nStatus = "skipped";
        db.prepare(`
          INSERT INTO step_runs (id, run_id, tenant_id, node_id, node_name, node_type, status, attempt, max_attempts, logs_json, started_at, finished_at, duration_ms)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `stp_seed_${i}_${n.id}`,
          rid,
          tProd,
          n.id,
          n.name,
          n.type,
          nStatus,
          nStatus === "skipped" ? 0 : (nStatus === "failed" ? 4 : 1),
          n.retry?.maxAttempts ?? 1,
          JSON.stringify([{ ts: new Date(cursor).toISOString(), level: nStatus === "failed" ? "error" : "info", msg: `Seed histórico: ${nStatus}` }]),
          new Date(cursor).toISOString(),
          new Date(cursor + ndur).toISOString(),
          nStatus === "skipped" ? 0 : ndur
        );
        cursor += ndur;
      }
      if (h.status === "failed") {
        db.prepare(`
          INSERT INTO dlq_items (id, tenant_id, run_id, workflow_id, node_id, error_message, payload_json, status, created_at)
          VALUES ('dlq_seed_01', ?, ?, ?, 'dispatch_siem', 'HTTP 503 simulado após 4 tentativas (chaos seed)', ?, 'open', ?)
        `).run(tProd, rid, h.wf, JSON.stringify({ incidentId: `INC-2026-08${i}`, severity: "critical", failTimes: 1 }), fn);
      }
    }
  });

  audit.record({
    tenantId: tProd,
    actorId: "system:bootstrap",
    actorLabel: "aegis-bootstrap",
    action: "system.initialized",
    resourceType: "tenant",
    resourceId: tProd,
    payload: { demoMode: true, kmsAlgorithm: kms.algorithm, kmsFingerprint: kms.fingerprint, workflows: 3, secrets: 4 },
  });

  return true;
}
