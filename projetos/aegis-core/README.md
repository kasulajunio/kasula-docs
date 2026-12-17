![Aegis Core — Enterprise Control Plane](assets/banner.svg)

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/Licen%C3%A7a-MIT-10b981?style=flat-square" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.5-38bdf8?style=flat-square" alt="Node.js 22.5+">
  <img src="https://img.shields.io/badge/Depend%C3%AAncias-0-a78bfa?style=flat-square" alt="Zero dependências">
  <img src="https://img.shields.io/badge/SQLite-WAL%20Nativo-f59e0b?style=flat-square" alt="SQLite WAL">
  <img src="https://img.shields.io/badge/OpenAPI-3.1.0-0ea5e9?style=flat-square" alt="OpenAPI 3.1.0">
</p>

## O que é o Aegis Core?

**Aegis Core** é um **Control Plane enterprise *self-hosted*** — criado do zero por **Fabio7X (Fris Black Estúdio)** com **zero dependências externas** — que reúne três pilares críticos de infraestrutura moderna em um único binário Node.js 22 + SQLite WAL:

1. **Orquestrador de Workflows DAG** *(estilo Temporal / Windmill)* — execução paralela (*fan-out / fan-in*), ramificação condicional, 8 tipos de nós, versionamento imutável com rollback, retries com *backoff* exponencial + *jitter*, *Circuit Breakers*, aprovações humanas (*Human-in-the-Loop*), *Dead-Letter Queue (DLQ)* e *replay* seletivo a partir do passo que falhou.
2. **Cofre Criptográfico de Segredos (KMS)** *(estilo HashiCorp Vault)* — **Envelope Encryption AES-256-GCM** (KEK via `scrypt`, DEK único de 256 bits por versão de segredo, AAD vinculada a `tenant:namespace:name:version`), rotação versionada, TTL, revelação com justificativa auditada e **redação automática** (`[REDACTED:NOME]`) em logs, outputs e eventos SSE.
3. **Governança, IAM & Observabilidade** — multi-tenant, RBAC de 4 níveis (`owner`, `admin`, `operator`, `viewer`), `scrypt` + JWT `HS256`, API Keys com escopo e hash SHA-256, webhooks de entrada assinados com `HMAC-SHA256` (+ janela anti-replay), **trilha de auditoria imutável encadeada por SHA-256** com verificador de integridade e exportação NDJSON/CSV, telemetria em tempo real via **SSE**, **OpenAPI 3.1.0** e métricas **Prometheus** (`/metrics`).

---

## Principais recursos

| Módulo | Capacidades |
| --- | --- |
| **Motor DAG** | Validação por algoritmo de Kahn (bloqueia ciclos e dependências ausentes), 8 tipos de nó (`transform`, `condition`, `http`, `crypto`, `delay`, `approval`, `kv`, `notify`), execução paralela configurável |
| **Resiliência** | Retry com *backoff* exponencial, *Circuit Breaker* por endpoint (`CLOSED`/`OPEN`/`HALF_OPEN`), `Idempotency-Key`, DLQ e *replay* reutilizando passos concluídos |
| **Segurança** | AES-256-GCM envelope KMS, proteção SSRF (bloqueia IMDS/IPs privados), `scrypt`, JWT `HS256`, API Keys SHA-256, rate limiter *token-bucket*, console sem `innerHTML` |
| **Console Web** | 9 módulos completos: Command Center, Workflows Studio (grafo SVG interativo com drag/zoom), Execuções & Gantt, Aprovações & DLQ, Vault KMS, Triggers & Sandbox, Audit Ledger, IAM e API Explorer + `Ctrl+K` |
| **Automação** | CLI oficial (`bin/aegis.mjs`), SDK JS/TS com tipos (`sdk/aegis-client.mjs` + `.d.ts`), `Dockerfile` (non-root) e `docker-compose.yml` |

---

## Início rápido

### Requisitos
* **Node.js `>= 22.5.0`** (usa `node:sqlite`, `node:crypto`, `node:vm` e `node:test` nativos — **não precisa rodar `npm install`**).

