import assert from "node:assert/strict";
import test from "node:test";
import { migrate, openDatabase } from "../src/db/database.mjs";
import { createMemoryEngine } from "../src/memory/engine.mjs";
import { cosineSimilarity, embedText, extractTriples } from "../src/memory/nlp.mjs";

test("embedText produces normalized 256-dim vectors with semantic proximity", () => {
  const a = embedText("AES-256-GCM encryption and SQLite WAL database");
  const b = embedText("SQLite WAL encrypted with AES-256-GCM envelope");
  const c = embedText("Banana smoothie recipe with fresh strawberries");
  assert.equal(a.length, 256);
  const norm = Math.sqrt(a.reduce((s, v) => s + v * v, 0));
  assert.ok(Math.abs(norm - 1) < 1e-4);
  assert.ok(cosineSimilarity(a, b) > cosineSimilarity(a, c) + 0.25);
});

test("extractTriples parses subject-relation-object statements", () => {
  const triples = extractTriples("Synapse uses SQLite WAL. Synapse integrates with Aegis Core.");
  assert.ok(triples.some((t) => t.source === "Synapse" && t.relation === "uses" && t.target === "SQLite WAL"));
  assert.ok(triples.some((t) => t.source === "Synapse" && t.relation === "integrates_with" && t.target === "Aegis Core"));
});

test("hybrid BM25 + vector + RRF memory search, graph BFS, and consolidation", () => {
  const db = openDatabase(":memory:");
  migrate(db);
  const mem = createMemoryEngine(db);

  mem.store({ title: "Crypto Policy", content: "Aegis Core uses AES-256-GCM envelope encryption for every secret.", tier: "semantic", tags: ["security"] });
  mem.store({ title: "Duplicate Crypto", content: "Aegis Core uses AES-256-GCM envelope encryption for every secret.", tier: "episodic", tags: ["security"] });
  mem.store({ title: "Lunch Note", content: "Ordered coffee and cheese bread at the downtown bakery.", tier: "episodic" });

  const hits = mem.search({ query: "criptografia AES-256-GCM envelope", limit: 3 });
  assert.ok(hits.length >= 1);
  assert.match(hits[0].content, /AES-256-GCM/);
  assert.ok(hits[0].scores.rrf > 0);
  assert.ok(hits[0].scores.cosine > 0);

  // Knowledge graph BFS
  mem.addRelation({ source: "Synapse", relation: "orchestrates", target: "Aegis Core" });
  const bfs = mem.queryGraph("Synapse", 2);
  assert.ok(bfs.nodes.some((n) => n.name === "Synapse"));
  assert.ok(bfs.nodes.some((n) => n.name === "Aegis Core"));

  // Consolidation deduplicates near-identical memories
  const c = mem.consolidate("global");
  assert.equal(c.deduplicated, 1);
  assert.equal(c.remaining, 2);

  db.close();
});
