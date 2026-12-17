import crypto from "node:crypto";
import { nowIso, transaction } from "../db/database.mjs";
import { redactValue } from "../crypto/redact.mjs";
import { getDownstreamSet, validateDag } from "./dag.mjs";
import { resolveTemplates } from "./template.mjs";
import { evaluateSandboxed } from "./sandbox.mjs";
import { validateOutboundUrl } from "./ssrf.mjs";
import { Errors } from "../errors.mjs";

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("RUN_CANCELLED"));
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new Error("RUN_CANCELLED"));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export function createWorkflowEngine({ db, kms, audit, metrics, eventBus, circuitBreakers, config, logger, getServerPort, internalSandboxToken }) {
  const activeControllers = new Map(); // runId -> AbortController
  const activePromises = new Set();

  function getSecretValue(tenantId, ref, usedSecrets) {
    let namespace = "production";
    let name = ref;
    if (ref.includes(":")) {
      const idx = ref.indexOf(":");
      namespace = ref.slice(0, idx);
      name = ref.slice(idx + 1);
    }
    const secret = db
      .prepare("SELECT * FROM secrets WHERE tenant_id = ? AND namespace = ? AND name = ?")
      .get(tenantId, namespace, name);
    if (!secret) throw new Error(`Segredo não encontrado no Vault: ${namespace}:${name}`);
    if (secret.expires_at && new Date(secret.expires_at).getTime() <= Date.now()) {
      throw new Error(`Segredo expirado no Vault: ${namespace}:${name}`);
    }
    const ver = db
      .prepare("SELECT * FROM secret_versions WHERE secret_id = ? AND version = ?")
      .get(secret.id, secret.current_version);
    if (!ver) throw new Error(`Versão ativa do segredo ausente: ${namespace}:${name}`);
    const aad = `${tenantId}:${namespace}:${name}:v${ver.version}`;
    const plaintext = kms.decrypt(ver.envelope_json, aad);
    usedSecrets.set(name, plaintext);
    return plaintext;
  }

  function startRun({ tenantId, workflowId, version = null, input = {}, triggerType = "manual", triggerRef = "", actor, parentRunId = null, seedSteps = null }) {
    const wf = db.prepare("SELECT * FROM workflows WHERE id = ? AND tenant_id = ?").get(workflowId, tenantId);
    if (!wf) throw Errors.notFound("Workflow não encontrado.");
    const targetVer = version ?? wf.current_version;
    const wfVer = db
      .prepare("SELECT * FROM workflow_versions WHERE workflow_id = ? AND version = ?")
      .get(wf.id, targetVer);
    if (!wfVer) throw Errors.notFound(`Versão v${targetVer} do workflow não encontrada.`);

    const definition = JSON.parse(wfVer.definition_json);
    const check = validateDag(definition);
    if (!check.ok) throw Errors.unprocessable("Definição DAG inválida.", check.errors);

    const runId = `run_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const createdAt = nowIso();
    const mergedInput = { ...(definition.defaultInput || {}), ...(input || {}) };

    transaction(db, () => {
      db.prepare(`
        INSERT INTO runs
          (id, tenant_id, workflow_id, workflow_version, status, trigger_type, trigger_ref, triggered_by, input_json, parent_run_id, created_at)
        VALUES (?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)
      `).run(runId, tenantId, wf.id, targetVer, triggerType, triggerRef, actor.label, JSON.stringify(mergedInput), parentRunId, createdAt);

      const stmtStep = db.prepare(`
        INSERT INTO step_runs
          (id, run_id, tenant_id, node_id, node_name, node_type, status, attempt, max_attempts, input_json, output_json, error_json, logs_json, started_at, finished_at, duration_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const node of definition.nodes) {
        const seeded = seedSteps?.get(node.id);
        const stepId = `stp_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
        if (seeded) {
          stmtStep.run(
            stepId,
            runId,
            tenantId,
            node.id,
            node.name,
            node.type,
            seeded.status,
            seeded.attempt,
            node.retry?.maxAttempts ?? 1,
            seeded.input_json,
            seeded.output_json,
            seeded.error_json,
            seeded.logs_json,
            seeded.started_at,
            seeded.finished_at,
            seeded.duration_ms
          );
        } else {
          stmtStep.run(
            stepId,
            runId,
            tenantId,
            node.id,
            node.name,
            node.type,
            "pending",
            0,
            node.retry?.maxAttempts ?? 1,
            null,
            null,
            null,
            "[]",
            null,
            null,
            null
          );
        }
      }
    });

    audit.record({
      tenantId,
      actorId: actor.id,
      actorLabel: actor.label,
      action: parentRunId ? "run.replayed" : "run.started",
      resourceType: "run",
      resourceId: runId,
      payload: { workflowId: wf.id, workflowSlug: wf.slug, version: targetVer, triggerType, parentRunId },
    });

    eventBus.publish(tenantId, "run.created", {
      runId,
      workflowId: wf.id,
      workflowName: wf.name,
      status: "queued",
      triggerType,
      createdAt,
    });

    scheduleExecution(runId);
    return getRunDetail(tenantId, runId);
  }

  function scheduleExecution(runId) {
    if (activeControllers.has(runId)) return;
    const p = executeRun(runId)
      .catch((err) => {
        logger?.error("unhandled_engine_error", { runId, error: err?.message });
      })
      .finally(() => {
        activeControllers.delete(runId);
        activePromises.delete(p);
        metrics.setGauge("aegis_active_runs", activeControllers.size);
      });
    activePromises.add(p);
  }

  async function executeRun(runId) {
    const run = db.prepare("SELECT * FROM runs WHERE id = ?").get(runId);
    if (!run || ["succeeded", "failed", "cancelled"].includes(run.status)) return;

    const wfVer = db
      .prepare("SELECT definition_json FROM workflow_versions WHERE workflow_id = ? AND version = ?")
      .get(run.workflow_id, run.workflow_version);
    const definition = JSON.parse(wfVer.definition_json);
    const nodeMap = new Map(definition.nodes.map((n) => [n.id, n]));
    const controller = new AbortController();
    activeControllers.set(runId, controller);
    metrics.setGauge("aegis_active_runs", activeControllers.size);

    const startedAt = run.started_at || nowIso();
    const runStartMs = new Date(startedAt).getTime();
    db.prepare("UPDATE runs SET status = 'running', started_at = ? WHERE id = ?").run(startedAt, runId);
    eventBus.publish(run.tenant_id, "run.status", { runId, status: "running", workflowId: run.workflow_id });

    const runInput = JSON.parse(run.input_json || "{}");
    const runMeta = { id: runId, workflowId: run.workflow_id, version: run.workflow_version, tenantId: run.tenant_id, triggerType: run.trigger_type };

    // Load current step statuses into memory map
    const stepRows = db.prepare("SELECT * FROM step_runs WHERE run_id = ?").all(runId);
    const state = new Map();
    for (const r of stepRows) {
      state.set(r.node_id, {
        status: r.status,
        output: r.output_json ? JSON.parse(r.output_json) : null,
        error: r.error_json ? JSON.parse(r.error_json) : null,
      });
    }

    const inFlight = new Set();
    let failedNode = null;
    let pausedForApproval = false;

    const buildScope = () => {
      const stepsObj = {};
      for (const [nid, st] of state) {
        stepsObj[nid] = { status: st.status, output: st.output };
      }
      return { input: runInput, steps: stepsObj, run: runMeta };
    };

    const markSkipped = (nodeId, reason) => {
      const ts = nowIso();
      const logs = [{ ts, level: "info", msg: reason }];
      db.prepare("UPDATE step_runs SET status = 'skipped', logs_json = ?, started_at = ?, finished_at = ?, duration_ms = 0 WHERE run_id = ? AND node_id = ?")
        .run(JSON.stringify(logs), ts, ts, runId, nodeId);
      state.set(nodeId, { status: "skipped", output: null, error: null });
      eventBus.publish(run.tenant_id, "step.status", { runId, nodeId, status: "skipped", durationMs: 0 });
    };

    const shouldSkipNode = (node) => {
      if (node.dependsOn.length > 0 && !node.runIfSkipped) {
        const allSkipped = node.dependsOn.every((d) => state.get(d)?.status === "skipped");
        if (allSkipped) return "Ignorado porque todas as dependências foram ignoradas.";
      }
      if (node.when) {
        const scope = buildScope();
        if (typeof node.when === "object" && node.when.node) {
          const refState = state.get(node.when.node);
          if (!refState || refState.status !== "succeeded") {
            return `Ignorado porque a condição '${node.when.node}' não foi concluída.`;
          }
          const field = node.when.field || "matched";
          const actual = refState.output ? refState.output[field] : undefined;
          if (actual !== node.when.equals) {
            return `Ignorado pela ramificação condicional (${node.when.node}.${field} = ${JSON.stringify(actual)} ≠ ${JSON.stringify(node.when.equals)}).`;
          }
        } else if (typeof node.when === "string") {
          const ok = Boolean(evaluateSandboxed(node.when, scope, 250));
          if (!ok) return `Ignorado porque a expressão 'when' retornou false.`;
        }
      }
      return null;
    };

    const runSingleNode = async (node) => {
      const maxAttempts = node.retry?.maxAttempts ?? 1;
      const backoffMs = node.retry?.backoffMs ?? 300;
      const maxBackoffMs = node.retry?.maxBackoffMs ?? 5000;
      const stepStartedAt = nowIso();
      const stepT0 = Date.now();
      const logs = [];
      const usedSecrets = new Map();

      const pushLog = (level, msg) => {
        logs.push({ ts: nowIso(), level, msg: redactValue(String(msg), usedSecrets) });
      };

      let lastErr = null;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        if (controller.signal.aborted) throw new Error("RUN_CANCELLED");

        db.prepare("UPDATE step_runs SET status = 'running', attempt = ?, started_at = ? WHERE run_id = ? AND node_id = ?")
          .run(attempt, stepStartedAt, runId, node.id);
        state.set(node.id, { status: "running", output: null, error: null });
        eventBus.publish(run.tenant_id, "step.status", { runId, nodeId: node.id, status: "running", attempt });
        pushLog("info", `Iniciando nó '${node.name}' (${node.type}) — tentativa ${attempt}/${maxAttempts}`);

        try {
          const scope = buildScope();
          const resolvedConfig = resolveTemplates(node.config, scope, (ref) => getSecretValue(run.tenant_id, ref, usedSecrets));
          const redactedInput = redactValue(resolvedConfig, usedSecrets);
          db.prepare("UPDATE step_runs SET input_json = ? WHERE run_id = ? AND node_id = ?")
            .run(JSON.stringify(redactedInput), runId, node.id);

          const result = await executeStepHandler({
            node,
            config: resolvedConfig,
            scope,
            run,
            signal: controller.signal,
            pushLog,
          });

          if (result && result.__waitingApproval) {
            pausedForApproval = true;
            const approvalId = `apr_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
            db.prepare(`
              INSERT INTO approvals (id, tenant_id, run_id, node_id, title, instructions, required_role, status, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
            `).run(
              approvalId,
              run.tenant_id,
              runId,
              node.id,
              result.title,
              result.instructions,
              result.requiredRole,
              nowIso()
            );
            pushLog("warn", `Aguardando aprovação humana (${approvalId}) — papel mínimo: ${result.requiredRole}`);
            db.prepare("UPDATE step_runs SET status = 'waiting_approval', logs_json = ? WHERE run_id = ? AND node_id = ?")
              .run(JSON.stringify(redactValue(logs, usedSecrets)), runId, node.id);
            state.set(node.id, { status: "waiting_approval", output: null, error: null });
            eventBus.publish(run.tenant_id, "approval.requested", {
              approvalId,
              runId,
              nodeId: node.id,
              title: result.title,
              requiredRole: result.requiredRole,
            });
            eventBus.publish(run.tenant_id, "step.status", { runId, nodeId: node.id, status: "waiting_approval" });
            return;
          }

          const durationMs = Date.now() - stepT0;
          const redactedOutput = redactValue(result ?? null, usedSecrets);
          pushLog("info", `Nó concluído com sucesso em ${durationMs} ms.`);
          db.prepare(`
            UPDATE step_runs
            SET status = 'succeeded', output_json = ?, logs_json = ?, finished_at = ?, duration_ms = ?
            WHERE run_id = ? AND node_id = ?
          `).run(JSON.stringify(redactedOutput), JSON.stringify(redactValue(logs, usedSecrets)), nowIso(), durationMs, runId, node.id);
          state.set(node.id, { status: "succeeded", output: redactedOutput, error: null });
          metrics.inc("aegis_steps_total", { type: node.type, status: "succeeded" });
          eventBus.publish(run.tenant_id, "step.status", { runId, nodeId: node.id, status: "succeeded", durationMs });
          return;
        } catch (err) {
          if (err?.message === "RUN_CANCELLED" || controller.signal.aborted) {
            throw new Error("RUN_CANCELLED");
          }
          lastErr = err;
          const cleanMsg = redactValue(err?.message || String(err), usedSecrets);
          pushLog("error", `Falha na tentativa ${attempt}: ${cleanMsg}`);

          if (attempt < maxAttempts) {
            const delay = Math.min(maxBackoffMs, Math.round(backoffMs * 2 ** (attempt - 1) + Math.random() * 60));
            pushLog("warn", `Agendando retry em ${delay} ms (backoff exponencial).`);
            db.prepare("UPDATE step_runs SET status = 'retrying', logs_json = ? WHERE run_id = ? AND node_id = ?")
              .run(JSON.stringify(redactValue(logs, usedSecrets)), runId, node.id);
            state.set(node.id, { status: "retrying", output: null, error: { message: cleanMsg } });
            eventBus.publish(run.tenant_id, "step.status", { runId, nodeId: node.id, status: "retrying", attempt, retryInMs: delay });
            await sleep(delay, controller.signal);
          }
        }
      }

      const durationMs = Date.now() - stepT0;
      const errObj = { message: redactValue(lastErr?.message || "Erro desconhecido", usedSecrets), code: lastErr?.code || "STEP_FAILED" };
      db.prepare(`
        UPDATE step_runs
        SET status = 'failed', error_json = ?, logs_json = ?, finished_at = ?, duration_ms = ?
        WHERE run_id = ? AND node_id = ?
      `).run(JSON.stringify(errObj), JSON.stringify(redactValue(logs, usedSecrets)), nowIso(), durationMs, runId, node.id);
      state.set(node.id, { status: "failed", output: null, error: errObj });
      metrics.inc("aegis_steps_total", { type: node.type, status: "failed" });
      eventBus.publish(run.tenant_id, "step.status", { runId, nodeId: node.id, status: "failed", durationMs, error: errObj.message });
      if (!failedNode) failedNode = { nodeId: node.id, error: errObj };
    };

    try {
      while (!controller.signal.aborted && !failedNode) {
        // Resolve any immediately skippable pending nodes
        let progressed = true;
        while (progressed) {
          progressed = false;
          for (const node of definition.nodes) {
            if (state.get(node.id)?.status !== "pending") continue;
            const depsDone = node.dependsOn.every((d) => ["succeeded", "skipped"].includes(state.get(d)?.status));
            if (!depsDone) continue;
            const skipReason = shouldSkipNode(node);
            if (skipReason) {
              markSkipped(node.id, skipReason);
              progressed = true;
            }
          }
        }

        // Launch all ready nodes up to maxConcurrency
        const runningPromises = [];
        for (const node of definition.nodes) {
          if (inFlight.size + runningPromises.length >= config.maxConcurrency) break;
          if (state.get(node.id)?.status !== "pending") continue;
          const depsDone = node.dependsOn.every((d) => ["succeeded", "skipped"].includes(state.get(d)?.status));
          if (!depsDone) continue;
          inFlight.add(node.id);
          const p = runSingleNode(node).finally(() => inFlight.delete(node.id));
          runningPromises.push(p);
        }

        if (runningPromises.length === 0) break;
        await Promise.all(runningPromises);
      }
    } catch (err) {
      if (err?.message !== "RUN_CANCELLED") throw err;
    }

    const finishedAt = nowIso();
    const durationMs = Date.now() - runStartMs;

    if (controller.signal.aborted) {
      db.prepare("UPDATE step_runs SET status = 'cancelled', finished_at = ? WHERE run_id = ? AND status IN ('pending','queued','running','retrying','waiting_approval')")
        .run(finishedAt, runId);
      db.prepare("UPDATE approvals SET status = 'cancelled', decided_at = ? WHERE run_id = ? AND status = 'pending'")
        .run(finishedAt, runId);
      db.prepare("UPDATE runs SET status = 'cancelled', finished_at = ?, duration_ms = ? WHERE id = ?")
        .run(finishedAt, durationMs, runId);
      metrics.inc("aegis_runs_total", { status: "cancelled" });
      eventBus.publish(run.tenant_id, "run.status", { runId, status: "cancelled", durationMs });
      return;
    }

    if (failedNode) {
      db.prepare("UPDATE step_runs SET status = 'skipped' WHERE run_id = ? AND status = 'pending'").run(runId);
      db.prepare("UPDATE runs SET status = 'failed', error_json = ?, finished_at = ?, duration_ms = ? WHERE id = ?")
        .run(JSON.stringify(failedNode), finishedAt, durationMs, runId);
      const dlqId = `dlq_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
      db.prepare(`
        INSERT INTO dlq_items (id, tenant_id, run_id, workflow_id, node_id, error_message, payload_json, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)
      `).run(dlqId, run.tenant_id, runId, run.workflow_id, failedNode.nodeId, failedNode.error.message, run.input_json, finishedAt);
      metrics.inc("aegis_runs_total", { status: "failed" });
      eventBus.publish(run.tenant_id, "run.status", { runId, status: "failed", durationMs, error: failedNode.error.message, dlqId });
      return;
    }

    const anyWaiting = [...state.values()].some((s) => s.status === "waiting_approval");
    if (pausedForApproval || anyWaiting) {
      db.prepare("UPDATE runs SET status = 'waiting_approval' WHERE id = ?").run(runId);
      eventBus.publish(run.tenant_id, "run.status", { runId, status: "waiting_approval" });
      return;
    }

    // Collect terminal node outputs
    const outputs = {};
    for (const node of definition.nodes) {
      const isTerminal = !definition.nodes.some((other) => other.dependsOn.includes(node.id));
      const st = state.get(node.id);
      if (isTerminal && st?.status === "succeeded") {
        outputs[node.id] = st.output;
      }
    }
    db.prepare("UPDATE runs SET status = 'succeeded', output_json = ?, finished_at = ?, duration_ms = ? WHERE id = ?")
      .run(JSON.stringify(outputs), finishedAt, durationMs, runId);
    metrics.inc("aegis_runs_total", { status: "succeeded" });
    eventBus.publish(run.tenant_id, "run.status", { runId, status: "succeeded", durationMs });
  }

  async function executeStepHandler({ node, config: cfg, scope, run, signal, pushLog }) {
    switch (node.type) {
      case "transform": {
        const expr = cfg.expression ?? cfg.code;
        return evaluateSandboxed(expr, scope, cfg.timeoutMs ?? 400);
      }

      case "condition": {
        const expr = cfg.expression ?? cfg.code;
        const matched = Boolean(evaluateSandboxed(expr, scope, cfg.timeoutMs ?? 400));
        pushLog("info", `Condição avaliada como: ${matched}`);
        return { matched };
      }

      case "delay": {
        const ms = Math.min(30000, Math.max(10, Number(cfg.ms ?? 250) || 250));
        pushLog("info", `Aguardando ${ms} ms...`);
        await sleep(ms, signal);
        return { waitedMs: ms };
      }

      case "crypto": {
        const op = String(cfg.operation || "sha256").toLowerCase();
        const data = String(cfg.data ?? "");
        if (op === "sha256") return { algorithm: op, digest: crypto.createHash("sha256").update(data).digest("hex") };
        if (op === "sha512") return { algorithm: op, digest: crypto.createHash("sha512").update(data).digest("hex") };
        if (op === "hmac-sha256") {
          const key = String(cfg.key || "");
          if (!key) throw new Error("Operação hmac-sha256 exige 'config.key'.");
          return { algorithm: op, digest: crypto.createHmac("sha256", key).update(data).digest("hex") };
        }
        if (op === "uuid") return { uuid: crypto.randomUUID() };
        if (op === "random-hex") {
          const bytes = Math.min(128, Math.max(4, Number(cfg.bytes ?? 16) || 16));
          return { hex: crypto.randomBytes(bytes).toString("hex") };
        }
        if (op === "base64-encode") return { value: Buffer.from(data, "utf8").toString("base64") };
        if (op === "base64-decode") return { value: Buffer.from(data, "base64").toString("utf8") };
        throw new Error(`Operação criptográfica não suportada: ${op}`);
      }

      case "kv": {
        const op = String(cfg.operation || "get").toLowerCase();
        const key = String(cfg.key || "").trim();
        if (!key) throw new Error("Step kv exige 'config.key'.");
        if (op === "get") {
          const row = db.prepare("SELECT value_json, updated_at FROM kv_store WHERE tenant_id = ? AND key = ?").get(run.tenant_id, key);
          return row ? { found: true, key, value: JSON.parse(row.value_json), updatedAt: row.updated_at } : { found: false, key, value: null };
        }
        if (op === "set") {
          const ts = nowIso();
          db.prepare(`
            INSERT INTO kv_store (tenant_id, key, value_json, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
          `).run(run.tenant_id, key, JSON.stringify(cfg.value ?? null), ts);
          return { ok: true, key, updatedAt: ts };
        }
        if (op === "delete") {
          const r = db.prepare("DELETE FROM kv_store WHERE tenant_id = ? AND key = ?").run(run.tenant_id, key);
          return { ok: true, key, deleted: r.changes > 0 };
        }
        throw new Error(`Operação KV inválida: ${op}`);
      }

      case "notify": {
        const channel = String(cfg.channel || "alerts").slice(0, 60);
        const severity = String(cfg.severity || "info").slice(0, 20);
        const message = String(cfg.message || "Notificação do workflow");
        const id = `msg_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
        const ts = nowIso();
        const body = { severity, message, data: cfg.data ?? null, runId: run.id, nodeId: node.id };
        db.prepare(`
          INSERT INTO webhook_inbox (id, tenant_id, channel, method, headers_json, body_json, received_at)
          VALUES (?, ?, ?, 'NOTIFY', '{}', ?, ?)
        `).run(id, run.tenant_id, channel, JSON.stringify(body), ts);
        eventBus.publish(run.tenant_id, "workflow.notification", { id, channel, severity, message, runId: run.id, ts });
        pushLog("info", `Notificação enviada para #${channel} [${severity}]: ${message}`);
        return { delivered: true, id, channel, severity, ts };
      }

      case "approval": {
        return {
          __waitingApproval: true,
          title: String(cfg.title || `Aprovação necessária: ${node.name}`).slice(0, 140),
          instructions: String(cfg.instructions || "Revise os dados dos passos anteriores antes de aprovar.").slice(0, 1000),
          requiredRole: ["operator", "admin", "owner"].includes(cfg.requiredRole) ? cfg.requiredRole : "operator",
        };
      }

      case "http": {
        let rawUrl = String(cfg.url || "").trim();
        if (!rawUrl) throw new Error("Step http exige 'config.url'.");
        const port = getServerPort?.();
        if (rawUrl.startsWith("sandbox://") && port) {
          const subpath = rawUrl.slice("sandbox://".length).replace(/^\/+/, "");
          rawUrl = `http://127.0.0.1:${port}/api/v1/sandbox/${subpath}`;
        }
        const ssrf = validateOutboundUrl(rawUrl, {
          allowLoopbackSandbox: config.allowLoopbackSandbox,
          sandboxPort: port,
          allowlist: config.httpAllowlist,
        });
        if (!ssrf.ok) {
          const e = new Error(ssrf.reason);
          e.code = "SSRF_BLOCKED";
          throw e;
        }

        const cbKey = cfg.circuitKey || `${ssrf.url.host}${ssrf.url.pathname.split("/").slice(0, 4).join("/")}`;
        const cbCheck = circuitBreakers.canRequest(cbKey);
        if (!cbCheck.allowed) {
          const e = new Error(`Circuit breaker ABERTO para '${cbKey}'. Tente novamente em ${cbCheck.retryInMs} ms.`);
          e.code = "CIRCUIT_OPEN";
          throw e;
        }

        const method = String(cfg.method || "GET").toUpperCase();
        const headers = { "user-agent": `AegisCore/${config.version}`, "x-aegis-run-id": run.id };
        if (cfg.headers && typeof cfg.headers === "object") {
          for (const [k, v] of Object.entries(cfg.headers)) {
            if (v !== undefined && v !== null) headers[k.toLowerCase()] = String(v);
          }
        }
        if (ssrf.isSandbox) {
          headers["x-aegis-internal-tenant"] = run.tenant_id;
          if (internalSandboxToken) headers["x-aegis-internal-token"] = internalSandboxToken;
        }
        let body;
        if (cfg.body !== undefined && !["GET", "HEAD"].includes(method)) {
          body = typeof cfg.body === "string" ? cfg.body : JSON.stringify(cfg.body);
          if (!headers["content-type"]) headers["content-type"] = "application/json";
        }

        const timeoutMs = node.timeoutMs ?? config.stepTimeoutMs;
        const reqCtrl = new AbortController();
        const timer = setTimeout(() => reqCtrl.abort(), timeoutMs);
        const onParentAbort = () => reqCtrl.abort();
        signal.addEventListener("abort", onParentAbort, { once: true });

        try {
          pushLog("info", `HTTP ${method} ${ssrf.url.origin}${ssrf.url.pathname} (CB: ${cbCheck.state})`);
          const res = await fetch(ssrf.url.toString(), { method, headers, body, signal: reqCtrl.signal });
          const text = await res.text();
          let parsedBody = text;
          try {
            parsedBody = text ? JSON.parse(text) : null;
          } catch {
            parsedBody = text.slice(0, 8192);
          }
          if (!res.ok) {
            circuitBreakers.onFailure(cbKey, `HTTP ${res.status}`);
            throw new Error(`HTTP ${res.status} de ${ssrf.url.host}: ${typeof parsedBody === "string" ? parsedBody.slice(0, 200) : JSON.stringify(parsedBody).slice(0, 200)}`);
          }
          circuitBreakers.onSuccess(cbKey);
          return { status: res.status, ok: true, body: parsedBody };
        } catch (err) {
          if (signal.aborted) throw new Error("RUN_CANCELLED");
          if (reqCtrl.signal.aborted) {
            circuitBreakers.onFailure(cbKey, "TIMEOUT");
            throw new Error(`Timeout HTTP após ${timeoutMs} ms.`);
          }
          if (!String(err.message).startsWith("HTTP ")) {
            circuitBreakers.onFailure(cbKey, err.message);
          }
          throw err;
        } finally {
          clearTimeout(timer);
          signal.removeEventListener("abort", onParentAbort);
        }
      }

      default:
        throw new Error(`Tipo de nó desconhecido: ${node.type}`);
    }
  }

  function decideApproval({ tenantId, approvalId, decision, comment = "", actor }) {
    if (!["approved", "rejected"].includes(decision)) {
      throw Errors.badRequest("Decisão deve ser 'approved' ou 'rejected'.");
    }
    const apr = db.prepare("SELECT * FROM approvals WHERE id = ? AND tenant_id = ?").get(approvalId, tenantId);
    if (!apr) throw Errors.notFound("Solicitação de aprovação não encontrada.");
    if (apr.status !== "pending") throw Errors.conflict(`Aprovação já finalizada (${apr.status}).`);

    const ts = nowIso();
    const stepRow = db.prepare("SELECT started_at, logs_json FROM step_runs WHERE run_id = ? AND node_id = ?").get(apr.run_id, apr.node_id);
    const logs = JSON.parse(stepRow?.logs_json || "[]");
    const durationMs = stepRow?.started_at ? Math.max(0, Date.now() - new Date(stepRow.started_at).getTime()) : 0;

    transaction(db, () => {
      db.prepare(`
        UPDATE approvals SET status = ?, decision_by = ?, decision_comment = ?, decided_at = ?
        WHERE id = ?
      `).run(decision, actor.label, String(comment || "").slice(0, 500), ts, approvalId);

      if (decision === "approved") {
        logs.push({ ts, level: "info", msg: `Aprovado por ${actor.label}${comment ? `: ${comment}` : ""}` });
        db.prepare(`
          UPDATE step_runs SET status = 'succeeded', output_json = ?, logs_json = ?, finished_at = ?, duration_ms = ?
          WHERE run_id = ? AND node_id = ?
        `).run(JSON.stringify({ decision: "approved", by: actor.label, comment, at: ts }), JSON.stringify(logs), ts, durationMs, apr.run_id, apr.node_id);
      } else {
        const errObj = { code: "APPROVAL_REJECTED", message: `Rejeitado por ${actor.label}${comment ? `: ${comment}` : ""}` };
        logs.push({ ts, level: "error", msg: errObj.message });
        db.prepare(`
          UPDATE step_runs SET status = 'failed', error_json = ?, logs_json = ?, finished_at = ?, duration_ms = ?
          WHERE run_id = ? AND node_id = ?
        `).run(JSON.stringify(errObj), JSON.stringify(logs), ts, durationMs, apr.run_id, apr.node_id);
        db.prepare("UPDATE step_runs SET status = 'skipped' WHERE run_id = ? AND status = 'pending'").run(apr.run_id);
        const runRow = db.prepare("SELECT started_at FROM runs WHERE id = ?").get(apr.run_id);
        const runDur = runRow?.started_at ? Math.max(0, Date.now() - new Date(runRow.started_at).getTime()) : 0;
        db.prepare("UPDATE runs SET status = 'failed', error_json = ?, finished_at = ?, duration_ms = ? WHERE id = ?")
          .run(JSON.stringify({ nodeId: apr.node_id, error: errObj }), ts, runDur, apr.run_id);
        metrics.inc("aegis_runs_total", { status: "failed" });
      }
    });

    audit.record({
      tenantId,
      actorId: actor.id,
      actorLabel: actor.label,
      action: `approval.${decision}`,
      resourceType: "approval",
      resourceId: approvalId,
      payload: { runId: apr.run_id, nodeId: apr.node_id, comment },
    });

    eventBus.publish(tenantId, "approval.decided", { approvalId, runId: apr.run_id, nodeId: apr.node_id, decision, by: actor.label });
    if (decision === "approved") {
      eventBus.publish(tenantId, "step.status", { runId: apr.run_id, nodeId: apr.node_id, status: "succeeded" });
      scheduleExecution(apr.run_id);
    } else {
      eventBus.publish(tenantId, "run.status", { runId: apr.run_id, status: "failed" });
    }

    return db.prepare("SELECT * FROM approvals WHERE id = ?").get(approvalId);
  }

  function cancelRun(tenantId, runId, actor) {
    const run = db.prepare("SELECT * FROM runs WHERE id = ? AND tenant_id = ?").get(runId, tenantId);
    if (!run) throw Errors.notFound("Execução não encontrada.");
    if (["succeeded", "failed", "cancelled"].includes(run.status)) {
      throw Errors.conflict(`Execução já está finalizada (${run.status}).`);
    }
    const ctrl = activeControllers.get(runId);
    if (ctrl) {
      ctrl.abort();
    } else {
      const ts = nowIso();
      db.prepare("UPDATE step_runs SET status = 'cancelled', finished_at = ? WHERE run_id = ? AND status IN ('pending','queued','running','retrying','waiting_approval')").run(ts, runId);
      db.prepare("UPDATE approvals SET status = 'cancelled', decided_at = ? WHERE run_id = ? AND status = 'pending'").run(ts, runId);
      db.prepare("UPDATE runs SET status = 'cancelled', finished_at = ? WHERE id = ?").run(ts, runId);
      eventBus.publish(tenantId, "run.status", { runId, status: "cancelled" });
    }
    audit.record({
      tenantId,
      actorId: actor.id,
      actorLabel: actor.label,
      action: "run.cancelled",
      resourceType: "run",
      resourceId: runId,
      payload: { previousStatus: run.status },
    });
    return getRunDetail(tenantId, runId);
  }

  function replayRun(tenantId, runId, actor, { fromNode = null } = {}) {
    const run = db.prepare("SELECT * FROM runs WHERE id = ? AND tenant_id = ?").get(runId, tenantId);
    if (!run) throw Errors.notFound("Execução não encontrada.");
    if (["queued", "running"].includes(run.status)) {
      throw Errors.conflict("Não é possível fazer replay de uma execução em andamento.");
    }
    const wfVer = db
      .prepare("SELECT definition_json FROM workflow_versions WHERE workflow_id = ? AND version = ?")
      .get(run.workflow_id, run.workflow_version);
    const definition = JSON.parse(wfVer.definition_json);
    const steps = db.prepare("SELECT * FROM step_runs WHERE run_id = ?").all(runId);

    const seeds = fromNode
      ? [fromNode]
      : steps.filter((s) => ["failed", "cancelled"].includes(s.status)).map((s) => s.node_id);

    const rerunSet = seeds.length > 0 ? getDownstreamSet(definition, seeds) : new Set(definition.nodes.map((n) => n.id));
    const seedSteps = new Map();
    for (const s of steps) {
      if (!rerunSet.has(s.node_id) && s.status === "succeeded") {
        seedSteps.set(s.node_id, { ...s });
      }
    }

    return startRun({
      tenantId,
      workflowId: run.workflow_id,
      version: run.workflow_version,
      input: JSON.parse(run.input_json || "{}"),
      triggerType: "replay",
      triggerRef: runId,
      actor,
      parentRunId: runId,
      seedSteps,
    });
  }

  function getRunDetail(tenantId, runId) {
    const run = db
      .prepare(`
        SELECT r.*, w.name AS workflow_name, w.slug AS workflow_slug
        FROM runs r JOIN workflows w ON w.id = r.workflow_id
        WHERE r.id = ? AND r.tenant_id = ?
      `)
      .get(runId, tenantId);
    if (!run) return null;
    const steps = db
      .prepare("SELECT * FROM step_runs WHERE run_id = ? ORDER BY rowid ASC")
      .all(runId)
      .map((s) => ({
        id: s.id,
        nodeId: s.node_id,
        nodeName: s.node_name,
        nodeType: s.node_type,
        status: s.status,
        attempt: s.attempt,
        maxAttempts: s.max_attempts,
        input: s.input_json ? JSON.parse(s.input_json) : null,
        output: s.output_json ? JSON.parse(s.output_json) : null,
        error: s.error_json ? JSON.parse(s.error_json) : null,
        logs: JSON.parse(s.logs_json || "[]"),
        startedAt: s.started_at,
        finishedAt: s.finished_at,
        durationMs: s.duration_ms,
      }));
    const wfVer = db
      .prepare("SELECT definition_json FROM workflow_versions WHERE workflow_id = ? AND version = ?")
      .get(run.workflow_id, run.workflow_version);
    const approvals = db
      .prepare("SELECT * FROM approvals WHERE run_id = ? ORDER BY created_at DESC")
      .all(runId)
      .map((a) => ({ ...a }));

    return {
      id: run.id,
      tenantId: run.tenant_id,
      workflowId: run.workflow_id,
      workflowName: run.workflow_name,
      workflowSlug: run.workflow_slug,
      workflowVersion: run.workflow_version,
      status: run.status,
      triggerType: run.trigger_type,
      triggerRef: run.trigger_ref,
      triggeredBy: run.triggered_by,
      input: JSON.parse(run.input_json || "{}"),
      output: run.output_json ? JSON.parse(run.output_json) : null,
      error: run.error_json ? JSON.parse(run.error_json) : null,
      parentRunId: run.parent_run_id,
      startedAt: run.started_at,
      finishedAt: run.finished_at,
      durationMs: run.duration_ms,
      createdAt: run.created_at,
      definition: wfVer ? JSON.parse(wfVer.definition_json) : null,
      steps,
      approvals,
    };
  }

  async function waitForIdle(timeoutMs = 5000) {
    if (activePromises.size === 0) return;
    await Promise.race([
      Promise.allSettled([...activePromises]),
      new Promise((r) => setTimeout(r, timeoutMs)),
    ]);
  }

  async function shutdown() {
    for (const ctrl of activeControllers.values()) ctrl.abort();
    await waitForIdle(3000);
  }

  return {
    startRun,
    scheduleExecution,
    decideApproval,
    cancelRun,
    replayRun,
    getRunDetail,
    waitForIdle,
    shutdown,
    activeCount: () => activeControllers.size,
  };
}
