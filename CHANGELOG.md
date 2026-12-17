# Changelog

Todas as mudanças relevantes deste repositório são registradas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.4.0] - 2026-12-17

### Adicionado
- **SYNAPSE** (`projetos/synapse/`): runtime de agentes de IA *local-first* e zero dependências em Node.js 22 + SQLite WAL (24 arquivos de runtime, ~256 KB), com:
  - Kernel multi-agente **ReAct + Swarm** (`Nova`, `Cipher`, `Atlas`, `Mnemos`) com traces e orçamento de janela de contexto transmitidos ao vivo via SSE (`GET /api/v1/events`).
  - **Memória cognitiva híbrida** (Okapi BM25 + vetores 256-dim *signed feature hashing* + RRF `k=40` + decaimento de Ebbinghaus) + **Knowledge Graph** com extração automática de triplas, travessia BFS e consolidação/deduplicação.
  - **Firewall de guardrails** contra prompt injection (6 regras incl. Unicode bidi) e detector/redator de segredos e PII (AWS, GitHub, PEM, JWT, CPF, e-mail e entropia de Shannon `>= 4.25`).
  - **12 ferramentas em sandbox** (parser matemático sem `eval`, SQL `SELECT` somente leitura restrito a `ds_*`, filesystem virtual no SQLite, auditor JWT `alg:none`, forense de logs, estatística/outliers, SHA-256, preview Aegis Core) expostas também via **MCP JSON-RPC 2.0** (`POST /mcp` e `bin/synapse-mcp.mjs`).
  - **Console Web de 7 módulos** (Mission Console + Reasoning Trace Inspector, Memory & Knowledge Graph SVG interativo, Agentes, Tools & MCP Studio, Guardrails Red-Team Scanner, Traces & Eval Harness de 9 casos, Workspace & LLM Providers com cofre `AES-256-GCM`), tema escuro/claro e zero `innerHTML`.
  - CLI (`bin/synapse.mjs`), SDK JS/TS (`sdk/synapse-client.mjs` + `.d.ts`), capa `assets/social-preview.png` (`1280×640`), README bilíngue (EN/PT-BR), `SECURITY.md`, `docs/ARCHITECTURE.md`, `Dockerfile`, `docker-compose.yml`, `.devcontainer`, `scripts/bench.mjs`, `scripts/publicar-repo.sh` e testes (`tests/*.test.mjs`).
- Workflow CI `.github/workflows/synapse-ci.yml` e `.github/workflows/ci.yml` standalone.

### Alterado
- `README.md` e `index.html` (Kasula Hub) atualizados com destaque para o **Synapse**, mantendo **Aegis Core** e **Eclipse Zero** intactos.

## [0.3.1] - 2026-12-17

### Adicionado
- **Kit de Lançamento & Open Source do Aegis Core** (`projetos/aegis-core/`):
  - Capa oficial **Social Preview `1280×640`** (`assets/social-preview.png`) e diagrama visual do console (`assets/console-overview.svg`).
  - **README bilíngue** voltado a adoção global: `README.md` (inglês, com comparativo vs Temporal/n8n/Vault e benchmarks reais) e `README.pt-BR.md` (português).
  - Suíte reproduzível de benchmarks (`scripts/bench.mjs` / `npm run bench`): boot em `161.1 ms`, `80.8 MB` RSS, `34.322 ops/s` KMS encrypt, `70.831 ops/s` decrypt, `6.90 ms` para verificar 1.000 blocos SHA-256 e `8.6 ms` p50 em DAG de 9 nós.
  - Script `scripts/publicar-repo.sh` (`--dry-run` padrão, `--publish` para criar `kasulajunio/aegis-core`, configurar 15 topics, ativar Discussions e publicar Release `v1.0.0`).
  - Playbook `docs/LAUNCH_KIT.md` com calendário de 7 dias, posts prontos (TabNews, Show HN, Reddit, LinkedIn, X), roteiro de vídeo curto e listas `awesome-*`.
  - `.devcontainer/devcontainer.json` (GitHub Codespaces), `.github/workflows/ci.yml` (standalone), templates de Issue/PR, `CONTRIBUTING.md` e `ROADMAP.md`.

### Alterado
- `docs/perfil-github-readme.md`, `index.html` (Kasula Hub) e `README.md` atualizados com o novo destaque visual `social-preview.png` do **Aegis Core**.

## [0.3.0] - 2026-12-17

