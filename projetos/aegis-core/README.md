<p align="center">
  <img src="assets/social-preview.png" alt="Aegis Core — Self-Hosted DAG Workflows, KMS Vault & SHA-256 Audit Ledger" width="100%">
</p>

<h1 align="center">Aegis Core</h1>

<p align="center">
  <strong>Self-hosted enterprise control plane for DAG workflows, AES-256-GCM secret management, RBAC, and tamper-evident SHA-256 audit logging — in ~444 KB of zero-dependency Node.js 22 + SQLite WAL.</strong>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-10b981?style=flat-square" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-38bdf8?style=flat-square" alt="Node.js 22.5+">
  <img src="https://img.shields.io/badge/Dependencies-0-a78bfa?style=flat-square" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Storage-SQLite%20WAL-f59e0b?style=flat-square" alt="SQLite WAL">
  <img src="https://img.shields.io/badge/OpenAPI-3.1.0-0ea5e9?style=flat-square" alt="OpenAPI 3.1.0">
  <img src="https://img.shields.io/badge/Tests-13%20passing-10b981?style=flat-square" alt="Tests Passing">
</p>

<p align="center">
  <strong>English</strong> · <a href="README.pt-BR.md">🇧🇷 Português</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="SECURITY.md">Security</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="#try-it-in-10-seconds">Quickstart</a>
</p>

---

## Why Aegis Core?

Running reliable automation in production usually forces you to deploy and maintain **4+ separate services** — a workflow engine (plus Redis/Kafka), a secrets manager, an RBAC gateway, and an audit pipeline — consuming gigabytes of RAM and hundreds of npm/Go packages before you execute a single job.

**Aegis Core** unifies the essential primitives of **Temporal**, **HashiCorp Vault**, and a **tamper-evident SIEM ledger** into **one single zero-dependency Node.js 22 process** backed by native `node:sqlite` (WAL mode) and `node:crypto`:

* **No `npm install`** — zero supply-chain bloat across 39 source files (`~444 KB` total: backend, 9-module web console, CLI, and TypeScript SDK).
* **Starts in `161 ms`** and idles at **`~81 MB` RSS** — runs equally well in Docker, a $4 VPS, CI runners, or Android/Termux.
* **Security-first defaults** — AES-256-GCM envelope encryption, `scrypt`, HS256 JWT (rejects `alg: none`), scoped SHA-256 API keys, HMAC-SHA256 webhooks with replay protection, SSRF guard, and a web UI built with **zero `innerHTML`**.

<p align="center">
  <img src="assets/console-overview.svg" alt="Aegis Core 9-module Web Console architectural overview" width="100%">
  <br>
  <sub><em>Architectural overview of the built-in 9-module Web Console (served directly by Aegis Core with zero external CDN assets).</em></sub>
</p>

---

## Try It in 10 Seconds

Requires **Node.js `>= 22.5.0`** (uses built-in `node:sqlite`, `node:crypto`, `node:vm`, and `node:test`).

```bash
git clone https://github.com/kasulajunio/aegis-core.git
cd aegis-core
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start
```

> <sub><em>Mirror inside the monorepo: <code>git clone https://github.com/kasulajunio/kasula-docs.git &amp;&amp; cd kasula-docs/projetos/aegis-core</code>.</em></sub>

Open **`http://127.0.0.1:8080`** and click **Owner**, **Operator**, or **Viewer** on the local sandbox login to inspect RBAC live, with **2 isolated tenants**, **4 encrypted secrets**, and **3 real executable pipelines** pre-loaded:

1. **Zero-Trust Customer Onboarding** — parallel fan-out (SHA-256 + KYC risk score + HMAC), conditional branch, HTTP webhook, KV persistence, and automatic `[REDACTED:...]` secret scrubbing.
2. **Production Deploy with Human Approval** — pauses at an SRE gate until approved/rejected in the console, then resumes downstream nodes.
3. **SOC Triage & Chaos/Retry** — calls the built-in flaky endpoint (`sandbox://flaky`), exercises exponential backoff retries, circuit breakers, DLQ capture, and selective replay.

<details>
<summary><strong>Run with Docker (production hardened)</strong></summary>

```bash
export AEGIS_MASTER_KEY="$(node bin/aegis.mjs keygen)"
docker compose up -d --build
```

