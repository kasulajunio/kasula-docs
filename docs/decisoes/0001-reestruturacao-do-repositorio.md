# ADR 0001 — Reestruturação do repositório e remoção do template GitBook

- **Data:** 2026-12-17
- **Status:** Aceito

## Contexto

Na importação inicial de `kasula-docs` (30/08/2026), 41 dos 42 arquivos do repositório eram cópias literais do template de onboarding do GitBook — incluindo a API fictícia *Petstore*, 4 entradas idênticas de changelog com cabeçalho residual `llms.txt`, 47 links internos `/pages/<id>`, 31 caminhos `/kasula-docs/...`, 1 link `broken://`, tags proprietárias do GitBook em 31 arquivos e uma colisão de nomes `README.md` / `readme.md` na raiz (que quebra clones em Windows e macOS). Além disso, o badge indicava licença MIT sem que o arquivo `LICENSE` existisse.

## Decisão

1. **Remover os 41 arquivos do template GitBook** (`readme.md`, `api-reference/`, `changelog/`, `documentation/` e `help-center/`). O conteúdo anterior permanece recuperável pelo histórico Git no commit `f32da62`.
2. **Adotar Markdown padrão do GitHub (GFM)** em português do Brasil, sem tags proprietárias de plataformas externas.
3. **Transformar `kasula-docs` em central real** de documentação, inventário da conta `@kasulajunio` e base inicial para o próximo projeto do zero.
4. **Adicionar proteção automatizada** via `scripts/check_docs.py` e workflow `docs-check.yml` para impedir colisões *case-insensitive*, links locais quebrados e resquícios de sintaxe GitBook.
5. **Adicionar `LICENSE` MIT** para alinhar o repositório à licença declarada.

## Consequências

- **Positivas:** repositório limpo, legível diretamente no GitHub, seguro para clonar em qualquer sistema operacional (Linux, Termux, Windows, macOS) e pronto para crescer com documentação real.
- **Trade-offs:** caso no futuro queira voltar a publicar via GitBook Git Sync, será necessário criar um `SUMMARY.md` apontando para os arquivos reais em `docs/`.
