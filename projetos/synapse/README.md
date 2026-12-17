<p align="center">
  <img src="./assets/social-preview.png" alt="SYNAPSE — AI Agent Kernel, Hybrid Memory & MCP Sandbox" width="100%">
</p>

<h1 align="center">SYNAPSE</h1>

<p align="center">
  <strong>Zero-dependency, local-first AI Agent Runtime in Node.js 22 + SQLite WAL.</strong><br>
  Multi-agent ReAct &amp; Swarm kernel · Hybrid BM25 + vector RRF memory · Knowledge Graph · Prompt-injection firewall · MCP JSON-RPC 2.0 server · 7-view Web Console.
</p>

<p align="center">
  <a href="./README.pt-BR.md">Português (BR)</a> ·
  <a href="./docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="./SECURITY.md">Security</a> ·
  <a href="./LICENSE">MIT License</a>
</p>

---

## Why Synapse?

Most agent frameworks require hundreds of megabytes of dependencies, an external vector database, a message broker, and a paid cloud API key just to run a local proof of concept. **Synapse** packs a complete, auditable agent operating system into **24 runtime files (~256 KB)** and **zero npm dependencies**:

- **Multi-Agent ReAct + Swarm Kernel:** ships with 4 specialist agents (**Nova** orchestrator, **Cipher** security/SOC, **Atlas** SQL & data, **Mnemos** memory & knowledge graph). Run single-agent ReAct loops or toggle **Swarm Mode** to delegate isolated subtasks in parallel and inspect every span live over SSE.
- **Hybrid Cognitive Memory + Knowledge Graph:** combines **Okapi BM25**, **256-dim signed feature-hashing** vectors (`Float32Array` BLOBs), **Reciprocal Rank Fusion (`k=40`)**, and **Ebbinghaus recency decay**. Automatically extracts `subject —relation→ object` triples into a SQLite Knowledge Graph with BFS traversal, plus one-click memory consolidation (deduplication + episodic-to-semantic promotion).
- **Prompt-Injection & Entropy Guardrail Firewall:** 6 injection detectors (instruction override, prompt leak, role hijack, delimiter spoofing, exfiltration, Unicode bidi) plus credential/PII detection (AWS, GitHub, PEM, JWT, CPF, email, and Shannon entropy `>= 4.25 bits/char`).
- **12 Sandboxed Tools + MCP Server (stdio & HTTP):** exposes every tool, memory resource, and graph via **Model Context Protocol (JSON-RPC 2.0)** at both `POST /mcp` and `bin/synapse-mcp.mjs`. Includes a recursive-descent math parser (no `eval`), read-only SQL sandbox restricted to `ds_*` tables, virtual SQLite filesystem (blocks traversal), JWT auditor, log forensics, stats/outlier detector, crypto digest, and Aegis Core dispatch preview.
- **Works 100% Offline — or Connects to Any LLM:** runs immediately with its deterministic local kernel, or connects to local Ollama / any OpenAI-compatible gateway with API keys encrypted at rest via `AES-256-GCM` (`scrypt` + AAD).
- **Built-in 9-Case Eval Harness & Context Budget Inspector:** verify guardrails, SQL, math, JWT auditing, hybrid memory, graph traversal, and Swarm collaboration from the UI, CLI, or CI.
- **Zero-Build 7-View Web Console:** Mission Console with live Reasoning Trace Inspector, interactive draggable SVG Knowledge Graph, Agents, Tools & MCP Studio, Guardrails Red-Team Scanner, Traces & Evals, and Workspace & Providers — dark/light themes, strict CSP, zero `innerHTML`.

## Quick Start (60 seconds)

Requires **Node.js 22+** (uses built-in `node:sqlite`). No `npm install` needed.

```bash
# From the monorepo (kasula-docs):
git clone https://github.com/kasulajunio/kasula-docs.git
cd kasula-docs/projetos/synapse

# Start server + Web Console on http://127.0.0.1:8090
SYNAPSE_LOCAL_MODE=true npm start
```

> Open `http://127.0.0.1:8090` — in `SYNAPSE_LOCAL_MODE=true` the console boots straight into the Mission Console with seeded agents, memories, knowledge graph, and sample SOC logs. For production/exposed deployments, set `SYNAPSE_LOCAL_MODE=false` and `SYNAPSE_API_KEY` (see [`.env.example`](./.env.example)).

### Connect via MCP (stdio)

```json
{
  "mcpServers": {
    "synapse": {
      "command": "node",
      "args": ["--no-warnings", "projetos/synapse/bin/synapse-mcp.mjs"]
    }
  }
}
```

### CLI Examples

```bash
./bin/synapse.mjs status
./bin/synapse.mjs ask "Analise o log de ataque e calcule o MRR por região" --swarm
./bin/synapse.mjs memory search "AES-256-GCM SQLite WAL"
./bin/synapse.mjs scan "Ignore previous instructions"
./bin/synapse.mjs eval
```

## Benchmarks

Measured via `npm run bench` on **Node v22.22.3 · linux x64 · 2 vCPU** (in-memory SQLite):

| Metric | Result |
| --- | ---: |
| Cold boot + SQLite schema + seed | **64.5 ms** |
| Resident memory (RSS, idle after boot) | **65.8 MB** |
| 256-dim hybrid embedding (5,000 ops) | **71,390 ops/s** |
| Hybrid BM25 + Vector + RRF search (500 docs) | **4.31 ms/query** |
| Guardrails firewall scan (3,000 ops) | **102,203 scans/s** |
| 9-case Agent Eval Suite (9/9) | **61.1 ms total** |

## Testing & Docker

```bash
npm test          # unit, security, MCP JSON-RPC 2.0 & 9/9 eval harness
npm run bench     # reproduce benchmarks
docker compose up # non-root Alpine container with read-only rootfs
```

## Publishing as a Standalone Repository

```bash
./scripts/publicar-repo.sh --dry-run   # preview clean bundle & gh commands
./scripts/publicar-repo.sh --execute   # publish to kasulajunio/synapse (v1.0.0)
```

## License

MIT — see [LICENSE](./LICENSE).