The container runs as a non-root user with a read-only root filesystem, dropped Linux capabilities (`cap_drop: ALL`), `no-new-privileges`, `AEGIS_DEMO_MODE=false`, and a `/healthz` check.

</details>

<details>
<summary><strong>Run in Android / Termux</strong></summary>

```bash
pkg install nodejs-lts
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true node --no-warnings src/index.mjs
```

</details>

<details>
<summary><strong>Run in GitHub Codespaces</strong></summary>

Includes [`.devcontainer/devcontainer.json`](.devcontainer/devcontainer.json) — open the repo in Codespaces and port `8080` forwards automatically.

</details>

---

## Core Capabilities

| Pillar | What is included |
| --- | --- |
| **DAG Workflow Engine** | Kahn's algorithm cycle detection (`422` on cycles/missing deps), 8 node types (`transform`, `condition`, `http`, `crypto`, `delay`, `approval`, `kv`, `notify`), parallel fan-out/fan-in, conditional skip propagation, immutable versioning & rollback |
| **Resilience** | Exponential backoff retries + jitter, per-endpoint Circuit Breakers (`CLOSED` / `OPEN` / `HALF_OPEN`), `Idempotency-Key` header, Dead-Letter Queue (DLQ), and **selective replay** reusing succeeded upstream steps |
| **Secrets Vault (KMS)** | Envelope encryption **AES-256-GCM**: `scrypt` KEK + unique random 256-bit DEK per secret version + AAD bound to `tenant:namespace:name:version`, zeroed DEK in memory, rotation, TTL, audited reveal with mandatory justification |
| **Secret Redaction** | Recursive scrubber replaces secret values (plaintext and URL-encoded) with `[REDACTED:NAME]` before persisting inputs, outputs, errors, logs, or emitting SSE |
| **IAM & Zero-Trust** | Multi-tenant SQL isolation, 4-tier RBAC (`owner` / `admin` / `operator` / `viewer`), `scrypt` passwords (`timingSafeEqual`), JWT HS256, scoped API keys (SHA-256 hashed), HMAC-SHA256 inbound webhooks (±300s replay window), SSRF guard, token-bucket rate limiter |
| **Audit Ledger** | Append-only **SHA-256 hash chain** (`prev_hash \| seq \| ...`), instant integrity verifier (`GET /api/v1/audit/verify`) detecting row tampering or deletion, NDJSON & CSV export |
| **Observability & UI** | 9-module SPA (Command Center, draggable SVG DAG Studio, Gantt waterfall, Approvals/DLQ, Vault, Triggers/Sandbox, Audit Ledger, IAM, OpenAPI 3.1 Explorer), `Ctrl+K`, dark/light theme, authenticated `fetch` SSE stream, Prometheus `/metrics`, `/healthz`, `/readyz` |
| **Automation** | Official CLI (`bin/aegis.mjs`), zero-dependency JS/TS SDK (`sdk/aegis-client.mjs` + `.d.ts`), interval scheduler, built-in sandbox sink & chaos endpoint |

---

## How It Compares

| Feature | **Aegis Core** | Temporal | n8n | HashiCorp Vault |
| --- | :---: | :---: | :---: | :---: |
| Single-process, zero npm deps | **Yes** | No | No | Yes (Go) |
| External DB/broker required | **None (SQLite WAL)** | Postgres/Cassandra | Optional | Optional |
| DAG workflows + retries + replay | **Yes** | Yes | Partial | No |
| Human-in-the-loop approvals | **Built-in** | Via code | Yes | No |
| Envelope-encrypted KMS Vault | **Built-in** | No | Credentials only | Yes (full KMS) |
| SHA-256 hash-chained audit ledger | **Built-in** | No | No | Audit backend |
| Multi-tenant RBAC + API keys | **Built-in (MIT)** | Enterprise/Cloud | Enterprise | Yes |
| Built-in OpenAPI 3.1 & Prometheus | **Yes** | Yes | Partial | Yes |
| Massive horizontal cluster scale | Single-node SQLite | **Yes (100k+ TPS)** | Queue mode | **Yes (HA)** |

> **Honest positioning:** If you need a multi-region cluster running 100k workflows/second, use **Temporal** and **Vault**. If you want an ultra-lightweight, auditable, zero-dependency control plane you can self-host in 10 seconds (for internal ops, startups, indie studios, edge nodes, CI, or AI tool pipelines), Aegis Core is built for you.

