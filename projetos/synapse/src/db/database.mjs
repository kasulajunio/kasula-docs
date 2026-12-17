import { DatabaseSync } from "node:sqlite";

export function nowIso() {
  return new Date().toISOString();
}

export function openDatabase(dbPath) {
  const db = new DatabaseSync(dbPath);
  if (dbPath !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
  }
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return db;
}

export function tx(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  }
}

export function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#f59e0b',
      system_prompt TEXT NOT NULL,
      tools_json TEXT NOT NULL DEFAULT '["*"]',
      provider_id TEXT NOT NULL DEFAULT 'local-kernel',
      model TEXT NOT NULL DEFAULT 'synapse-react-v1',
      max_steps INTEGER NOT NULL DEFAULT 6,
      context_budget INTEGER NOT NULL DEFAULT 8192,
      guardrail_mode TEXT NOT NULL DEFAULT 'block' CHECK (guardrail_mode IN ('block','warn','redact')),
      memory_namespace TEXT NOT NULL DEFAULT 'global',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS providers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('local-kernel','openai-compatible','ollama')),
      base_url TEXT NOT NULL DEFAULT '',
      default_model TEXT NOT NULL DEFAULT 'synapse-react-v1',
      api_key_enc TEXT,
      is_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      namespace TEXT NOT NULL DEFAULT 'global',
      tier TEXT NOT NULL DEFAULT 'semantic' CHECK (tier IN ('episodic','semantic','procedural')),
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      source TEXT NOT NULL DEFAULT 'user',
      importance REAL NOT NULL DEFAULT 0.6,
      token_count INTEGER NOT NULL DEFAULT 1,
      embedding BLOB NOT NULL,
      access_count INTEGER NOT NULL DEFAULT 0,
      last_accessed_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memories_ns ON memories(namespace, tier);

    CREATE TABLE IF NOT EXISTS memory_terms (
      memory_id TEXT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
      term TEXT NOT NULL,
      tf INTEGER NOT NULL,
      PRIMARY KEY (memory_id, term)
    );
    CREATE INDEX IF NOT EXISTS idx_terms_term ON memory_terms(term);

    CREATE TABLE IF NOT EXISTS kg_entities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL DEFAULT 'concept',
      description TEXT NOT NULL DEFAULT '',
      weight REAL NOT NULL DEFAULT 1.0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS kg_relations (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,
      target_id TEXT NOT NULL REFERENCES kg_entities(id) ON DELETE CASCADE,
      relation TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 1.0,
      memory_id TEXT REFERENCES memories(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      UNIQUE(source_id, target_id, relation)
    );
    CREATE INDEX IF NOT EXISTS idx_kg_src ON kg_relations(source_id);
    CREATE INDEX IF NOT EXISTS idx_kg_tgt ON kg_relations(target_id);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      agent_id TEXT NOT NULL,
      swarm_mode INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
      agent_id TEXT,
      content TEXT NOT NULL,
      trace_id TEXT,
      tokens INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_messages_sess ON messages(session_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS traces (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      agent_id TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      swarm_mode INTEGER NOT NULL DEFAULT 0,
      prompt TEXT NOT NULL,
      answer TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('running','completed','blocked','error')),
      spans_json TEXT NOT NULL DEFAULT '[]',
      budget_json TEXT NOT NULL DEFAULT '{}',
      total_tokens INTEGER NOT NULL DEFAULT 0,
      tool_calls INTEGER NOT NULL DEFAULT 0,
      guardrail_hits INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_traces_created ON traces(created_at DESC);

    CREATE TABLE IF NOT EXISTS guardrail_events (
      id TEXT PRIMARY KEY,
      trace_id TEXT,
      agent_id TEXT,
      direction TEXT NOT NULL CHECK (direction IN ('input','tool','output')),
      action TEXT NOT NULL CHECK (action IN ('blocked','warned','redacted')),
      severity TEXT NOT NULL,
      rule_id TEXT NOT NULL,
      excerpt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_guard_created ON guardrail_events(created_at DESC);

    CREATE TABLE IF NOT EXISTS workspace_files (
      path TEXT PRIMARY KEY,
      content TEXT NOT NULL,
      mime TEXT NOT NULL DEFAULT 'text/plain',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS eval_runs (
      id TEXT PRIMARY KEY,
      total INTEGER NOT NULL,
      passed INTEGER NOT NULL,
      score_pct REAL NOT NULL,
      results_json TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    -- Isolated sandbox analytical dataset for sql.query tool (read-only queries)
    CREATE TABLE IF NOT EXISTS ds_orders (
      id INTEGER PRIMARY KEY,
      customer TEXT NOT NULL,
      region TEXT NOT NULL,
      plan TEXT NOT NULL,
      mrr_brl REAL NOT NULL,
      status TEXT NOT NULL,
      created_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ds_incidents (
      id TEXT PRIMARY KEY,
      service TEXT NOT NULL,
      severity TEXT NOT NULL,
      mttr_min INTEGER NOT NULL,
      root_cause TEXT NOT NULL,
      resolved INTEGER NOT NULL,
      opened_date TEXT NOT NULL
    );
  `);
}
