# Changelog

Todas as mudanças relevantes deste repositório são registradas aqui.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.2.0] - 2026-12-17

### Adicionado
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