---

## Benchmarks

Reproduce on your own machine with `npm run bench` ([`scripts/bench.mjs`](scripts/bench.mjs)).
Measured on **Node.js v22.22.3 · Linux x64 · 2 vCPU (Intel Xeon @ 2.60 GHz)**, in-memory SQLite:

| Metric | Measured Result |
| --- | ---: |
| Cold boot + SQLite migration + `scrypt` KEK + demo seed | **161.1 ms** |
| Resident memory (RSS, idle after boot) | **80.8 MB** |
| KMS envelope encrypt (AES-256-GCM, 2,000 ops) | **34,322 ops/s** (`0.029 ms/op`) |
| KMS envelope decrypt (AES-256-GCM, 2,000 ops) | **70,831 ops/s** (`0.014 ms/op`) |
| Audit ledger append (1,000 SHA-256 blocks) | **51,171 blocks/s** |
| Audit chain full verification (1,000 blocks) | **6.90 ms** |
| 9-node DAG run end-to-end (p50 / p95, 25 runs) | **8.6 ms / 25.7 ms** |

---

## CLI & SDK

```bash
export AEGIS_URL="http://127.0.0.1:8080"
export AEGIS_TOKEN="agk_live_..."

node bin/aegis.mjs status
node bin/aegis.mjs workflows list
node bin/aegis.mjs workflows trigger wf_zero_trust_onboard '{"company":"Acme","email":"cto@acme.io","seats":25}'
node bin/aegis.mjs runs list
node bin/aegis.mjs runs replay run_123456
node bin/aegis.mjs secrets set production STRIPE_KEY "sk_live_..."
node bin/aegis.mjs audit verify
```

```ts
import { AegisClient } from "./sdk/aegis-client.mjs";

const aegis = new AegisClient({
  baseUrl: "http://127.0.0.1:8080",
  token: process.env.AEGIS_TOKEN,
});

const run = await aegis.workflows.trigger(
  "wf_zero_trust_onboard",
  { company: "Acme", email: "cto@acme.io", seats: 25 },
  { idempotencyKey: "order-2026-001" }
);

const chain = await aegis.audit.verify();
console.log({ runId: run.id, intact: chain.valid, head: chain.headHash });
```

---

## Testing & Verification

```bash
npm test
```

Runs `node:test` across 4 suites (**13 tests** covering envelope encryption & tamper rejection, `scrypt`/JWT `alg: none`, webhook HMAC anti-replay, secret redaction, SHA-256 audit tampering/row-deletion detection, Kahn cycle detection, `node:vm` sandbox escape blocking, SSRF blocking, parallel fan-out, conditional branching, flaky HTTP retries, HITL approvals, DLQ, selective replay, RBAC matrix, multi-tenant isolation, scoped API keys, idempotency, rate limit `429`, SSE, OpenAPI 3.1, and `/metrics`).

---

## Security & Trust Boundaries

Read [`SECURITY.md`](SECURITY.md) before deploying to production. Notably:

* Always set `AEGIS_DEMO_MODE=false` and `AEGIS_ALLOW_LOOPBACK_SANDBOX=false` in production and provide a 32-byte `AEGIS_MASTER_KEY` (`npm run keygen`).
* `transform` and `condition` steps run inside `node:vm` with `codeGeneration: { strings: false, wasm: false }`, frozen JSON-cloned inputs, and strict timeouts — **not** a security boundary against hostile untrusted third-party code. See `SECURITY.md` and `ROADMAP.md` for OS-level isolation guidance.

---

## Documentation & Links

* [Architecture & Mermaid diagrams](docs/ARCHITECTURE.md)
* [Security model & production checklist](SECURITY.md)
* [Public roadmap (`v1.1` → `v2.0`)](ROADMAP.md)
* [Contributing guide](CONTRIBUTING.md)
* [Versão em Português](README.pt-BR.md)

## Support the Project

If Aegis Core saved you from spinning up three extra containers today, **give it a star on GitHub** — it helps other developers discover the project and guides what gets built next in [`ROADMAP.md`](ROADMAP.md).

Licensed under **MIT** — see [`LICENSE`](LICENSE). Built by **Fabio7X (Fris Black Estúdio)**.
