import crypto from "node:crypto";
import { nowIso, transaction } from "../db/database.mjs";
import { generateApiKey, hashPassword, sha256Hex, signJwt, signWebhook, verifyJwt, verifyPassword, verifyWebhookSignature } from "../crypto/auth.mjs";
import { can, isValidRole, PERMISSIONS } from "../core/rbac.mjs";
import { validateDag } from "../core/dag.mjs";
import { DEMO_CREDENTIALS } from "../db/seed.mjs";
import { Errors } from "../errors.mjs";
import { csvEscape, parseCookies, readJsonBody, readRawBody, sendJson, sendText } from "./http-utils.mjs";
import { buildOpenApiSpec } from "./openapi.mjs";

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}$/;
const SECRET_NAME_RE = /^[A-Z][A-Z0-9_]{1,63}$/;
const NS_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function registerRoutes(router, deps) {
  const { db, config, kms, audit, metrics, eventBus, circuitBreakers, engine, internalSandboxToken, openapi = buildOpenApiSpec(config.version) } = deps;
  const flakyCounters = new Map();

  function authenticate(req) {
    let token = "";
    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req);
      if (cookies.aegis_session) token = cookies.aegis_session;
    }
    if (!token) throw Errors.unauthorized();

    // Scoped API Key
    if (token.startsWith("agk_")) {
      const keyHash = sha256Hex(token);
      const row = db.prepare("SELECT * FROM api_keys WHERE key_hash = ?").get(keyHash);
      if (!row || row.revoked_at) throw Errors.unauthorized("API key inválida ou revogada.");
      if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
        throw Errors.unauthorized("API key expirada.");
      }
      db.prepare("UPDATE api_keys SET last_used_at = ? WHERE id = ?").run(nowIso(), row.id);
      return {
        type: "api_key",
        id: row.id,
        label: `apikey:${row.name}`,
        name: row.name,
        tenantId: row.tenant_id,
        role: row.role,
        scopes: JSON.parse(row.scopes_json || '["*"]'),
      };
    }

    // Signed HS256 JWT
    const payload = verifyJwt(token, config.jwtSecret);
    if (!payload || !payload.sub || !payload.tid) throw Errors.unauthorized("Sessão inválida ou expirada.");
    const membership = db
      .prepare(`
        SELECT m.role, u.email, u.name, u.is_active
        FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.user_id = ? AND m.tenant_id = ?
      `)
      .get(payload.sub, payload.tid);
    if (!membership || !membership.is_active) throw Errors.unauthorized("Usuário inativo ou sem acesso ao tenant.");

    return {
      type: "user",
      id: payload.sub,
      email: membership.email,
      name: membership.name,
      label: membership.email,
      tenantId: payload.tid,
      role: membership.role,
      scopes: ["*"],
    };
  }

  function guard(permission, handler) {
    return async (ctx) => {
      const principal = authenticate(ctx.req);
      if (permission && !can(principal, permission)) {
        audit.record({
          tenantId: principal.tenantId,
          actorId: principal.id,
          actorLabel: principal.label,
          action: "auth.forbidden",
          resourceType: "permission",
          resourceId: permission,
          ip: ctx.ip,
          requestId: ctx.requestId,
          payload: { method: ctx.req.method, path: ctx.url.pathname, role: principal.role },
        });
        throw Errors.forbidden(`Acesso negado: requer permissão '${permission}'.`);
      }
      ctx.principal = principal;
      return handler(ctx);
    };
  }

  function checkIdempotency(tenantId, key, route) {
    if (!key) return null;
    const row = db
      .prepare("SELECT response_status, response_json FROM idempotency_keys WHERE tenant_id = ? AND key = ? AND route = ?")
      .get(tenantId, key.slice(0, 128), route);
    if (!row) return null;
    return { status: row.response_status, body: JSON.parse(row.response_json) };
  }

  function saveIdempotency(tenantId, key, route, status, body) {
    if (!key) return;
    db.prepare(`
      INSERT OR IGNORE INTO idempotency_keys (tenant_id, key, route, response_status, response_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(tenantId, key.slice(0, 128), route, status, JSON.stringify(body), nowIso());
  }

  function buildSessionResponse(user, tenantId, role) {
    const token = signJwt({ sub: user.id, tid: tenantId, role }, config.jwtSecret, config.sessionTtlSec);
    const tenants = db
      .prepare(`
        SELECT t.id, t.slug, t.name, t.plan, m.role
        FROM memberships m JOIN tenants t ON t.id = m.tenant_id
        WHERE m.user_id = ? ORDER BY t.name ASC
      `)
      .all(user.id)
      .map((t) => ({ ...t }));
    const activeTenant = tenants.find((t) => t.id === tenantId) || tenants[0];
    const granted = Object.keys(PERMISSIONS).filter((p) => can({ role, scopes: ["*"] }, p));
    return {
      token,
      expiresIn: config.sessionTtlSec,
      user: { id: user.id, email: user.email, name: user.name, role },
      tenant: activeTenant,
      tenants,
      permissions: granted,
    };
  }

  function setSessionCookie(res, token) {
    const parts = [`aegis_session=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${config.sessionTtlSec}`];
    res.setHeader("Set-Cookie", parts.join("; "));
  }

  // ==================== SYSTEM PROBES & DOCS ====================

  router.get("/healthz", ({ res }) => {
    sendJson(res, 200, { status: "ok", service: "aegis-core", version: config.version, ts: nowIso() });
  }, { public: true });

  router.get("/readyz", ({ res }) => {
    const probe = db.prepare("SELECT 1 AS ok").get();
    if (!probe || probe.ok !== 1) throw Errors.unavailable("Banco SQLite indisponível.");
    sendJson(res, 200, {
      status: "ready",
      db: "sqlite-wal",
      activeRuns: engine.activeCount(),
      sseClients: eventBus.count(),
      kmsFingerprint: kms.fingerprint,
      ts: nowIso(),
    });
  }, { public: true });

  router.get("/metrics", ({ res }) => {
    const dlqOpen = Number(db.prepare("SELECT COUNT(*) AS c FROM dlq_items WHERE status = 'open'").get().c);
    const pendingApr = Number(db.prepare("SELECT COUNT(*) AS c FROM approvals WHERE status = 'pending'").get().c);
    sendText(
      res,
      200,
      metrics.renderPrometheus({ aegis_dlq_open: dlqOpen, aegis_pending_approvals: pendingApr }),
      "text/plain; version=0.0.4; charset=utf-8"
    );
  }, { public: true });

  router.get("/api/v1/openapi.json", ({ res }) => {
    sendJson(res, 200, openapi);
  }, { public: true });

  router.get("/api/v1/config/public", ({ res }) => {
    sendJson(res, 200, {
      service: "Aegis Core",
      version: config.version,
      env: config.env,
      demoMode: config.demoMode,
      allowLoopbackSandbox: config.allowLoopbackSandbox,
      kmsAlgorithm: kms.algorithm,
      kmsFingerprint: kms.fingerprint,
    });
  }, { public: true });

  // ==================== AUTH ====================

  router.post("/api/v1/auth/login", async ({ req, res, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const email = String(data.email || "").trim().toLowerCase();
    const password = String(data.password || "");
    if (!email || !password) throw Errors.badRequest("Informe e-mail e senha.");

    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
      audit.record({
        tenantId: "system",
        actorId: "anonymous",
        actorLabel: email,
        action: "auth.login.failed",
        resourceType: "user",
        resourceId: email,
        ip,
        requestId,
        payload: { reason: "invalid_credentials" },
      });
      throw Errors.unauthorized("E-mail ou senha inválidos.");
    }

    const mem = db.prepare("SELECT tenant_id, role FROM memberships WHERE user_id = ? ORDER BY rowid ASC LIMIT 1").get(user.id);
    if (!mem) throw Errors.forbidden("Usuário não pertence a nenhum tenant.");
    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(nowIso(), user.id);

    const session = buildSessionResponse(user, mem.tenant_id, mem.role);
    audit.record({
      tenantId: mem.tenant_id,
      actorId: user.id,
      actorLabel: user.email,
      action: "auth.login.success",
      resourceType: "user",
      resourceId: user.id,
      ip,
      requestId,
      payload: { role: mem.role },
    });
    setSessionCookie(res, session.token);
    sendJson(res, 200, session);
  }, { public: true });

  router.post("/api/v1/auth/demo", async ({ req, res, ip, requestId }) => {
    if (!config.demoMode) throw Errors.notFound("Modo demo desabilitado nesta instância.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const roleKey = String(data.role || "owner").toLowerCase();
    const demo = DEMO_CREDENTIALS[roleKey];
    if (!demo) throw Errors.badRequest("Papel demo inválido. Use owner, operator ou viewer.");

    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(demo.email);
    if (!user) throw Errors.notFound("Conta demo não encontrada.");
    const mem = db.prepare("SELECT tenant_id, role FROM memberships WHERE user_id = ? ORDER BY rowid ASC LIMIT 1").get(user.id);
    db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(nowIso(), user.id);

    const session = buildSessionResponse(user, mem.tenant_id, mem.role);
    audit.record({
      tenantId: mem.tenant_id,
      actorId: user.id,
      actorLabel: user.email,
      action: "auth.login.demo",
      resourceType: "user",
      resourceId: user.id,
      ip,
      requestId,
      payload: { role: mem.role },
    });
    setSessionCookie(res, session.token);
    sendJson(res, 200, session);
  }, { public: true });

  router.post("/api/v1/auth/logout", ({ res }) => {
    res.setHeader("Set-Cookie", "aegis_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
    sendJson(res, 200, { ok: true });
  }, { public: true });

  router.get("/api/v1/auth/me", guard(null, ({ res, principal }) => {
    const tenant = db.prepare("SELECT id, slug, name, plan FROM tenants WHERE id = ?").get(principal.tenantId);
    const tenants =
      principal.type === "user"
        ? db
            .prepare("SELECT t.id, t.slug, t.name, t.plan, m.role FROM memberships m JOIN tenants t ON t.id = m.tenant_id WHERE m.user_id = ? ORDER BY t.name")
            .all(principal.id)
            .map((t) => ({ ...t }))
        : [{ ...tenant, role: principal.role }];
    const permissions = Object.keys(PERMISSIONS).filter((p) => can(principal, p));
    sendJson(res, 200, {
      user: { id: principal.id, email: principal.email || null, name: principal.name, role: principal.role, type: principal.type },
      tenant: { ...tenant, role: principal.role },
      tenants,
      permissions,
    });
  }));

  router.post("/api/v1/auth/switch-tenant", guard(null, async ({ req, res, principal, ip, requestId }) => {
    if (principal.type !== "user") throw Errors.forbidden("API keys são fixadas a um único tenant.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const targetId = String(data.tenantId || "").trim();
    const mem = db.prepare("SELECT role FROM memberships WHERE user_id = ? AND tenant_id = ?").get(principal.id, targetId);
    if (!mem) throw Errors.forbidden("Você não tem acesso a este tenant.");
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(principal.id);
    const session = buildSessionResponse(user, targetId, mem.role);
    audit.record({
      tenantId: targetId,
      actorId: user.id,
      actorLabel: user.email,
      action: "auth.tenant.switched",
      resourceType: "tenant",
      resourceId: targetId,
      ip,
      requestId,
      payload: { fromTenant: principal.tenantId, role: mem.role },
    });
    setSessionCookie(res, session.token);
    sendJson(res, 200, session);
  }));

  // ==================== OBSERVABILITY & SSE ====================

  router.get("/api/v1/dashboard", guard("dashboard:read", ({ res, principal }) => {
    const tid = principal.tenantId;
    const runs = db.prepare("SELECT status, duration_ms, created_at FROM runs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200").all(tid);
    const counts = { total: runs.length, queued: 0, running: 0, waiting_approval: 0, succeeded: 0, failed: 0, cancelled: 0 };
    const durations = [];
    for (const r of runs) {
      counts[r.status] = (counts[r.status] || 0) + 1;
      if (typeof r.duration_ms === "number" && r.duration_ms >= 0) durations.push(r.duration_ms);
    }
    durations.sort((a, b) => a - b);
    const terminal = counts.succeeded + counts.failed;
    const successRate = terminal > 0 ? Math.round((counts.succeeded / terminal) * 1000) / 10 : 100;

    // 12 chronological buckets from last 24 runs or 12 slots
    const recentRuns = db
      .prepare(`
        SELECT r.id, r.status, r.trigger_type, r.duration_ms, r.created_at, w.name AS workflow_name, w.slug AS workflow_slug
        FROM runs r JOIN workflows w ON w.id = r.workflow_id
        WHERE r.tenant_id = ? ORDER BY r.created_at DESC LIMIT 12
      `)
      .all(tid)
      .map((r) => ({ ...r }));

    const workflowCount = Number(db.prepare("SELECT COUNT(*) AS c FROM workflows WHERE tenant_id = ?").get(tid).c);
    const secretCount = Number(db.prepare("SELECT COUNT(*) AS c FROM secrets WHERE tenant_id = ?").get(tid).c);
    const dlqOpen = Number(db.prepare("SELECT COUNT(*) AS c FROM dlq_items WHERE tenant_id = ? AND status = 'open'").get(tid).c);
    const pendingApprovals = Number(db.prepare("SELECT COUNT(*) AS c FROM approvals WHERE tenant_id = ? AND status = 'pending'").get(tid).c);
    const webhookCount = Number(db.prepare("SELECT COUNT(*) AS c FROM webhooks WHERE tenant_id = ?").get(tid).c);
    const scheduleCount = Number(db.prepare("SELECT COUNT(*) AS c FROM schedules WHERE tenant_id = ? AND is_enabled = 1").get(tid).c);
    const auditTotal = Number(db.prepare("SELECT COUNT(*) AS c FROM audit_log").get().c);
    const headAudit = db.prepare("SELECT seq, entry_hash, created_at FROM audit_log ORDER BY seq DESC LIMIT 1").get();

    sendJson(res, 200, {
      kpis: {
        runsTotal: counts.total,
        runsSucceeded: counts.succeeded,
        runsFailed: counts.failed,
        runsRunning: counts.running + counts.queued,
        waitingApproval: pendingApprovals,
        successRate,
        p50Ms: percentile(durations, 50),
        p95Ms: percentile(durations, 95),
        workflowCount,
        secretCount,
        dlqOpen,
        webhookCount,
        activeSchedules: scheduleCount,
        auditTotal,
      },
      auditHead: headAudit ? { seq: Number(headAudit.seq), hash: headAudit.entry_hash, at: headAudit.created_at } : null,
      kms: { algorithm: kms.algorithm, fingerprint: kms.fingerprint, keyId: kms.keyId },
      runtime: {
        activeRuns: engine.activeCount(),
        sseClients: eventBus.count(),
        maxConcurrency: config.maxConcurrency,
        uptimeSec: Math.floor(process.uptime()),
        memoryMb: Math.round((process.memoryUsage().rss / 1024 / 1024) * 10) / 10,
        nodeVersion: process.version,
      },
      circuitBreakers: circuitBreakers.snapshot(),
      recentRuns,
      series: recentRuns.slice().reverse().map((r) => ({
        id: r.id,
        label: r.workflow_slug,
        status: r.status,
        durationMs: r.duration_ms ?? 0,
        at: r.created_at,
      })),
    });
  }));

  router.get("/api/v1/events", guard("dashboard:read", ({ req, res, principal }) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ tenantId: principal.tenantId, ts: nowIso() })}\n\n`);

    const unsubscribe = eventBus.subscribe(principal.tenantId, (ev) => {
      res.write(`id: ${ev.id}\nevent: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
    });
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`);
    }, 20000);
    ping.unref?.();

    const cleanup = () => {
      clearInterval(ping);
      unsubscribe();
    };
    req.on("close", cleanup);
    req.on("error", cleanup);
  }));

  // ==================== WORKFLOWS ====================

  router.get("/api/v1/workflows", guard("workflows:read", ({ res, principal, url }) => {
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();
    const rows = db
      .prepare(`
        SELECT w.*,
          (SELECT COUNT(*) FROM runs r WHERE r.workflow_id = w.id) AS total_runs,
          (SELECT status FROM runs r WHERE r.workflow_id = w.id ORDER BY r.created_at DESC LIMIT 1) AS last_status,
          (SELECT created_at FROM runs r WHERE r.workflow_id = w.id ORDER BY r.created_at DESC LIMIT 1) AS last_run_at,
          (SELECT definition_json FROM workflow_versions v WHERE v.workflow_id = w.id AND v.version = w.current_version) AS definition_json
        FROM workflows w
        WHERE w.tenant_id = ?
        ORDER BY w.updated_at DESC
      `)
      .all(principal.tenantId);

    const items = rows
      .map((w) => {
        const def = w.definition_json ? JSON.parse(w.definition_json) : { nodes: [] };
        return {
          id: w.id,
          slug: w.slug,
          name: w.name,
          description: w.description,
          tags: JSON.parse(w.tags_json || "[]"),
          isEnabled: Boolean(w.is_enabled),
          currentVersion: w.current_version,
          nodeCount: def.nodes?.length ?? 0,
          totalRuns: Number(w.total_runs || 0),
          lastStatus: w.last_status || null,
          lastRunAt: w.last_run_at || null,
          createdBy: w.created_by,
          createdAt: w.created_at,
          updatedAt: w.updated_at,
        };
      })
      .filter((w) => !q || w.name.toLowerCase().includes(q) || w.slug.toLowerCase().includes(q) || w.tags.some((t) => t.toLowerCase().includes(q)));

    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/workflows", guard("workflows:write", async ({ req, res, principal, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const name = String(data.name || "").trim().slice(0, 100);
    const slug = String(data.slug || "").trim().toLowerCase();
    if (!name) throw Errors.badRequest("Nome do workflow é obrigatório.");
    if (!SLUG_RE.test(slug)) throw Errors.badRequest("Slug inválido (use minúsculas, números e hífens, 2–63 chars).");

    const check = validateDag(data.definition);
    if (!check.ok) throw Errors.unprocessable("Definição DAG inválida.", check.errors);

    const exists = db.prepare("SELECT id FROM workflows WHERE tenant_id = ? AND slug = ?").get(principal.tenantId, slug);
    if (exists) throw Errors.conflict(`Já existe um workflow com slug '${slug}'.`);

    const id = `wf_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const ts = nowIso();
    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 10) : [];

    transaction(db, () => {
      db.prepare(`
        INSERT INTO workflows (id, tenant_id, slug, name, description, tags_json, is_enabled, current_version, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?)
      `).run(id, principal.tenantId, slug, name, String(data.description || "").slice(0, 600), JSON.stringify(tags), principal.label, ts, ts);
      db.prepare(`
        INSERT INTO workflow_versions (id, workflow_id, version, definition_json, changelog, checksum, created_by, created_at)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?)
      `).run(`wfv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, id, JSON.stringify(check.definition), String(data.changelog || "Criação inicial").slice(0, 200), check.checksum, principal.label, ts);
    });

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "workflow.created",
      resourceType: "workflow",
      resourceId: id,
      ip,
      requestId,
      payload: { slug, version: 1, nodes: check.definition.nodes.length, checksum: check.checksum },
    });

    sendJson(res, 201, { id, slug, name, currentVersion: 1, checksum: check.checksum, definition: check.definition });
  }));

  router.get("/api/v1/workflows/:id", guard("workflows:read", ({ res, principal, params }) => {
    const wf = db.prepare("SELECT * FROM workflows WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!wf) throw Errors.notFound("Workflow não encontrado.");
    const versions = db
      .prepare("SELECT version, changelog, checksum, created_by, created_at FROM workflow_versions WHERE workflow_id = ? ORDER BY version DESC")
      .all(wf.id)
      .map((v) => ({ ...v }));
    const curVer = db
      .prepare("SELECT definition_json FROM workflow_versions WHERE workflow_id = ? AND version = ?")
      .get(wf.id, wf.current_version);
    sendJson(res, 200, {
      id: wf.id,
      slug: wf.slug,
      name: wf.name,
      description: wf.description,
      tags: JSON.parse(wf.tags_json || "[]"),
      isEnabled: Boolean(wf.is_enabled),
      currentVersion: wf.current_version,
      createdBy: wf.created_by,
      createdAt: wf.created_at,
      updatedAt: wf.updated_at,
      definition: JSON.parse(curVer.definition_json),
      versions,
    });
  }));

  router.put("/api/v1/workflows/:id", guard("workflows:write", async ({ req, res, principal, params, ip, requestId }) => {
    const wf = db.prepare("SELECT * FROM workflows WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!wf) throw Errors.notFound("Workflow não encontrado.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);

    const name = data.name !== undefined ? String(data.name).trim().slice(0, 100) : wf.name;
    const description = data.description !== undefined ? String(data.description).slice(0, 600) : wf.description;
    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t).trim().slice(0, 30)).filter(Boolean).slice(0, 10) : JSON.parse(wf.tags_json || "[]");
    const isEnabled = data.isEnabled !== undefined ? (data.isEnabled ? 1 : 0) : wf.is_enabled;
    const ts = nowIso();

    let nextVer = wf.current_version;
    let newDef = null;
    if (data.definition) {
      const check = validateDag(data.definition);
      if (!check.ok) throw Errors.unprocessable("Definição DAG inválida.", check.errors);
      nextVer = wf.current_version + 1;
      newDef = check;
    }

    transaction(db, () => {
      if (newDef) {
        db.prepare(`
          INSERT INTO workflow_versions (id, workflow_id, version, definition_json, changelog, checksum, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          `wfv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`,
          wf.id,
          nextVer,
          JSON.stringify(newDef.definition),
          String(data.changelog || `Atualização v${nextVer}`).slice(0, 200),
          newDef.checksum,
          principal.label,
          ts
        );
      }
      db.prepare("UPDATE workflows SET name = ?, description = ?, tags_json = ?, is_enabled = ?, current_version = ?, updated_at = ? WHERE id = ?")
        .run(name, description, JSON.stringify(tags), isEnabled, nextVer, ts, wf.id);
    });

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: newDef ? "workflow.version.published" : "workflow.updated",
      resourceType: "workflow",
      resourceId: wf.id,
      ip,
      requestId,
      payload: { slug: wf.slug, version: nextVer, checksum: newDef?.checksum },
    });

    sendJson(res, 200, { id: wf.id, currentVersion: nextVer, updatedAt: ts });
  }));

  router.post("/api/v1/workflows/:id/rollback", guard("workflows:write", async ({ req, res, principal, params, ip, requestId }) => {
    const wf = db.prepare("SELECT * FROM workflows WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!wf) throw Errors.notFound("Workflow não encontrado.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const target = Number.parseInt(String(data.version || ""), 10);
    const ver = db.prepare("SELECT version FROM workflow_versions WHERE workflow_id = ? AND version = ?").get(wf.id, target);
    if (!ver) throw Errors.notFound(`Versão v${target} não encontrada.`);
    db.prepare("UPDATE workflows SET current_version = ?, updated_at = ? WHERE id = ?").run(target, nowIso(), wf.id);
    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "workflow.rollback",
      resourceType: "workflow",
      resourceId: wf.id,
      ip,
      requestId,
      payload: { fromVersion: wf.current_version, toVersion: target },
    });
    sendJson(res, 200, { id: wf.id, currentVersion: target });
  }));

  router.delete("/api/v1/workflows/:id", guard("workflows:delete", ({ res, principal, params, ip, requestId }) => {
    const wf = db.prepare("SELECT id, slug FROM workflows WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!wf) throw Errors.notFound("Workflow não encontrado.");
    db.prepare("DELETE FROM workflows WHERE id = ?").run(wf.id);
    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "workflow.deleted",
      resourceType: "workflow",
      resourceId: wf.id,
      ip,
      requestId,
      payload: { slug: wf.slug },
    });
    sendJson(res, 200, { deleted: true, id: wf.id });
  }));

  router.post("/api/v1/workflows/:id/runs", guard("runs:execute", async ({ req, res, principal, params }) => {
    const idemKey = String(req.headers["idempotency-key"] || "").trim();
    const routeKey = `POST:/workflows/${params.id}/runs`;
    const cached = checkIdempotency(principal.tenantId, idemKey, routeKey);
    if (cached) {
      return sendJson(res, cached.status, cached.body, { "X-Idempotency-Replay": "true" });
    }
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const run = engine.startRun({
      tenantId: principal.tenantId,
      workflowId: params.id,
      version: data.version ? Number(data.version) : null,
      input: data.input && typeof data.input === "object" ? data.input : {},
      triggerType: principal.type === "api_key" ? "api" : "manual",
      actor: principal,
    });
    saveIdempotency(principal.tenantId, idemKey, routeKey, 202, run);
    sendJson(res, 202, run);
  }));

  // ==================== RUNS ====================

  router.get("/api/v1/runs", guard("runs:read", ({ res, principal, url }) => {
    const status = (url.searchParams.get("status") || "").trim();
    const workflowId = (url.searchParams.get("workflowId") || "").trim();
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit")) || 50));
    const clauses = ["r.tenant_id = ?"];
    const params = [principal.tenantId];
    if (status) {
      clauses.push("r.status = ?");
      params.push(status);
    }
    if (workflowId) {
      clauses.push("r.workflow_id = ?");
      params.push(workflowId);
    }
    const items = db
      .prepare(`
        SELECT r.id, r.workflow_id, r.workflow_version, r.status, r.trigger_type, r.triggered_by, r.parent_run_id,
               r.started_at, r.finished_at, r.duration_ms, r.created_at, w.name AS workflow_name, w.slug AS workflow_slug
        FROM runs r JOIN workflows w ON w.id = r.workflow_id
        WHERE ${clauses.join(" AND ")}
        ORDER BY r.created_at DESC
        LIMIT ?
      `)
      .all(...params, limit)
      .map((r) => ({ ...r }));
    sendJson(res, 200, { items });
  }));

  router.get("/api/v1/runs/:id", guard("runs:read", ({ res, principal, params }) => {
    const detail = engine.getRunDetail(principal.tenantId, params.id);
    if (!detail) throw Errors.notFound("Execução não encontrada.");
    sendJson(res, 200, detail);
  }));

  router.post("/api/v1/runs/:id/cancel", guard("runs:cancel", ({ res, principal, params }) => {
    const detail = engine.cancelRun(principal.tenantId, params.id, principal);
    sendJson(res, 200, detail);
  }));

  router.post("/api/v1/runs/:id/replay", guard("runs:replay", async ({ req, res, principal, params }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const detail = engine.replayRun(principal.tenantId, params.id, principal, { fromNode: data.fromNode || null });
    sendJson(res, 202, detail);
  }));

  // ==================== APPROVALS (HITL) ====================

  router.get("/api/v1/approvals", guard("approvals:read", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT a.*, w.name AS workflow_name, r.status AS run_status
        FROM approvals a
        JOIN runs r ON r.id = a.run_id
        JOIN workflows w ON w.id = r.workflow_id
        WHERE a.tenant_id = ?
        ORDER BY CASE WHEN a.status = 'pending' THEN 0 ELSE 1 END, a.created_at DESC
        LIMIT 100
      `)
      .all(principal.tenantId)
      .map((a) => ({ ...a }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/approvals/:id/decide", guard("approvals:decide", async ({ req, res, principal, params }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const updated = engine.decideApproval({
      tenantId: principal.tenantId,
      approvalId: params.id,
      decision: String(data.decision || ""),
      comment: String(data.comment || ""),
      actor: principal,
    });
    sendJson(res, 200, { ...updated });
  }));

  // ==================== DEAD-LETTER QUEUE ====================

  router.get("/api/v1/dlq", guard("dlq:read", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT d.*, w.name AS workflow_name
        FROM dlq_items d LEFT JOIN workflows w ON w.id = d.workflow_id
        WHERE d.tenant_id = ?
        ORDER BY CASE WHEN d.status = 'open' THEN 0 ELSE 1 END, d.created_at DESC
        LIMIT 100
      `)
      .all(principal.tenantId)
      .map((d) => ({ ...d, payload: JSON.parse(d.payload_json || "{}") }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/dlq/:id/requeue", guard("dlq:manage", ({ res, principal, params }) => {
    const item = db.prepare("SELECT * FROM dlq_items WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!item) throw Errors.notFound("Item DLQ não encontrado.");
    if (item.status !== "open") throw Errors.conflict("Item DLQ já resolvido.");
    const replayed = engine.replayRun(principal.tenantId, item.run_id, principal, { fromNode: item.node_id });
    db.prepare("UPDATE dlq_items SET status = 'requeued', resolved_at = ? WHERE id = ?").run(nowIso(), item.id);
    sendJson(res, 202, { requeued: true, dlqId: item.id, run: replayed });
  }));

  router.post("/api/v1/dlq/:id/discard", guard("dlq:manage", ({ res, principal, params }) => {
    const r = db
      .prepare("UPDATE dlq_items SET status = 'discarded', resolved_at = ? WHERE id = ? AND tenant_id = ? AND status = 'open'")
      .run(nowIso(), params.id, principal.tenantId);
    if (r.changes === 0) throw Errors.notFound("Item DLQ aberto não encontrado.");
    sendJson(res, 200, { discarded: true, id: params.id });
  }));

  // ==================== SECRETS VAULT (KMS) ====================

  router.get("/api/v1/secrets", guard("secrets:read_meta", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT id, namespace, name, description, current_version, expires_at, created_by, created_at, updated_at
        FROM secrets WHERE tenant_id = ? ORDER BY namespace ASC, name ASC
      `)
      .all(principal.tenantId)
      .map((s) => ({ ...s, expired: Boolean(s.expires_at && new Date(s.expires_at).getTime() <= Date.now()) }));
    sendJson(res, 200, { items, kms: { algorithm: kms.algorithm, keyId: kms.keyId, fingerprint: kms.fingerprint } });
  }));

  router.post("/api/v1/secrets", guard("secrets:write", async ({ req, res, principal, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const namespace = String(data.namespace || "production").trim().toLowerCase();
    const name = String(data.name || "").trim().toUpperCase();
    const value = String(data.value ?? "");
    if (!NS_RE.test(namespace)) throw Errors.badRequest("Namespace inválido (ex.: production, staging).");
    if (!SECRET_NAME_RE.test(name)) throw Errors.badRequest("Nome do segredo inválido (use MAIÚSCULAS, números e _).");
    if (!value) throw Errors.badRequest("Valor do segredo não pode ser vazio.");

    const existing = db.prepare("SELECT id FROM secrets WHERE tenant_id = ? AND namespace = ? AND name = ?").get(principal.tenantId, namespace, name);
    if (existing) throw Errors.conflict(`Segredo ${namespace}:${name} já existe. Use /rotate para atualizar.`);

    const id = `sec_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const ts = nowIso();
    const expiresAt = data.ttlSec ? new Date(Date.now() + Number(data.ttlSec) * 1000).toISOString() : null;
    const aad = `${principal.tenantId}:${namespace}:${name}:v1`;
    const envelope = kms.encrypt(value, aad);

    transaction(db, () => {
      db.prepare(`
        INSERT INTO secrets (id, tenant_id, namespace, name, description, current_version, expires_at, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
      `).run(id, principal.tenantId, namespace, name, String(data.description || "").slice(0, 300), expiresAt, principal.label, ts, ts);
      db.prepare(`
        INSERT INTO secret_versions (id, secret_id, version, envelope_json, key_id, created_by, created_at)
        VALUES (?, ?, 1, ?, ?, ?, ?)
      `).run(`scv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, id, JSON.stringify(envelope), kms.keyId, principal.label, ts);
    });

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "secret.created",
      resourceType: "secret",
      resourceId: `${namespace}:${name}`,
      ip,
      requestId,
      payload: { id, version: 1, keyId: kms.keyId, hasTtl: Boolean(expiresAt) },
    });

    sendJson(res, 201, { id, namespace, name, currentVersion: 1, keyId: kms.keyId, expiresAt });
  }));

  router.post("/api/v1/secrets/:id/rotate", guard("secrets:write", async ({ req, res, principal, params, ip, requestId }) => {
    const sec = db.prepare("SELECT * FROM secrets WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!sec) throw Errors.notFound("Segredo não encontrado.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const value = String(data.value ?? "");
    if (!value) throw Errors.badRequest("Novo valor é obrigatório.");

    const nextVer = sec.current_version + 1;
    const ts = nowIso();
    const expiresAt = data.ttlSec ? new Date(Date.now() + Number(data.ttlSec) * 1000).toISOString() : sec.expires_at;
    const aad = `${principal.tenantId}:${sec.namespace}:${sec.name}:v${nextVer}`;
    const envelope = kms.encrypt(value, aad);

    transaction(db, () => {
      db.prepare(`
        INSERT INTO secret_versions (id, secret_id, version, envelope_json, key_id, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(`scv_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`, sec.id, nextVer, JSON.stringify(envelope), kms.keyId, principal.label, ts);
      db.prepare("UPDATE secrets SET current_version = ?, expires_at = ?, updated_at = ? WHERE id = ?").run(nextVer, expiresAt, ts, sec.id);
    });

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "secret.rotated",
      resourceType: "secret",
      resourceId: `${sec.namespace}:${sec.name}`,
      ip,
      requestId,
      payload: { id: sec.id, fromVersion: sec.current_version, toVersion: nextVer },
    });

    sendJson(res, 200, { id: sec.id, currentVersion: nextVer, updatedAt: ts });
  }));

  router.post("/api/v1/secrets/:id/reveal", guard("secrets:reveal", async ({ req, res, principal, params, ip, requestId }) => {
    const sec = db.prepare("SELECT * FROM secrets WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!sec) throw Errors.notFound("Segredo não encontrado.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const reason = String(data.reason || "").trim();
    if (reason.length < 4) throw Errors.badRequest("Informe uma justificativa (mínimo 4 caracteres) para auditoria.");

    const ver = db.prepare("SELECT * FROM secret_versions WHERE secret_id = ? AND version = ?").get(sec.id, sec.current_version);
    const aad = `${principal.tenantId}:${sec.namespace}:${sec.name}:v${ver.version}`;
    const value = kms.decrypt(ver.envelope_json, aad);

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "secret.revealed",
      resourceType: "secret",
      resourceId: `${sec.namespace}:${sec.name}`,
      ip,
      requestId,
      payload: { id: sec.id, version: ver.version, reason: reason.slice(0, 200) },
    });

    sendJson(res, 200, { id: sec.id, name: sec.name, namespace: sec.namespace, version: ver.version, value });
  }));

  router.delete("/api/v1/secrets/:id", guard("secrets:delete", ({ res, principal, params, ip, requestId }) => {
    const sec = db.prepare("SELECT * FROM secrets WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!sec) throw Errors.notFound("Segredo não encontrado.");
    db.prepare("DELETE FROM secrets WHERE id = ?").run(sec.id);
    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "secret.deleted",
      resourceType: "secret",
      resourceId: `${sec.namespace}:${sec.name}`,
      ip,
      requestId,
      payload: { id: sec.id },
    });
    sendJson(res, 200, { deleted: true, id: sec.id });
  }));

  // ==================== WEBHOOKS & SCHEDULES ====================

  router.get("/api/v1/webhooks", guard("webhooks:read", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT h.id, h.workflow_id, h.slug, h.name, h.is_enabled, h.last_triggered_at, h.trigger_count, h.created_at, w.name AS workflow_name
        FROM webhooks h JOIN workflows w ON w.id = h.workflow_id
        WHERE h.tenant_id = ? ORDER BY h.created_at DESC
      `)
      .all(principal.tenantId)
      .map((h) => ({ ...h, isEnabled: Boolean(h.is_enabled) }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/webhooks", guard("webhooks:write", async ({ req, res, principal, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const name = String(data.name || "").trim().slice(0, 80);
    const slug = String(data.slug || "").trim().toLowerCase();
    const workflowId = String(data.workflowId || "").trim();
    if (!name || !SLUG_RE.test(slug)) throw Errors.badRequest("Nome e slug válido são obrigatórios.");
    const wf = db.prepare("SELECT id FROM workflows WHERE id = ? AND tenant_id = ?").get(workflowId, principal.tenantId);
    if (!wf) throw Errors.notFound("Workflow de destino não encontrado.");

    const id = `whk_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const signingSecret = `whsec_${crypto.randomBytes(24).toString("base64url")}`;
    const env = kms.encrypt(signingSecret, `${principal.tenantId}:webhook:${id}`);
    try {
      db.prepare(`
        INSERT INTO webhooks (id, tenant_id, workflow_id, slug, name, signing_secret_envelope, is_enabled, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, principal.tenantId, workflowId, slug, name, JSON.stringify(env), principal.label, nowIso());
    } catch {
      throw Errors.conflict(`Slug de webhook '${slug}' já está em uso.`);
    }

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "webhook.created",
      resourceType: "webhook",
      resourceId: id,
      ip,
      requestId,
      payload: { slug, workflowId },
    });

    sendJson(res, 201, { id, slug, name, workflowId, signingSecret, endpoint: `/hooks/${slug}` });
  }));

  router.post("/api/v1/webhooks/:id/test", guard("webhooks:write", async ({ req, res, principal, params }) => {
    const wh = db.prepare("SELECT * FROM webhooks WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!wh) throw Errors.notFound("Webhook não encontrado.");
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const payload = data.payload && typeof data.payload === "object" ? data.payload : { company: "Webhook Teste Ltda", email: "teste@webhook.com.br", plan: "enterprise", seats: 12 };
    const secret = kms.decrypt(wh.signing_secret_envelope, `${wh.tenant_id}:webhook:${wh.id}`);
    const ts = Math.floor(Date.now() / 1000);
    const rawBody = JSON.stringify(payload);
    const sig = signWebhook(secret, ts, rawBody);

    db.prepare("UPDATE webhooks SET last_triggered_at = ?, trigger_count = trigger_count + 1 WHERE id = ?").run(nowIso(), wh.id);
    const run = engine.startRun({
      tenantId: wh.tenant_id,
      workflowId: wh.workflow_id,
      input: payload,
      triggerType: "webhook",
      triggerRef: wh.slug,
      actor: { id: principal.id, label: `webhook:${wh.slug}` },
    });
    sendJson(res, 202, { verified: true, headers: { "X-Aegis-Timestamp": String(ts), "X-Aegis-Signature": sig }, run });
  }));

  router.delete("/api/v1/webhooks/:id", guard("webhooks:write", ({ res, principal, params }) => {
    const r = db.prepare("DELETE FROM webhooks WHERE id = ? AND tenant_id = ?").run(params.id, principal.tenantId);
    if (r.changes === 0) throw Errors.notFound("Webhook não encontrado.");
    sendJson(res, 200, { deleted: true });
  }));

  // Public HMAC-verified inbound webhook receiver
  router.post("/hooks/:slug", async ({ req, res, params, ip, requestId }) => {
    const wh = db.prepare("SELECT * FROM webhooks WHERE slug = ?").get(params.slug);
    if (!wh || !wh.is_enabled) throw Errors.notFound("Webhook não encontrado ou desativado.");

    const idemKey = String(req.headers["idempotency-key"] || "").trim();
    const routeKey = `POST:/hooks/${wh.slug}`;
    const cached = checkIdempotency(wh.tenant_id, idemKey, routeKey);
    if (cached) return sendJson(res, cached.status, cached.body, { "X-Idempotency-Replay": "true" });

    const rawBody = await readRawBody(req, config.maxBodyBytes);
    const secret = kms.decrypt(wh.signing_secret_envelope, `${wh.tenant_id}:webhook:${wh.id}`);
    const check = verifyWebhookSignature(secret, req.headers["x-aegis-timestamp"], req.headers["x-aegis-signature"], rawBody);
    if (!check.ok) {
      audit.record({
        tenantId: wh.tenant_id,
        actorId: "webhook:external",
        actorLabel: `webhook:${wh.slug}`,
        action: "webhook.signature.rejected",
        resourceType: "webhook",
        resourceId: wh.id,
        ip,
        requestId,
        payload: { reason: check.reason },
      });
      throw Errors.unauthorized(check.reason);
    }

    let payload = {};
    if (rawBody.trim()) {
      try {
        payload = JSON.parse(rawBody);
      } catch {
        throw Errors.badRequest("Payload JSON inválido.");
      }
    }

    db.prepare("UPDATE webhooks SET last_triggered_at = ?, trigger_count = trigger_count + 1 WHERE id = ?").run(nowIso(), wh.id);
    const run = engine.startRun({
      tenantId: wh.tenant_id,
      workflowId: wh.workflow_id,
      input: payload,
      triggerType: "webhook",
      triggerRef: wh.slug,
      actor: { id: `webhook:${wh.id}`, label: `webhook:${wh.slug}` },
    });
    const out = { accepted: true, runId: run.id, status: run.status };
    saveIdempotency(wh.tenant_id, idemKey, routeKey, 202, out);
    sendJson(res, 202, out);
  }, { public: true });

  router.get("/api/v1/schedules", guard("schedules:read", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT s.*, w.name AS workflow_name
        FROM schedules s JOIN workflows w ON w.id = s.workflow_id
        WHERE s.tenant_id = ? ORDER BY s.created_at DESC
      `)
      .all(principal.tenantId)
      .map((s) => ({ ...s, isEnabled: Boolean(s.is_enabled), input: JSON.parse(s.input_json || "{}") }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/schedules", guard("schedules:write", async ({ req, res, principal }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const name = String(data.name || "").trim().slice(0, 80);
    const workflowId = String(data.workflowId || "").trim();
    const intervalSec = Math.max(10, Number.parseInt(String(data.intervalSec || 300), 10) || 300);
    const wf = db.prepare("SELECT id FROM workflows WHERE id = ? AND tenant_id = ?").get(workflowId, principal.tenantId);
    if (!name || !wf) throw Errors.badRequest("Nome e workflow válido são obrigatórios.");
    const id = `sch_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const nextRunAt = new Date(Date.now() + intervalSec * 1000).toISOString();
    db.prepare(`
      INSERT INTO schedules (id, tenant_id, workflow_id, name, interval_sec, input_json, is_enabled, next_run_at, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, principal.tenantId, workflowId, name, intervalSec, JSON.stringify(data.input || {}), data.isEnabled === false ? 0 : 1, nextRunAt, principal.label, nowIso());
    sendJson(res, 201, { id, name, workflowId, intervalSec, nextRunAt });
  }));

  router.patch("/api/v1/schedules/:id", guard("schedules:write", async ({ req, res, principal, params }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const sched = db.prepare("SELECT * FROM schedules WHERE id = ? AND tenant_id = ?").get(params.id, principal.tenantId);
    if (!sched) throw Errors.notFound("Agendamento não encontrado.");
    const enabled = data.isEnabled !== undefined ? (data.isEnabled ? 1 : 0) : sched.is_enabled;
    const next = enabled && !sched.is_enabled ? new Date(Date.now() + Number(sched.interval_sec) * 1000).toISOString() : sched.next_run_at;
    db.prepare("UPDATE schedules SET is_enabled = ?, next_run_at = ? WHERE id = ?").run(enabled, next, sched.id);
    sendJson(res, 200, { id: sched.id, isEnabled: Boolean(enabled), nextRunAt: next });
  }));

  router.delete("/api/v1/schedules/:id", guard("schedules:write", ({ res, principal, params }) => {
    const r = db.prepare("DELETE FROM schedules WHERE id = ? AND tenant_id = ?").run(params.id, principal.tenantId);
    if (r.changes === 0) throw Errors.notFound("Agendamento não encontrado.");
    sendJson(res, 200, { deleted: true });
  }));

  // ==================== AUDIT LEDGER ====================

  router.get("/api/v1/audit", guard("audit:read", ({ res, principal, url }) => {
    const result = audit.list(principal.tenantId, {
      limit: url.searchParams.get("limit") || 100,
      offset: url.searchParams.get("offset") || 0,
      action: url.searchParams.get("action") || "",
      q: url.searchParams.get("q") || "",
    });
    sendJson(res, 200, result);
  }));

  router.get("/api/v1/audit/verify", guard("audit:verify", ({ res }) => {
    sendJson(res, 200, audit.verifyChain());
  }));

  router.get("/api/v1/audit/export", guard("audit:export", ({ res, principal, url }) => {
    const format = (url.searchParams.get("format") || "ndjson").toLowerCase();
    const { items } = audit.list(principal.tenantId, { limit: 500 });
    if (format === "csv") {
      const header = ["seq", "createdAt", "actorLabel", "action", "resourceType", "resourceId", "ip", "entryHash", "prevHash"].join(",");
      const rows = items.map((i) =>
        [i.seq, i.createdAt, i.actorLabel, i.action, i.resourceType, i.resourceId, i.ip, i.entryHash, i.prevHash].map(csvEscape).join(",")
      );
      return sendText(res, 200, [header, ...rows].join("\n") + "\n", "text/csv; charset=utf-8", {
        "Content-Disposition": 'attachment; filename="aegis-audit-ledger.csv"',
      });
    }
    const ndjson = items.map((i) => JSON.stringify(i)).join("\n") + (items.length ? "\n" : "");
    sendText(res, 200, ndjson, "application/x-ndjson; charset=utf-8", {
      "Content-Disposition": 'attachment; filename="aegis-audit-ledger.ndjson"',
    });
  }));

  // ==================== IAM & API KEYS ====================

  router.get("/api/v1/apikeys", guard("apikeys:read", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT id, name, key_prefix, role, scopes_json, created_by, created_at, expires_at, last_used_at, revoked_at
        FROM api_keys WHERE tenant_id = ? ORDER BY created_at DESC
      `)
      .all(principal.tenantId)
      .map((k) => ({ ...k, scopes: JSON.parse(k.scopes_json || '["*"]') }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/apikeys", guard("apikeys:write", async ({ req, res, principal, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const name = String(data.name || "").trim().slice(0, 80);
    const role = String(data.role || "operator").toLowerCase();
    if (!name) throw Errors.badRequest("Nome da API key é obrigatório.");
    if (!isValidRole(role)) throw Errors.badRequest("Papel RBAC inválido.");
    const scopes = Array.isArray(data.scopes) && data.scopes.length ? data.scopes.map(String) : ["*"];
    const generated = generateApiKey("agk_live");
    const id = `key_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const expiresAt = data.expiresInDays ? new Date(Date.now() + Number(data.expiresInDays) * 86400_000).toISOString() : null;

    db.prepare(`
      INSERT INTO api_keys (id, tenant_id, name, key_prefix, key_hash, role, scopes_json, created_by, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, principal.tenantId, name, generated.prefix, generated.hash, role, JSON.stringify(scopes), principal.label, nowIso(), expiresAt);

    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "apikey.created",
      resourceType: "api_key",
      resourceId: id,
      ip,
      requestId,
      payload: { name, role, prefix: generated.prefix, scopes },
    });

    sendJson(res, 201, { id, name, prefix: generated.prefix, role, scopes, expiresAt, token: generated.token });
  }));

  router.delete("/api/v1/apikeys/:id", guard("apikeys:write", ({ res, principal, params, ip, requestId }) => {
    const r = db
      .prepare("UPDATE api_keys SET revoked_at = ? WHERE id = ? AND tenant_id = ? AND revoked_at IS NULL")
      .run(nowIso(), params.id, principal.tenantId);
    if (r.changes === 0) throw Errors.notFound("API key ativa não encontrada.");
    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "apikey.revoked",
      resourceType: "api_key",
      resourceId: params.id,
      ip,
      requestId,
    });
    sendJson(res, 200, { revoked: true, id: params.id });
  }));

  router.get("/api/v1/iam/members", guard("iam:read", ({ res, principal }) => {
    const items = db
      .prepare(`
        SELECT u.id, u.email, u.name, u.is_active, u.last_login_at, m.role, m.created_at
        FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = ? ORDER BY m.created_at ASC
      `)
      .all(principal.tenantId)
      .map((u) => ({ ...u, isActive: Boolean(u.is_active) }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/iam/members", guard("iam:write", async ({ req, res, principal, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const email = String(data.email || "").trim().toLowerCase();
    const name = String(data.name || "").trim().slice(0, 80);
    const password = String(data.password || "");
    const role = String(data.role || "operator").toLowerCase();
    if (!email.includes("@") || !name || password.length < 8) {
      throw Errors.badRequest("Informe e-mail válido, nome e senha com no mínimo 8 caracteres.");
    }
    if (!isValidRole(role)) throw Errors.badRequest("Papel RBAC inválido.");

    let user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    const ts = nowIso();
    if (!user) {
      const uid = `usr_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
      db.prepare("INSERT INTO users (id, email, name, password_hash, is_active, created_at) VALUES (?, ?, ?, ?, 1, ?)").run(
        uid,
        email,
        name,
        hashPassword(password),
        ts
      );
      user = { id: uid, email, name };
    }
    try {
      db.prepare("INSERT INTO memberships (tenant_id, user_id, role, created_at) VALUES (?, ?, ?, ?)").run(principal.tenantId, user.id, role, ts);
    } catch {
      throw Errors.conflict("Usuário já pertence a este tenant.");
    }
    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "iam.member.added",
      resourceType: "user",
      resourceId: user.id,
      ip,
      requestId,
      payload: { email, role },
    });
    sendJson(res, 201, { id: user.id, email, name: user.name, role });
  }));

  router.patch("/api/v1/iam/members/:id", guard("iam:write", async ({ req, res, principal, params, ip, requestId }) => {
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const role = String(data.role || "").toLowerCase();
    if (!isValidRole(role)) throw Errors.badRequest("Papel RBAC inválido.");
    const r = db.prepare("UPDATE memberships SET role = ? WHERE tenant_id = ? AND user_id = ?").run(role, principal.tenantId, params.id);
    if (r.changes === 0) throw Errors.notFound("Membro não encontrado.");
    audit.record({
      tenantId: principal.tenantId,
      actorId: principal.id,
      actorLabel: principal.label,
      action: "iam.member.role_updated",
      resourceType: "user",
      resourceId: params.id,
      ip,
      requestId,
      payload: { role },
    });
    sendJson(res, 200, { id: params.id, role });
  }));

  // ==================== KV, INBOX & CIRCUIT BREAKERS ====================

  router.get("/api/v1/kv", guard("kv:read", ({ res, principal }) => {
    const items = db
      .prepare("SELECT key, value_json, updated_at FROM kv_store WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 200")
      .all(principal.tenantId)
      .map((r) => ({ key: r.key, value: JSON.parse(r.value_json), updatedAt: r.updated_at }));
    sendJson(res, 200, { items });
  }));

  router.get("/api/v1/inbox", guard("dashboard:read", ({ res, principal }) => {
    const items = db
      .prepare("SELECT * FROM webhook_inbox WHERE tenant_id = ? ORDER BY received_at DESC LIMIT 100")
      .all(principal.tenantId)
      .map((r) => ({
        id: r.id,
        channel: r.channel,
        method: r.method,
        headers: JSON.parse(r.headers_json || "{}"),
        body: JSON.parse(r.body_json || "null"),
        receivedAt: r.received_at,
      }));
    sendJson(res, 200, { items });
  }));

  router.post("/api/v1/circuit-breakers/reset", guard("runs:execute", ({ res }) => {
    circuitBreakers.reset();
    flakyCounters.clear();
    sendJson(res, 200, { reset: true });
  }));

  // ==================== INTERNAL SANDBOX SIMULATOR ====================

  function verifySandboxCaller(req) {
    if (!config.allowLoopbackSandbox) throw Errors.notFound("Sandbox desabilitado.");
    const tok = req.headers["x-aegis-internal-token"];
    if (tok && internalSandboxToken && tok === internalSandboxToken) {
      return String(req.headers["x-aegis-internal-tenant"] || "");
    }
    const p = authenticate(req);
    return p.tenantId;
  }

  router.post("/api/v1/sandbox/echo", async ({ req, res }) => {
    verifySandboxCaller(req);
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    sendJson(res, 200, {
      echo: true,
      receivedAt: nowIso(),
      hasAuthHeader: Boolean(req.headers.authorization),
      signatureHeader: req.headers["x-signature"] || null,
      payload: data,
    });
  }, { public: true });

  router.post("/api/v1/sandbox/flaky", async ({ req, res, url }) => {
    verifySandboxCaller(req);
    const key = url.searchParams.get("key") || "default";
    const failTimes = Math.min(20, Math.max(0, Number.parseInt(url.searchParams.get("fail") || "2", 10) || 0));
    const seen = (flakyCounters.get(key) || 0) + 1;
    flakyCounters.set(key, seen);
    if (seen <= failTimes) {
      return sendJson(res, 503, { error: `Falha transitória simulada (${seen}/${failTimes})`, attempt: seen });
    }
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    sendJson(res, 200, { ok: true, recoveredOnAttempt: seen, payload: data });
  }, { public: true });

  router.post("/api/v1/sandbox/inbox/:channel", async ({ req, res, params }) => {
    const tenantId = verifySandboxCaller(req);
    const { data } = await readJsonBody(req, config.maxBodyBytes);
    const id = `inb_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const ts = nowIso();
    const safeHeaders = { "content-type": req.headers["content-type"] || "", "x-aegis-run-id": req.headers["x-aegis-run-id"] || "" };
    if (tenantId) {
      db.prepare("INSERT INTO webhook_inbox (id, tenant_id, channel, method, headers_json, body_json, received_at) VALUES (?, ?, ?, 'POST', ?, ?, ?)")
        .run(id, tenantId, params.channel.slice(0, 60), JSON.stringify(safeHeaders), JSON.stringify(data), ts);
    }
    sendJson(res, 200, { accepted: true, id, channel: params.channel, receivedAt: ts });
  }, { public: true });
}