### 1. Subir com modo sandbox/demo local

```bash
cd projetos/aegis-core
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start
```

Abra **`http://127.0.0.1:8080`**. No modo demo, a tela de login oferece entrada rápida nos papéis **Owner**, **Operator (SRE)** e **Viewer (Auditor)**, com 2 tenants isolados, 4 segredos criptografados e 3 pipelines reais prontos para executar.

### 2. Subir com Docker (produção)

```bash
cd projetos/aegis-core
export AEGIS_MASTER_KEY="$(node bin/aegis.mjs keygen)"
docker compose up -d --build
```

### 3. Rodar no Termux (Android)

```bash
pkg install nodejs-lts
cd projetos/aegis-core
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true node --no-warnings src/index.mjs
```

---

## Testes automatizados

```bash
npm test
```

A suíte (`tests/*.test.mjs`) cobre:
* `crypto-vault.test.mjs` — envelope encryption AES-256-GCM, rejeição de chave/AAD/ciphertext adulterados, `scrypt`, JWT `HS256` (incl. rejeição de `alg: none`), HMAC webhook anti-replay e redação recursiva.
* `audit-chain.test.mjs` — construção da cadeia SHA-256 e detecção de adulteração direta e remoção de linha no SQLite.
* `dag-engine.test.mjs` — algoritmo de Kahn, sandbox `node:vm`, proteção SSRF, *fan-out* paralelo, ramificação condicional, retry em HTTP instável, aprovação humana (HITL), DLQ e *replay*.
* `api-security.test.mjs` — integração HTTP completa: auth, matriz RBAC, isolamento multi-tenant, ciclo de vida do Vault, API Keys com escopo e revogação, idempotência, webhooks HMAC, SSE, rate limit `429`, OpenAPI e `/metrics`.

---

## CLI e SDK

### CLI

```bash
export AEGIS_URL="http://127.0.0.1:8080"
export AEGIS_TOKEN="agk_live_..."

node bin/aegis.mjs status
node bin/aegis.mjs workflows list
node bin/aegis.mjs workflows trigger wf_zero_trust_onboard '{"company":"Acme","email":"cto@acme.io","seats":20}'
node bin/aegis.mjs runs list
node bin/aegis.mjs secrets set production MY_KEY "valor-super-secreto"
node bin/aegis.mjs audit verify
```

### SDK (ESM + TypeScript)

```js
import { AegisClient } from "./sdk/aegis-client.mjs";

const aegis = new AegisClient({
  baseUrl: "http://127.0.0.1:8080",
  token: process.env.AEGIS_TOKEN,
});

const run = await aegis.workflows.trigger(
  "wf_zero_trust_onboard",
  { company: "Acme", email: "cto@acme.io", seats: 15 },
  { idempotencyKey: "order-2026-001" }
);

const integrity = await aegis.audit.verify();
console.log(run.id, integrity.valid, integrity.headHash);
```

---

## Documentação técnica

* [Arquitetura e diagramas Mermaid](docs/ARCHITECTURE.md)
* [Modelo de segurança e checklist de produção](SECURITY.md)
* Especificação interativa: `GET /api/v1/openapi.json` (e aba **API Explorer** no console)
* Métricas Prometheus: `GET /metrics` · Health probes: `GET /healthz` e `GET /readyz`

---

## Separar em repositório próprio (`kasulajunio/aegis-core`)

Esta pasta é 100% autossuficiente. Para publicá-la em um repositório dedicado no futuro:

```bash
git subtree split --prefix=projetos/aegis-core -b aegis-core-standalone
gh repo create kasulajunio/aegis-core --public --description "Self-hosted enterprise control plane for DAG workflows, AES-256-GCM secrets, RBAC & SHA-256 audit ledger"
git push https://github.com/kasulajunio/aegis-core.git aegis-core-standalone:main
```

## Licença

MIT — veja [LICENSE](LICENSE).
