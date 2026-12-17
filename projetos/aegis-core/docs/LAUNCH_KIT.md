# Kit de Lançamento Orgânico — Aegis Core

> **Regra de ouro:** **nunca** use bots, compra de estrelas ou esquemas de "star-for-star". O GitHub remove estrelas artificiais e pode suspender a conta. As estratégias abaixo geram **estrelas reais** de desenvolvedores, SREs e recrutadores — e são exatamente como projetos open source brasileiros chegam no *GitHub Trending*.

---

## Por que projetos viralizam no GitHub (os 4 pilares)

1. **Repositório próprio e nome forte:** `kasulajunio/aegis-core` (ninguém abre ou dá estrela em um link escondido dentro de `*-docs`).
2. **README em inglês + visual + prova real nos primeiros 5 segundos:** já pronto em [`README.md`](../README.md) com banner `1280×640`, comparativo honesto, **benchmarks reproduzíveis** (`npm run bench`) e comando de 10 segundos. *(A versão em português fica em [`README.pt-BR.md`](../README.pt-BR.md).)*
3. **Gancho técnico impossível de ignorar:** *"Control plane estilo Temporal + Vault + SIEM em **0 dependências npm**, **~444 KB**, Node.js 22 + SQLite WAL, sobe em **161 ms** e verifica **1.000 blocos SHA-256 em 6.9 ms**."*
4. **Distribuição coordenada em 48–72 horas:** o algoritmo do *GitHub Trending* mede **velocidade de estrelas em janelas curtas** (1 dia / 7 dias). Concentrar os posts certos nos horários certos vale 10× mais do que postar tudo espalhado ou tudo de uma vez como spam.

---

## Passo 0 — Preparação no GitHub (5 minutos no Termux/PC)

1. **Publique como repositório próprio com 1 comando:**
   ```bash
   git clone https://github.com/kasulajunio/kasula-docs.git
   cd kasula-docs
   bash projetos/aegis-core/scripts/publicar-repo.sh --publish
   ```
   *(Isso cria `kasulajunio/aegis-core`, adiciona a descrição, os 15 topics e lança a Release `v1.0.0`.)*
2. **Suba a capa Social Preview (`1280×640`):**
   * Abra `https://github.com/kasulajunio/aegis-core/settings` → **Social preview** → **Upload an image** → envie `projetos/aegis-core/assets/social-preview.png`.
   * *Isso faz todo link colado no X, LinkedIn, Reddit, WhatsApp, Discord e Telegram virar um card profissional gigante.*
3. **Grave um GIF/vídeo real de 20 segundos** (no PC ou celular):
   * Clique em `Owner` → clique em `▶ Onboarding Zero-Trust` → mostre o DAG/Gantt e o `[REDACTED:PAYMENTS_API_KEY]` → clique em `Audit Ledger` → `Verificar novamente` (`CADEIA ÍNTEGRA`).
   * *Posts com vídeo/GIF real do software rodando recebem 3× a 5× mais cliques do que texto puro.*
4. **Fixe (`Pin`) `aegis-core` no topo do seu perfil** (`https://github.com/kasulajunio`) e atualize seu `kasulajunio/kasulajunio/README.md` com o modelo pronto em `docs/perfil-github-readme.md`.

---

## Calendário de Lançamento (7 dias)

| Dia | Melhor horário (BRT) | Canal | Objetivo |
| --- | --- | --- | --- |
| **Terça** | `09:00` | **TabNews.com.br** + **LinkedIn (PT-BR)** | Primeiras estrelas reais + feedback rápido da comunidade BR |
| **Terça** | `10:30` | **X / Twitter** (thread com vídeo/capa) | Alcance inicial + retweets |
| **Quarta** | `10:00` | **Hacker News (`Show HN`)** | Maior pico global de estrelas orgânicas |
| **Quinta** | `11:00` | **Reddit `r/selfhosted`** e **`r/node`** | Comunidades que amam zero-dep + SQLite + Docker |
| **Sexta** | `10:30` | **Reddit `r/devops`** e **Dev.to** (artigo técnico) | Público SRE/segurança + SEO no Google |
| **Sábado** | `14:00` | **TikTok / Reels / YouTube Shorts** (45s) | Descoberta fora da bolha |
| **Segunda** | `10:00` | **PRs em listas `awesome-*`** | Fluxo contínuo de estrelas pelos próximos meses |

> **Importante:** responda **todo comentário** nas primeiras 2 horas com humildade técnica (aceite críticas, abra issues para sugestões boas). Isso dobra o engajamento em HN, TabNews e Reddit.

---

## Textos prontos para copiar e colar

