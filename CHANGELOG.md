# Changelog

Todas as mudanças relevantes deste repositório são registradas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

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