### Adicionado
- **AEGIS CORE** (`projetos/aegis-core/`): Control Plane enterprise *self-hosted* zero dependências em Node.js 22 + SQLite WAL, com:
  - Motor de workflows DAG assíncrono (validação por algoritmo de Kahn, 8 tipos de nó: `transform`, `condition`, `http`, `crypto`, `delay`, `approval`, `kv`, `notify`, *fan-out* paralelo, ramificação condicional, versionamento imutável com rollback, retries com *backoff* exponencial, *Circuit Breakers*, aprovações humanas HITL, DLQ e *replay* seletivo).
  - Cofre KMS com **Envelope Encryption AES-256-GCM** (KEK via `scrypt`, DEK único de 256 bits por versão, AAD multi-tenant, rotação, TTL, revelação auditada com justificativa e redação automática `[REDACTED:NOME]`).
  - Segurança & IAM: multi-tenant, RBAC de 4 níveis (`owner`/`admin`/`operator`/`viewer`), `scrypt` + JWT `HS256`, API Keys com escopo e hash SHA-256, webhooks de entrada `HMAC-SHA256` com janela anti-replay, `Idempotency-Key`, proteção SSRF e rate limiter *token-bucket*.
  - Trilha de auditoria imutável encadeada por **SHA-256** com verificador de integridade (`GET /api/v1/audit/verify`) e exportação NDJSON/CSV.
  - Console Web responsivo de 9 módulos (grafo SVG interativo com drag/zoom, Gantt waterfall, SSE autenticado via `fetch` stream, API Explorer OpenAPI 3.1, `Ctrl+K`, tema escuro/claro, zero `innerHTML`).
  - CLI (`bin/aegis.mjs`), SDK JS/TS (`sdk/aegis-client.mjs` + `.d.ts`), `Dockerfile` (non-root), `docker-compose.yml`, `SECURITY.md`, `docs/ARCHITECTURE.md` e suíte de testes (`tests/*.test.mjs`).
- Workflow CI `.github/workflows/aegis-core-ci.yml` (sintaxe, testes Node 22 e verificação de sinks inseguros).

### Alterado
- `README.md` e `index.html` (Kasula Hub) atualizados para destacar o **Aegis Core** como projeto principal.

## [0.2.0] - 2026-12-17

### Adicionado
- **ECLIPSE ZERO** (`projetos/eclipse-zero/`): jogo arcade orbital original de um toque criado do zero (HTML5 Canvas com brilho aditivo + Web Audio API procedural com filtro dinâmico/arpejo/hi-hat, 5 tipos de astro incluindo Buraco Negro, Portais de Warp, Foco Temporal slow-mo, Modo Hiper, Hangar com 6 naves desbloqueáveis, 4 biomas, Desafio do Dia, links de desafio `?seed=&target=`, ghost replay, Top 5 local, 8 medalhas, card PNG 1080×1080, arte de capa `assets/cover.png` e PWA offline com `sw.js`).
- **Kasula Hub** (`index.html`, `site/styles.css`, `site/data.js`, `site/app.js`, `assets/favicon.svg`, `.nojekyll`): painel web interativo, offline-first e *mobile-first* (tema escuro/claro) com destaque visual para o *Eclipse Zero*, busca e filtros dos 35 repositórios, sincronização opcional com a API pública do GitHub, gerador dinâmico de comandos `gh`, checklist de alertas salvo em `localStorage`, forja de novo projeto e cópia rápida do novo README de perfil.
- Arquivo `LICENSE` oficial (MIT).
- Banner próprio em `assets/banner.svg`.
- Nova estrutura limpa em português (`docs/README.md`, `docs/novo-projeto/`, `docs/decisoes/`).
- Auditoria completa dos 35 repositórios de `@kasulajunio` em `docs/github-inventario.md`.
- Modelo pronto de README de perfil em `docs/perfil-github-readme.md`.
- ADR `0001-reestruturacao-do-repositorio.md`.
- Script `scripts/check_docs.py` e workflow `.github/workflows/docs-check.yml` para validar links locais, colisões de maiúsculas/minúsculas e tags residuais do GitBook.
- Script `scripts/organizar-github.sh` (com `--dry-run` padrão) para atualizar metadados, arquivar inativos e apagar repositórios vazios com confirmação.
- `.gitignore` e `CONTRIBUTING.md`.

### Alterado
- `README.md` reescrito em português como hub central real da documentação e dos projetos ativos.

### Removido
- 41 arquivos do template padrão exportado do GitBook (`readme.md`, `api-reference/`, `changelog/`, `documentation/` e `help-center/`), incluindo a colisão de nome `README.md` / `readme.md`, a API fictícia *Petstore*, placeholders e links internos quebrados.

## [0.1.0] - 2026-08-30

### Adicionado
- Importação inicial do espaço GitBook (`kasula.gitbook.io/kasula-docs`) e primeiro `README.md`.
