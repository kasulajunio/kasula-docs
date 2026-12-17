# Inventário do GitHub — `@kasulajunio`

Auditoria completa dos **35 repositórios públicos** da conta [`kasulajunio`](https://github.com/kasulajunio), levantada em **17/12/2026**.

> **Por que a conta ainda não foi alterada diretamente?**
> O token da integração GitHub usada neste ambiente tem permissão restrita: chamadas administrativas da API (`PATCH` de descrição/homepage/arquivamento, `PUT` de *topics* e `DELETE` de repositório) retornam `HTTP 403 — Resource not accessible by integration`. Por isso, nenhum repositório externo foi modificado ou apagado aqui; em vez disso, o plano abaixo e o script [`scripts/organizar-github.sh`](../scripts/organizar-github.sh) deixam tudo pronto para você aplicar em segundos no Termux ou Linux com `gh`.

---

## Resumo numérico

| Categoria | Quantidade |
| --- | :---: |
| Total de repositórios públicos | **35** |
| Repositórios sem *topics* (tags) | **34** (apenas `guia-hacking-etico` possui) |
| Repositórios sem descrição | **3** (`lumen-focus`, `PlayGround`, `fris-dev-mod-oficial`) |
| Sites ativos no GitHub Pages sem `homepage` configurada | **9** (mais 2 com jogo apagado) |
| **Grupo A** — Prontos para apagar (vazios / fork sem commits / jogo apagado) | **5** |
| **Grupo B** — Arquivar ou revisar antes de apagar | **5** |
| **Grupo C** — Demos e experimentos pequenos | **8** |
| **Grupo D** — Projetos principais para manter | **17** |

---

## Alertas prioritários

1. **`R.P-AI` está público, mas a descrição diz "privado":** a descrição atual é *"Repositório oficial privado de Fabio..."*, porém a visibilidade é `public` (com licença MIT e código principal na branch `feat/official-foundation`). Decida se quer mudar para **Private** em *Settings → Danger Zone* ou remover a palavra *"privado"* da descrição.
2. **`coroa-viva` está com descrição desatualizada:** no GitHub aparece *"Guia local de Coroa Vermelha e Porto Seguro"*, mas o `README.md` atual diz que o repositório virou o **site de apresentação do Fris Black Estúdio**.
3. **`PlayGround` ocupa ~25 MB e esconde um app Android:** na branch `main` há só um `README.md` (criado via OMGithub.com, com workflow do OpenCode desativado), mas na branch `opencode-checkpoints/1` existe um projeto Android em `fris-black/` (`build.gradle.kts`, `app/`, `FRIS_BLACK.md`, além das pastas `.gradle/` e `build/` que inflam o tamanho). **Não apague sem antes salvar `fris-black/`** se ainda precisar dele.
4. **`desenha-junto` tem arquivo solto de teste:** existe um arquivo `teste.txt` (4 bytes, conteúdo `"olá"`) na raiz.
5. **Perfil `@kasulajunio` incompleto:** os campos `name`, `bio`, `location` e `blog` estão vazios.
6. **GitHub Pages em repositórios esvaziados:** `mundo-blocos-camera` e `controle-com-a-mao` continuam com Pages publicado, mas os jogos já foram apagados no último commit.
7. **`TOQI-LAB` publicado sem jogo jogável:** o `README.md` informa que *MARÉ ZERO* ainda não está jogável neste repositório, embora o GitHub Pages esteja ativo.

---

## Grupo A — Prontos para apagar (5)

Repositórios sem código útil na branch principal. Todos estão no bloco `--delete-empty` de [`scripts/organizar-github.sh`](../scripts/organizar-github.sh).

| Repositório | Último push | Tamanho | Motivo |
| --- | :---: | :---: | --- |
| `alldo-barbearia-demo` | 2026-11-24 | 0 KB | 100% vazio (0 commits, 0 branches, 0 stars) |
| `laboratorios-sql-seguros` | 2026-09-20 | 0 KB | 100% vazio (0 commits, 0 branches, 0 stars) |
| `mundo-blocos-camera` | 2026-10-25 | 2 KB | Só `README.md` de 62 bytes; último commit: *"Apagar jogo mundo blocos"* |
| `controle-com-a-mao` | 2026-10-25 | 13 KB | Só `README.md` de 61 bytes; último commit: *"Apagar jogo controle com a mão"* |
| `go-tcg-storage` | 2026-03-27 | 3.486 KB | Fork já arquivado de `open-source-firmware/go-tcg-storage`, **0 commits à frente** (32 atrás) |

> **Nota:** o histórico antigo de `mundo-blocos-camera` e `controle-com-a-mao` ainda existe em commits anteriores. Se quiser preservar como lembrança, use `--archive-inactive` em vez de `--delete-empty`.

---

## Grupo B — Arquivar ou revisar antes de apagar (5)

Não foram colocados em exclusão automática porque têm estrela, issues, documentação ou código em outra branch.

| Repositório | Último push | Tamanho | Situação atual |
| --- | :---: | :---: | --- |
| `lendas-da-lua` | 2026-09-18 | 0 KB | Tem **1 estrela**, 1 commit e apenas `README.md` (cita `index.html` e `game.html`, que não estão no repo) |
| `fris-dev-mod-oficial` | 2026-10-31 | 0 KB | Apenas 1 commit com `README.md` de preparação ("em estruturação") |
| `scope-recon` | 2026-10-26 | 6 KB | Apenas `README.md` e `pyproject.toml`; sem código Python |
| `github-achievement-lab` | 2026-10-30 | 29 KB | Laboratório de conquistas do GitHub com docs e 5 issues/PRs |
| `PlayGround` | 2026-10-25 | 25.673 KB | `main` só tem `README.md`, mas `opencode-checkpoints/1` guarda o projeto Android `fris-black/` |

---

## Grupo C — Demos e experimentos pequenos (8)

Páginas/protótipos reais (maioria HTML de arquivo único). Vale manter com *topics* `experimento`/`demo` ou arquivar os que você não pretende continuar.

| Repositório | Último push | Linguagem | Resumo |
| --- | :---: | :---: | --- |
| `TOQI-LAB` | 2026-11-18 | HTML | Lab de jogos web (*MARÉ ZERO*, em construção; Pages ativo) |
| `bruno-imports-demo-site` | 2026-11-02 | HTML | Demo pública com dados fictícios |
| `mission-control-cabralia` | 2026-11-02 | HTML | Painel educativo da ISS e foto astronômica do dia |
| `cabralia-space-archive` | 2026-11-02 | HTML | Arquivo comunitário de observações da Costa do Descobrimento |
| `neon-grid-3d` | 2026-11-02 | HTML | Mundo virtual 3D local com painel cyberpunk educativo |
| `blackbox-privacidade` | 2026-11-02 | HTML | Painel educativo local de privacidade do navegador |
| `terra-fronteira` | 2026-11-01 | HTML | Sandbox voxel 3D procedural |
| `vigil-ruina` | 2026-11-01 | HTML | Roguelike de ação para navegador |

---

## Grupo D — Projetos principais para manter (17)

| Repositório | Último push | Linguagem | Pages | Sugestão de destaque (Pin) |
| --- | :---: | :---: | :---: | :---: |
| `loja-zero-dois` | 2026-12-05 | HTML | Sim | Sim |
| `coroa-viva` | 2026-11-11 | HTML | Sim | Sim |
| `desenha-junto` | 2026-11-24 | HTML | Sim | — |
| `grimorio-das-cinzas` | 2026-11-04 | HTML | Sim | Sim |
| `arco-de-papel-jogo` | 2026-11-11 | HTML | Sim | — |
| `aether-blocks-android` | 2026-11-02 | Java | Não | — |
| `R.P-AI` | 2026-11-04 | Python* | Não | Revisar visibilidade |
| `fris-reverse` | 2026-11-03 | Python | Não | Sim |
| `fris-ai-studio-online` | 2026-11-02 | HTML | Sim | — |
| `ponto-de-ia` | 2026-10-25 | HTML | Sim | — |
| `lumen-focus` | 2026-09-24 | HTML | Não | — |
| `cronicas-de-fabio` | 2026-09-29 | HTML | Sim | — |
| `fris-black-comunidade` | 2026-10-30 | Markdown | Não | — |
| `termux-dev-toolkit` | 2026-08-30 | Python | Não | Sim |
| `guia-hacking-etico` | 2026-08-19 | Python | Não | Sim |
| `kasula-docs` | 2026-08-30 | Markdown | Não | Central de docs |
| `kasulajunio` | 2026-11-01 | Markdown | Não | README do perfil |

*\*Em `R.P-AI`, o código Python está na branch `feat/official-foundation` (a `main` contém apenas documentação).*

---

## Como aplicar a organização

No Termux ou Linux, com o [GitHub CLI (`gh`)](https://cli.github.com/) autenticado na sua conta:

```bash
# 1. Conferir o que será feito (não altera nada)
bash scripts/organizar-github.sh

# 2. Aplicar descrições, links de GitHub Pages e topics (100% reversível)
bash scripts/organizar-github.sh --apply-metadata

# 3. Arquivar os repositórios inativos dos Grupos A e B (100% reversível)
bash scripts/organizar-github.sh --archive-inactive

# 4. (Opcional) Apagar permanentemente apenas os 5 do Grupo A
gh auth refresh -h github.com -s delete_repo
bash scripts/organizar-github.sh --delete-empty
```

Depois, se quiser atualizar a vitrine do seu perfil:
1. Copie o conteúdo de [`docs/perfil-github-readme.md`](perfil-github-readme.md) para o `README.md` de `kasulajunio/kasulajunio`.
2. Preencha seu **Nome**, **Bio** e **Localização** em *Settings → Profile* no GitHub.
3. Fixe (*Pin*) até 6 repositórios principais no topo do perfil.