### 1. TabNews.com.br (PT-BR)
**Título:**
> Criei o Aegis Core: orquestrador DAG + cofre KMS AES-256-GCM + auditoria SHA-256 em Node.js 22 e SQLite WAL (zero dependências)

**Corpo:**
```markdown
Fala, pessoal!

Sempre que precisava rodar automações confiáveis em produção (com retries, aprovação humana, segredos criptografados e auditoria), eu acabava tendo que subir 3 ou 4 serviços pesados (workflow engine + Redis/Postgres + Vault + SIEM) consumindo gigabytes de RAM.

Resolvi construir o **Aegis Core** — um control plane *self-hosted* em **um único processo Node.js 22** usando apenas a stdlib (`node:sqlite` em modo WAL, `node:crypto`, `node:http`, `node:vm` e `node:test`). **Zero dependências npm**, ~444 KB de código no total (39 arquivos).

Repositório: https://github.com/kasulajunio/aegis-core

### O que já vem pronto e funcionando
- **Motor DAG assíncrono:** validação de ciclos via algoritmo de Kahn, 8 tipos de nó (`transform`, `condition`, `http`, `crypto`, `delay`, `approval`, `kv`, `notify`), execução paralela, versionamento imutável com rollback, retries com backoff exponencial, Circuit Breakers, DLQ e replay seletivo a partir do passo que falhou.
- **Cofre KMS (Envelope Encryption AES-256-GCM):** KEK derivada via `scrypt`, DEK aleatório único de 256 bits por versão de segredo, AAD vinculada a `tenant:namespace:name:version`, rotação, TTL, revelação auditada com justificativa e redação automática (`[REDACTED:NOME]`) em logs e outputs.
- **Segurança & IAM:** multi-tenant, RBAC de 4 níveis (`owner`/`admin`/`operator`/`viewer`), `scrypt` + JWT HS256 (rejeita `alg: none`), API Keys com escopo (hash SHA-256), webhooks `HMAC-SHA256` anti-replay, SSRF guard e rate limiter token-bucket.
- **Audit Ledger SHA-256:** cadeia encadeada imutável com verificador de integridade (`GET /api/v1/audit/verify`) que detecta adulteração ou deleção direta no SQLite.
- **Console Web de 9 módulos:** grafo SVG interativo com drag/zoom, Gantt waterfall, stream SSE ao vivo (via `fetch` com header Bearer), API Explorer OpenAPI 3.1, `Ctrl+K` e zero `innerHTML`.
- **Extras:** CLI, SDK JS/TS com `.d.ts`, Prometheus `/metrics`, `Dockerfile` (non-root + `read_only`) e `npm test` com 13 testes.

### Benchmarks locais (`npm run bench`, Node 22.22, 2 vCPU)
- Boot frio + migração SQLite + `scrypt` KEK + seed: **161.1 ms**
- Memória RSS em repouso: **80.8 MB**
- KMS encrypt / decrypt (AES-256-GCM): **34.322 ops/s** / **70.831 ops/s**
- Verificação completa de 1.000 blocos SHA-256: **6.90 ms**
- Pipeline DAG de 9 nós ponta a ponta (p50 / p95): **8.6 ms / 25.7 ms**

### Para testar em 10 segundos
```bash
git clone https://github.com/kasulajunio/aegis-core.git
cd aegis-core
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start
```
Abra `http://127.0.0.1:8080` e clique em **Owner**, **Operator** ou **Viewer** para testar o RBAC ao vivo.

### Transparência sobre limitações
Não tenta substituir Temporal em cluster de 100k TPS — o foco é nó único enxuto (SQLite WAL). E os steps `transform`/`condition` usam `node:vm` (não é fronteira segura contra código hostil de terceiros; isso está documentado no `SECURITY.md` e no `ROADMAP.md` para isolamento em nível de SO/container).

Se puderem dar feedback técnico (principalmente em segurança, modelo de dados e UX), vai ajudar demais!
```

---

### 2. Hacker News (`Show HN` — EN)
*URL:* `https://github.com/kasulajunio/aegis-core`
**Title:**
> Show HN: Aegis Core – Zero-dependency DAG workflow engine, KMS vault, and SHA-256 audit log (Node 22 + SQLite)

