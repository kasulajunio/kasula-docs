# Synapse — Architecture

```text
+-----------------------------------------------------------------------+
|                       Clients & Integrations                          |
|  Web Console (7 views)  |  CLI / JS SDK  |  MCP Clients (stdio/HTTP)  |
+------------+------------+-------+--------+-------------+--------------+
             | REST + SSE         | JSON                 | JSON-RPC 2.0
+------------v--------------------v----------------------v--------------+
|                  src/server.mjs  (Node 22 node:http)                  |
|  Bearer Auth (timingSafeEqual) · Rate Limit · CSP · /healthz /metrics |
+-----+---------------------+----------------------+--------------+-----+
      |                     |                      |              |
+-----v------+       +------v-------+       +------v------+  +----v-----+
| Agent      |       | Guardrails   |       | MCP Server  |  | Eval     |
| Kernel     |<----->| Firewall     |       | (protocol)  |  | Harness  |
| ReAct +    |       | Injection +  |       | 12 tools +  |  | 9 cases  |
| Swarm      |       | Entropy DLP  |       | resources   |  |          |
+--+------+--+       +--------------+       +------+------+  +----------+
   |      |                                        |
   |   +--v----------------------------------------v--+
   |   |          Tool Registry (12 tools)            |
   |   |  calc · stats · sql · memory · graph · sec   |
   |   |  jwt · logs · fs.sandbox · crypto · aegis    |
   |   +---------------------+------------------------+
   |                         |
+--v-------------------------v------------------------------------------+
|            Hybrid Memory Engine + Knowledge Graph                     |
|  Okapi BM25 + 256-dim Signed Feature-Hashing Cosine + RRF (k=40)      |
|  + Ebbinghaus Recency Decay + Triple Extraction + BFS Traversal       |
+---------------------------------+-------------------------------------+
                                  |
                  +---------------v---------------+
                  |   SQLite WAL (node:sqlite)    |
                  |   + AES-256-GCM Secret Vault  |
                  +-------------------------------+
```

## Key Subsystems

1. **Multi-Agent Kernel (`src/agents/kernel.mjs`):** executes a bounded `Thought → Memory Recall → Tool Call → Observation → Final Answer` loop, emitting every span live over SSE (`GET /api/v1/events`). In **Swarm Mode**, `Nova` spawns isolated specialist subtasks (`Cipher`, `Atlas`, `Mnemos`) and synthesizes their findings into a single trace with token budget attribution.
2. **Hybrid Memory (`src/memory/nlp.mjs`, `src/memory/engine.mjs`):** combines lexical **Okapi BM25** (indexed in `memory_terms`), semantic **256-dim signed feature-hashing** vectors (word + bigram + char-trigram, L2-normalized `Float32Array` stored as `BLOB`), **Reciprocal Rank Fusion** (`k=40`), **Ebbinghaus exponential decay**, and importance weighting. Supports automatic consolidation (cosine deduplication `>= 0.94` and promotion of frequently accessed episodic memories to semantic).
3. **Knowledge Graph (`kg_entities`, `kg_relations`):** extracts `subject —relation→ object` triples from stored memories and supports bounded multi-hop BFS traversal (`graph.query`).
4. **Guardrails (`src/guardrails/firewall.mjs`):** scores prompt-injection heuristics (`0–100`) and detects/redacts credentials, PII, and high-entropy secrets (`Shannon >= 4.25 bits/char`).
5. **External LLM Bridge:** works 100% offline with the built-in local kernel, or connects to any OpenAI-compatible gateway / local Ollama instance with `AES-256-GCM` encrypted credentials and automatic fallback.
