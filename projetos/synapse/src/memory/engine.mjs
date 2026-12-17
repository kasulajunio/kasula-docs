import crypto from "node:crypto";
import { nowIso, tx } from "../db/database.mjs";
import { estimateTokens } from "../crypto.mjs";
import { blobToVec, cosineSimilarity, embedText, extractTriples, tokenize, vecToBlob } from "./nlp.mjs";

const K1 = 1.5;
const B = 0.75;
const RRF_K = 40;

export function createMemoryEngine(db) {
  function upsertEntity(name, kind = "concept", description = "") {
    const clean = String(name || "").trim().slice(0, 64);
    if (!clean) return null;
    const existing = db.prepare("SELECT * FROM kg_entities WHERE lower(name) = lower(?)").get(clean);
    if (existing) {
      db.prepare("UPDATE kg_entities SET weight = weight + 0.15 WHERE id = ?").run(existing.id);
      return { ...existing };
    }
    const id = `ent_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    db.prepare("INSERT INTO kg_entities (id, name, kind, description, weight, created_at) VALUES (?, ?, ?, ?, 1.0, ?)").run(
      id,
      clean,
      kind,
      description.slice(0, 240),
      nowIso()
    );
    return { id, name: clean, kind, description, weight: 1.0 };
  }

  function addRelation({ source, target, relation, sourceKind = "concept", targetKind = "concept", memoryId = null }) {
    const s = upsertEntity(source, sourceKind);
    const t = upsertEntity(target, targetKind);
    if (!s || !t || s.id === t.id) return null;
    const rel = String(relation || "related_to").trim().toLowerCase().replace(/\s+/g, "_").slice(0, 40);
    const existing = db
      .prepare("SELECT id FROM kg_relations WHERE source_id = ? AND target_id = ? AND relation = ?")
      .get(s.id, t.id, rel);
    if (existing) {
      db.prepare("UPDATE kg_relations SET weight = weight + 0.25 WHERE id = ?").run(existing.id);
      return { id: existing.id, source: s.name, relation: rel, target: t.name };
    }
    const id = `rel_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    db.prepare("INSERT INTO kg_relations (id, source_id, target_id, relation, weight, memory_id, created_at) VALUES (?, ?, ?, ?, 1.0, ?, ?)").run(
      id,
      s.id,
      t.id,
      rel,
      memoryId,
      nowIso()
    );
    return { id, source: s.name, relation: rel, target: t.name };
  }

  function store({ namespace = "global", tier = "semantic", title = "", content, tags = [], source = "user", importance = 0.65, autoGraph = true }) {
    const cleanContent = String(content || "").trim();
    if (!cleanContent) throw new Error("Conteúdo da memória não pode ser vazio.");
    const safeTier = ["episodic", "semantic", "procedural"].includes(tier) ? tier : "semantic";
    const safeImp = Math.min(1, Math.max(0.05, Number(importance) || 0.65));
    const safeTitle = String(title || cleanContent.slice(0, 64)).trim().slice(0, 120);
    const safeTags = Array.isArray(tags) ? tags.map((t) => String(t).trim().toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 12) : [];

    const combined = `${safeTitle} ${cleanContent} ${safeTags.join(" ")}`;
    const tokens = tokenize(combined);
    const tfMap = new Map();
    for (const t of tokens) tfMap.set(t, (tfMap.get(t) || 0) + 1);
    const vec = embedText(combined);
    const id = `mem_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const ts = nowIso();
    const tokenCount = estimateTokens(cleanContent);

    let triplesAdded = 0;
    tx(db, () => {
      db.prepare(`
        INSERT INTO memories (id, namespace, tier, title, content, tags_json, source, importance, token_count, embedding, access_count, last_accessed_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(id, namespace, safeTier, safeTitle, cleanContent, JSON.stringify(safeTags), source, safeImp, tokenCount, vecToBlob(vec), ts, ts);

      const insTerm = db.prepare("INSERT INTO memory_terms (memory_id, term, tf) VALUES (?, ?, ?)");
      for (const [term, tf] of tfMap) insTerm.run(id, term, tf);

      if (autoGraph) {
        for (const tr of extractTriples(`${safeTitle}. ${cleanContent}`)) {
          if (addRelation({ ...tr, memoryId: id })) triplesAdded += 1;
        }
      }
    });

    return { id, namespace, tier: safeTier, title: safeTitle, content: cleanContent, tags: safeTags, importance: safeImp, tokenCount, triplesAdded, createdAt: ts };
  }

  /**
   * Hybrid retrieval: Okapi BM25 + Cosine Similarity fused via Reciprocal Rank Fusion (RRF),
   * weighted by Ebbinghaus recency decay and importance score.
   */
  function search({ query, namespace = "global", tier = "", limit = 6 } = {}) {
    const q = String(query || "").trim();
    const topK = Math.min(30, Math.max(1, Number(limit) || 6));
    const where = ["namespace = ?"];
    const params = [namespace];
    if (tier) {
      where.push("tier = ?");
      params.push(tier);
    }
    const docs = db.prepare(`SELECT * FROM memories WHERE ${where.join(" AND ")}`).all(...params);
    if (docs.length === 0) return [];
    if (!q) {
      return docs
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, topK)
        .map((d) => formatMemory(d, { bm25: 0, cosine: 0, recency: 1, rrf: 0 }));
    }

    const N = docs.length;
    const avgdl = docs.reduce((acc, d) => acc + Math.max(1, Number(d.token_count)), 0) / N;
    const qTerms = [...new Set(tokenize(q))];
    const qVec = embedText(q);

    // Document frequency & BM25 per candidate
    const bm25Scores = new Map();
    if (qTerms.length > 0) {
      const placeholders = qTerms.map(() => "?").join(",");
      const termRows = db.prepare(`SELECT memory_id, term, tf FROM memory_terms WHERE term IN (${placeholders})`).all(...qTerms);
      const docIds = new Set(docs.map((d) => d.id));
      const df = new Map();
      const postings = new Map();
      for (const r of termRows) {
        if (!docIds.has(r.memory_id)) continue;
        df.set(r.term, (df.get(r.term) || 0) + 1);
        if (!postings.has(r.memory_id)) postings.set(r.memory_id, []);
        postings.get(r.memory_id).push(r);
      }
      for (const d of docs) {
        const dl = Math.max(1, Number(d.token_count));
        let score = 0;
        for (const p of postings.get(d.id) || []) {
          const nq = df.get(p.term) || 0;
          const idf = Math.log(1 + (N - nq + 0.5) / (nq + 0.5));
          const tf = Number(p.tf);
          score += idf * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (dl / avgdl))));
        }
        bm25Scores.set(d.id, score);
      }
    }

    const cosScores = new Map();
    for (const d of docs) {
      const cos = cosineSimilarity(qVec, blobToVec(d.embedding));
      cosScores.set(d.id, Math.max(0, cos));
    }

    // Ranks for RRF
    const byBm25 = [...docs].sort((a, b) => (bm25Scores.get(b.id) || 0) - (bm25Scores.get(a.id) || 0));
    const byCos = [...docs].sort((a, b) => (cosScores.get(b.id) || 0) - (cosScores.get(a.id) || 0));
    const bm25Rank = new Map(byBm25.map((d, i) => [d.id, i + 1]));
    const cosRank = new Map(byCos.map((d, i) => [d.id, i + 1]));

    const nowMs = Date.now();
    const maxBm25 = Math.max(0.0001, ...bm25Scores.values());

    const ranked = docs.map((d) => {
      const rawBm25 = bm25Scores.get(d.id) || 0;
      const cos = cosScores.get(d.id) || 0;
      const ageDays = Math.max(0, (nowMs - new Date(d.last_accessed_at).getTime()) / 86400_000);
      // Ebbinghaus decay curve (slower decay for higher importance & repeated access)
      const stability = 14 * (0.5 + Number(d.importance)) * (1 + Math.log1p(Number(d.access_count)) * 0.4);
      const recency = Math.exp(-ageDays / stability);
      const rrfBase = (rawBm25 > 0 ? 1 / (RRF_K + bm25Rank.get(d.id)) : 0) + (cos > 0.04 ? 1 / (RRF_K + cosRank.get(d.id)) : 0);
      const finalScore = rrfBase * (0.68 + 0.17 * recency + 0.15 * Number(d.importance));
      return {
        doc: d,
        rawBm25,
        scores: {
          bm25: Math.round((rawBm25 / maxBm25) * 1000) / 1000,
          bm25Raw: Math.round(rawBm25 * 1000) / 1000,
          cosine: Math.round(cos * 1000) / 1000,
          recency: Math.round(recency * 1000) / 1000,
          rrf: Math.round(finalScore * 10000) / 10000,
        },
        finalScore,
      };
    });

    const hits = ranked
      .filter((r) => r.rawBm25 > 0 || r.scores.cosine >= 0.08)
      .sort((a, b) => b.finalScore - a.finalScore)
      .slice(0, topK);

    // Bump access statistics
    const ts = nowIso();
    const bump = db.prepare("UPDATE memories SET access_count = access_count + 1, last_accessed_at = ? WHERE id = ?");
    for (const h of hits) bump.run(ts, h.doc.id);

    return hits.map((h) => formatMemory(h.doc, h.scores));
  }

  function list({ namespace = "global", tier = "", limit = 100 } = {}) {
    const where = ["namespace = ?"];
    const params = [namespace];
    if (tier) {
      where.push("tier = ?");
      params.push(tier);
    }
    return db
      .prepare(`SELECT * FROM memories WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, Math.min(300, Number(limit) || 100))
      .map((d) => formatMemory(d));
  }

  function remove(id) {
    return db.prepare("DELETE FROM memories WHERE id = ?").run(id).changes > 0;
  }

  /**
   * Deduplicates near-identical memories (cosine >= 0.94) and promotes high-access
   * episodic memories (access_count >= 2) into semantic tier.
   */
  function consolidate(namespace = "global") {
    const docs = db.prepare("SELECT * FROM memories WHERE namespace = ? ORDER BY importance DESC, created_at ASC").all(namespace);
    const vecs = docs.map((d) => ({ id: d.id, norm: String(d.content || "").trim().toLowerCase(), vec: blobToVec(d.embedding) }));
    const toDelete = new Set();
    for (let i = 0; i < vecs.length; i++) {
      if (toDelete.has(vecs[i].id)) continue;
      for (let j = i + 1; j < vecs.length; j++) {
        if (toDelete.has(vecs[j].id)) continue;
        if (vecs[i].norm === vecs[j].norm || cosineSimilarity(vecs[i].vec, vecs[j].vec) >= 0.92) {
          toDelete.add(vecs[j].id);
        }
      }
    }
    let promoted = 0;
    tx(db, () => {
      for (const id of toDelete) db.prepare("DELETE FROM memories WHERE id = ?").run(id);
      const r = db
        .prepare("UPDATE memories SET tier = 'semantic', importance = MIN(1.0, importance + 0.1) WHERE namespace = ? AND tier = 'episodic' AND access_count >= 2")
        .run(namespace);
      promoted = Number(r.changes);
    });
    return { deduplicated: toDelete.size, promotedToSemantic: promoted, remaining: docs.length - toDelete.size };
  }

  function getGraph() {
    const nodes = db.prepare("SELECT id, name, kind, description, weight FROM kg_entities ORDER BY weight DESC LIMIT 80").all().map((n) => ({ ...n }));
    const ids = new Set(nodes.map((n) => n.id));
    const edges = db
      .prepare("SELECT id, source_id, target_id, relation, weight, memory_id FROM kg_relations")
      .all()
      .filter((e) => ids.has(e.source_id) && ids.has(e.target_id))
      .map((e) => ({ id: e.id, source: e.source_id, target: e.target_id, relation: e.relation, weight: e.weight, memoryId: e.memory_id }));
    return { nodes, edges };
  }

  function queryGraph(entityQuery, maxDepth = 2) {
    const q = `%${String(entityQuery || "").trim()}%`;
    const seeds = db.prepare("SELECT * FROM kg_entities WHERE name LIKE ? ORDER BY weight DESC LIMIT 3").all(q);
    if (seeds.length === 0) return { found: false, seeds: [], nodes: [], edges: [] };
    const visited = new Map(seeds.map((s) => [s.id, { ...s, depth: 0 }]));
    const collectedEdges = new Map();
    const queue = seeds.map((s) => ({ id: s.id, depth: 0 }));

    while (queue.length > 0) {
      const { id, depth } = queue.shift();
      if (depth >= maxDepth) continue;
      const rels = db.prepare("SELECT * FROM kg_relations WHERE source_id = ? OR target_id = ?").all(id, id);
      for (const r of rels) {
        collectedEdges.set(r.id, { id: r.id, source: r.source_id, target: r.target_id, relation: r.relation, weight: r.weight });
        const otherId = r.source_id === id ? r.target_id : r.source_id;
        if (!visited.has(otherId)) {
          const other = db.prepare("SELECT * FROM kg_entities WHERE id = ?").get(otherId);
          if (other) {
            visited.set(otherId, { ...other, depth: depth + 1 });
            queue.push({ id: otherId, depth: depth + 1 });
          }
        }
      }
    }
    return {
      found: true,
      seeds: seeds.map((s) => s.name),
      nodes: [...visited.values()],
      edges: [...collectedEdges.values()],
    };
  }

  function formatMemory(d, scores = null) {
    return {
      id: d.id,
      namespace: d.namespace,
      tier: d.tier,
      title: d.title,
      content: d.content,
      tags: JSON.parse(d.tags_json || "[]"),
      source: d.source,
      importance: Number(d.importance),
      tokenCount: Number(d.token_count),
      accessCount: Number(d.access_count),
      lastAccessedAt: d.last_accessed_at,
      createdAt: d.created_at,
      ...(scores ? { scores } : {}),
    };
  }

  return { store, search, list, remove, consolidate, upsertEntity, addRelation, getGraph, queryGraph };
}