**First comment (post right after submitting):**
```text
Hi HN — I built Aegis Core because I wanted a single lightweight binary/process combining DAG workflow orchestration, an envelope-encrypted secrets vault, and a tamper-evident audit ledger without deploying Postgres + Redis + Temporal + Vault.

It runs strictly on Node.js 22+ built-ins (`node:sqlite` in WAL mode, `node:crypto`, `node:http`, `node:vm`, `node:test`) with zero npm dependencies (~444 KB across 39 files including backend, 9-view web console, CLI, and TypeScript SDK).

A few design choices I'd love critique on:
- **DAG engine:** Kahn's algorithm rejects cycles on publish. Runs pin to immutable versions. Replay computes the downstream set from failed nodes and reuses succeeded upstream outputs.
- **Secrets KMS:** AES-256-GCM envelope encryption (`scrypt` KEK, fresh 256-bit DEK per secret version, zeroed after use, AAD bound to `tenant:namespace:name:version`). Resolved secrets are recursively scrubbed (plaintext + URL-encoded) before DB writes or SSE emission.
- **Audit ledger:** Linear SHA-256 hash chain over `(prev_hash | seq | ts | tenant | actor | action | resource | payload)`. `/api/v1/audit/verify` checks for tampering and sequence gaps (6.9 ms for 1,000 blocks on 2 vCPU).
- **UI & SSE:** Vanilla DOM API (zero `innerHTML`, strict CSP). SSE uses `fetch()` `ReadableStream` with an `Authorization: Bearer` header so tokens never end up in URLs/logs.

Two explicit trade-offs (documented in SECURITY.md):
1. Single-node SQLite WAL — great for internal ops/startups/VPS/edge, not meant for 100k TPS multi-region clusters.
2. `transform`/`condition` steps run in `node:vm` with `codeGeneration` disabled and frozen clones — explicitly not a sandbox against hostile untrusted code (container/microVM isolation is on the roadmap).

Try it with `AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start` (demo mode ships 3 runnable pipelines, 2 tenants, and 3 RBAC roles). Happy to answer questions or hear what I got wrong!
```

---

### 3. Reddit — `r/selfhosted` (EN)
**Title:**
> I built Aegis Core: a single-process, zero-dependency workflow orchestrator + AES-256-GCM secrets vault + SHA-256 audit log (Node 22 + SQLite, ~81 MB RAM)

**Body:**
```markdown
Wanted to share a self-hosted project I just released (MIT): **Aegis Core** — https://github.com/kasulajunio/aegis-core

Instead of running n8n/Temporal + Redis + Vault on a small VPS or homelab, it bundles:
- **DAG workflows** (8 node types, parallel fan-out, conditional branches, retries w/ exponential backoff, circuit breakers, human-in-the-loop approvals, DLQ, selective replay)
- **AES-256-GCM envelope-encrypted secrets vault** with automatic `[REDACTED]` log scrubbing
- **Multi-tenant RBAC**, scoped SHA-256 API keys, HMAC-SHA256 webhooks, SSRF guard
- **SHA-256 hash-chained audit ledger** with 1-click tamper verification + NDJSON/CSV export
- **Built-in 9-module Web Console** (draggable SVG DAG editor, Gantt timeline, live SSE, OpenAPI 3.1 explorer, dark/light theme), CLI, and Prometheus `/metrics`

It uses only Node.js 22 built-ins (`node:sqlite` WAL) — **zero npm dependencies**, boots in ~161 ms, idles at **~81 MB RSS**, and ships a hardened `docker-compose.yml` (non-root, `read_only`, `cap_drop: ALL`).

You can try it locally with 3 pre-loaded pipelines (including a flaky chaos endpoint and a human approval gate):
`AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start`

Would love feedback from the self-hosted crowd!
```

---

### 4. Reddit — `r/node` (EN)
**Title:**
> Built a full DAG workflow engine + AES-256-GCM KMS + 9-view Web Console using ONLY Node 22 built-ins (0 npm deps, ~444 KB)

**Body:** Focus on the engineering angle of `node:sqlite`, `node:crypto` (`scryptSync`, `hkdfSync`, `aes-256-gcm`, `timingSafeEqual`), `node:test`, `node:http` SSE streaming, and real benchmarks (`34.3k` encrypts/s, `70.8k` decrypts/s, `8.6 ms` p50 for a 9-node DAG run). Link `https://github.com/kasulajunio/aegis-core`.

---

