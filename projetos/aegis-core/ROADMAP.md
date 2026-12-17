# Roadmap — Aegis Core

Public roadmap driven by self-hosted reliability and security. Open a [Feature Request](.github/ISSUE_TEMPLATE/feature_request.md) or upvote existing ideas to help prioritize.

## Shipped — `v1.0.0` (December 2026)
- Zero-dependency Node.js 22 + SQLite WAL engine
- Kahn DAG validator, 8 node types, parallel fan-out/fan-in, conditional branching, immutable versions & rollback
- Exponential backoff retries, Circuit Breakers, `Idempotency-Key`, DLQ & selective replay
- Human-in-the-loop (HITL) approval gates
- Envelope-encrypted KMS Vault (`AES-256-GCM`, unique DEK per version, AAD, rotation, TTL, audited reveal, recursive log redaction)
- Multi-tenant RBAC, `scrypt`, HS256 JWT, scoped SHA-256 API keys, HMAC-SHA256 webhooks, SSRF guard, token-bucket rate limiter
- Tamper-evident SHA-256 audit ledger with integrity verifier & NDJSON/CSV export
- 9-module Web Console (draggable SVG DAG Studio, Gantt waterfall, SSE stream, OpenAPI 3.1 Explorer, `Ctrl+K`)
- CLI (`bin/aegis.mjs`), JS/TS SDK, Dockerfile (non-root), `docker-compose.yml`, benchmark suite & 13 automated tests

## Next — `v1.1.0`
- [ ] **Visual Node Form Editor** (add/edit/delete nodes and draw edges directly on the SVG canvas without editing JSON)
- [ ] **Full Cron expression parser** (`0 */6 * * *`) alongside interval schedules, with timezone support
- [ ] **Side-by-side workflow version diff** viewer in Workflows Studio
- [ ] **Run recovery on restart** (automatically resume or fail `running` runs interrupted by SIGKILL/power loss)
- [ ] **Live KEK re-wrapping (`aegis kms rekey`)** to rotate `AEGIS_MASTER_KEY` without decrypting secret payloads to disk
- [ ] **Encrypted SQLite backup command** (`aegis backup --out ...`)

## Planned — `v1.2.0`
- [ ] **Process-level / worker-thread isolation** and optional container runner for untrusted code steps (replacing `node:vm` for hostile workloads)
- [ ] **Sub-workflows & `map` (fan-out over array)** node types
- [ ] **Outbound signed webhooks** with automatic delivery log & dead-letter retries
- [ ] **OIDC / SSO login** (GitHub, Google, Keycloak, Authentik) & TOTP MFA
- [ ] **OpenTelemetry (OTLP)** trace export alongside Prometheus `/metrics`

## Exploring — `v2.0.0`
- [ ] **PostgreSQL storage adapter** (for HA multi-node deployments with `FOR UPDATE SKIP LOCKED` worker queues)
- [ ] **Distributed worker agents** pulling jobs over mTLS
- [ ] **AI Agent step templates** (OpenAI-compatible / Ollama / Anthropic gateway with token budget guards and tool-call audit trail)
