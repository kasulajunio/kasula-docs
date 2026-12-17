# Changelog

Todas as mudanças relevantes deste repositório são registradas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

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