### 5. LinkedIn (PT-BR — anexe o vídeo curto ou `assets/social-preview.png`)
```text
Quanto de código e quantas dependências você precisa para construir um Control Plane estilo Temporal + HashiCorp Vault + auditoria criptográfica?

Eu quis testar o limite do Node.js 22 puro.

Resultado: criei do zero o Aegis Core (MIT, open source) — 0 dependências npm, 39 arquivos (~444 KB) e SQLite WAL nativo.

Em um único processo que sobe em 161 ms e usa ~81 MB de RAM:
→ Motor de workflows DAG assíncrono (paralelo, retries exponenciais, Circuit Breaker, aprovação humana, DLQ e replay seletivo)
→ Cofre KMS com Envelope Encryption AES-256-GCM (DEK único de 256 bits por versão + redação automática de segredos em logs)
→ Multi-tenant RBAC, scrypt, JWT HS256, API Keys SHA-256, webhooks HMAC-SHA256 e SSRF guard
→ Trilha de auditoria encadeada SHA-256 (verifica 1.000 blocos em 6,9 ms e acusa qualquer adulteração no banco)
→ Console web com 9 módulos (grafo SVG interativo, Gantt, SSE ao vivo e OpenAPI 3.1), CLI, SDK TypeScript, Prometheus /metrics e Docker

Os benchmarks são 100% reproduzíveis com `npm run bench` (34k ops/s encrypt, 70k ops/s decrypt, 8,6 ms p50 num DAG de 9 nós).

Código aberto no GitHub — se achar útil, deixa uma ⭐ e me conta o que você mudaria na arquitetura:
https://github.com/kasulajunio/aegis-core

#opensource #nodejs #backend #devops #seguranca #engenhariadesoftware #github #selfhosted
```

---

### 6. X / Twitter Thread (EN — 5 posts)
1. *(Anexe `social-preview.png` ou vídeo de 20s)*
   `I built an open-source enterprise control plane in ~444 KB of Node.js 22 with ZERO npm dependencies. DAG workflows + AES-256-GCM KMS vault + RBAC + SHA-256 audit ledger on a single SQLite WAL file. 161 ms boot. 81 MB RAM. Thread 🧵👇`
2. `Why? Running reliable automation usually means deploying Temporal + Redis + Postgres + Vault before your first job runs. Aegis Core ships everything in 1 process using Node 22 built-ins (node:sqlite, node:crypto, node:test, node:vm). No npm install.`
3. `The DAG engine validates cycles (Kahn's algorithm), runs parallel fan-out, conditional branches, exponential backoff retries, circuit breakers, human approval gates, DLQ, and selective replay (reusing succeeded upstream steps).`
4. `Security isn't an afterthought: AES-256-GCM envelope encryption (fresh 256-bit DEK per secret version + AAD), automatic [REDACTED] log scrubbing, scrypt, HS256 JWT (rejects alg:none), HMAC webhooks, SSRF guard, and a SHA-256 hash-chained audit ledger.`
5. `Benchmarks on 2 vCPU (npm run bench): • 34,322 KMS encrypts/s • 70,831 KMS decrypts/s • 1,000 audit blocks verified in 6.9 ms • 9-node DAG p50: 8.6 ms. MIT licensed. Repo + 10-second quickstart: https://github.com/kasulajunio/aegis-core ⭐`

---

### 7. Roteiro de Vídeo Curto (45s — Reels / TikTok / Shorts)
* **0–5s (gancho visual — tela do terminal):** *"Todo mundo instala 500 pacotes npm e 4 containers pra rodar automação em produção. Eu fiz um sistema enterprise inteiro com ZERO dependências."*
* **5–15s (mostra `package.json` vazio de deps + `npm start` + login Owner):** *"Node 22 puro + SQLite. Sobe em 161 milissegundos. Já vem com RBAC multi-tenant, 9 módulos e grafo visual."*
* **15–30s (dispara `Onboarding Zero-Trust` e abre o Gantt/logs):** *"Roda nós em paralelo, assina HMAC com segredo criptografado em AES-256-GCM e — olha isso — apaga a chave automaticamente dos logs pra nunca vazar."*
* **30–40s (abre `Audit Ledger` e clica em `Verificar`):** *"E toda ação vai pra uma cadeia SHA-256. Se alguém alterar 1 letra direto no banco, ele acusa o bloco exato na hora."*
* **40–45s (CTA):** *"Código 100% aberto no meu GitHub: `kasulajunio/aegis-core`. Comenta 'AEGIS' ou entra no link da bio e deixa uma estrela!"*

---

## Listas `awesome-*` para abrir PR (tráfego eterno)

Depois de publicar `kasulajunio/aegis-core` (e ter alguns dias de histórico + estrelas iniciais), leia o `CONTRIBUTING.md` de cada lista antes de abrir o PR:

* `awesome-selfhosted/awesome-selfhosted` (categoria *Automation* — verifique se exige licença/idade mínima/3+ meses)
* `sindresorhus/awesome-nodejs` (seção *Workflow* / *Security* / *Self-hosted*)
* `meirwah/awesome-workflow-engines`
* `sbilly/awesome-security` (seção *Secrets Management* / *Audit*)
* `n1trux/awesome-sysadmin` (seção *Configuration Management* / *Task Automation*)
