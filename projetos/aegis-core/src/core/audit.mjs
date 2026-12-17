import crypto from "node:crypto";
import { transaction, nowIso } from "../db/database.mjs";

export const GENESIS_HASH = "0".repeat(64);

function canonicalHash(prevHash, seq, createdAt, tenantId, actorId, action, resourceType, resourceId, payloadJson) {
  const material = [prevHash, String(seq), createdAt, tenantId, actorId, action, resourceType, resourceId, payloadJson].join("|");
  return crypto.createHash("sha256").update(material, "utf8").digest("hex");
}

export function createAuditLedger(db, metrics, eventBus) {
  const stmtLast = db.prepare("SELECT seq, entry_hash FROM audit_log ORDER BY seq DESC LIMIT 1");
  const stmtInsert = db.prepare(`
    INSERT INTO audit_log
      (seq, id, tenant_id, actor_id, actor_label, action, resource_type, resource_id, ip, request_id, payload_json, prev_hash, entry_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function record({ tenantId, actorId, actorLabel, action, resourceType, resourceId, ip = "", requestId = "", payload = {} }) {
    const createdAt = nowIso();
    const id = `aud_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const payloadJson = JSON.stringify(payload ?? {});

    const entry = transaction(db, () => {
      const prev = stmtLast.get();
      const seq = prev ? Number(prev.seq) + 1 : 1;
      const prevHash = prev ? prev.entry_hash : GENESIS_HASH;
      const entryHash = canonicalHash(prevHash, seq, createdAt, tenantId, actorId, action, resourceType, resourceId, payloadJson);
      stmtInsert.run(seq, id, tenantId, actorId, actorLabel, action, resourceType, resourceId, ip, requestId, payloadJson, prevHash, entryHash, createdAt);
      return { seq, id, tenantId, actorId, actorLabel, action, resourceType, resourceId, ip, requestId, payload, prevHash, entryHash, createdAt };
    });

    metrics?.inc("aegis_audit_entries_total", { action });
    if (tenantId && tenantId !== "system") {
      eventBus?.publish(tenantId, "audit.recorded", {
        seq: entry.seq,
        action: entry.action,
        actorLabel: entry.actorLabel,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        createdAt: entry.createdAt,
        entryHash: entry.entryHash.slice(0, 12),
      });
    }
    return entry;
  }

  function verifyChain() {
    const t0 = performance.now();
    const rows = db.prepare("SELECT * FROM audit_log ORDER BY seq ASC").all();
    let expectedPrev = GENESIS_HASH;
    let expectedSeq = 1;

    for (const row of rows) {
      const seq = Number(row.seq);
      if (seq !== expectedSeq) {
        return {
          valid: false,
          checked: expectedSeq - 1,
          total: rows.length,
          brokenAtSeq: seq,
          reason: `Lacuna de sequência detectada: esperado #${expectedSeq}, encontrado #${seq}.`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        };
      }
      if (row.prev_hash !== expectedPrev) {
        return {
          valid: false,
          checked: seq,
          total: rows.length,
          brokenAtSeq: seq,
          reason: `Encadeamento quebrado no bloco #${seq}: prev_hash não corresponde ao bloco anterior.`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        };
      }
      const recomputed = canonicalHash(
        row.prev_hash,
        seq,
        row.created_at,
        row.tenant_id,
        row.actor_id,
        row.action,
        row.resource_type,
        row.resource_id,
        row.payload_json
      );
      if (recomputed !== row.entry_hash) {
        return {
          valid: false,
          checked: seq,
          total: rows.length,
          brokenAtSeq: seq,
          reason: `Adulteração detectada no bloco #${seq}: digest SHA-256 divergente.`,
          durationMs: Math.round((performance.now() - t0) * 100) / 100,
        };
      }
      expectedPrev = row.entry_hash;
      expectedSeq += 1;
    }

    return {
      valid: true,
      checked: rows.length,
      total: rows.length,
      headHash: expectedPrev,
      headSeq: rows.length,
      algorithm: "SHA-256-CHAIN",
      durationMs: Math.round((performance.now() - t0) * 100) / 100,
    };
  }

  function list(tenantId, { limit = 100, offset = 0, action = "", q = "" } = {}) {
    const clauses = ["tenant_id = ?"];
    const params = [tenantId];
    if (action) {
      clauses.push("action = ?");
      params.push(action);
    }
    if (q) {
      clauses.push("(actor_label LIKE ? OR resource_id LIKE ? OR action LIKE ? OR payload_json LIKE ?)");
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 100));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const total = db.prepare(`SELECT COUNT(*) AS c FROM audit_log WHERE ${clauses.join(" AND ")}`).get(...params).c;
    const items = db
      .prepare(`SELECT * FROM audit_log WHERE ${clauses.join(" AND ")} ORDER BY seq DESC LIMIT ? OFFSET ?`)
      .all(...params, safeLimit, safeOffset)
      .map(formatAuditRow);
    return { total: Number(total), items };
  }

  function formatAuditRow(r) {
    return {
      seq: Number(r.seq),
      id: r.id,
      tenantId: r.tenant_id,
      actorId: r.actor_id,
      actorLabel: r.actor_label,
      action: r.action,
      resourceType: r.resource_type,
      resourceId: r.resource_id,
      ip: r.ip,
      requestId: r.request_id,
      payload: JSON.parse(r.payload_json || "{}"),
      prevHash: r.prev_hash,
      entryHash: r.entry_hash,
      createdAt: r.created_at,
    };
  }

  return { record, verifyChain, list };
}
