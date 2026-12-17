![Kasula Docs — Central de Documentação](assets/banner.svg)

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/Licen%C3%A7a-MIT-80d8a5?style=flat-square" alt="Licença MIT"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/Status-Base%20limpa-a7f9ee?style=flat-square" alt="Status: Base limpa"></a>
  <a href="docs/github-inventario.md"><img src="https://img.shields.io/badge/GitHub-35%20reposit%C3%B3rios%20auditados-eab75b?style=flat-square" alt="35 repositórios auditados"></a>
  <a href="https://github.com/kasulajunio/kasula-docs/actions/workflows/docs-check.yml"><img src="https://img.shields.io/badge/Docs%20Check-Python%20CI-1f2f36?style=flat-square" alt="Docs Check"></a>
</p>

## Sobre este repositório

**Kasula Docs** é a central de documentação de **[Fabio7X](https://github.com/kasulajunio)** (Fris Black Estúdio).

Em dezembro de 2026 o repositório foi totalmente limpo — os antigos arquivos de exemplo exportados do template do GitBook (incluindo a API fictícia *Petstore*, links quebrados e a colisão `README.md` / `readme.md`) foram removidos para dar lugar a uma base enxuta, em português e compatível com GitHub puro, pronta para receber o próximo projeto do zero.

> O histórico anterior continua preservado no Git (commit `f32da62`).

---

## Navegação rápida

| Documento | Para que serve |
| --- | --- |
| [Índice da documentação](docs/README.md) | Visão geral de tudo dentro de `docs/` |
| [Kasula Hub (painel web)](index.html) | App interativo offline-first para filtrar os 35 repos, gerar comandos `gh` e criar novo projeto |
| [SYNAPSE (AI Agent Runtime)](projetos/synapse/README.md) | Runtime multi-agente local-first zero dependências: kernel ReAct & Swarm, memória híbrida BM25 + vetores RRF, Knowledge Graph, firewall de prompt injection, servidor MCP JSON-RPC 2.0, 12 tools sandbox e console web de 7 telas ([PT-BR](projetos/synapse/README.pt-BR.md)) |
| [AEGIS CORE (software enterprise)](projetos/aegis-core/README.md) | Control Plane self-hosted: orquestrador DAG, cofre KMS AES-256-GCM, RBAC, auditoria SHA-256, SSE, OpenAPI 3.1, CLI e SDK ([PT-BR](projetos/aegis-core/README.pt-BR.md)) |
| [Kit de Lançamento (Aegis Core)](projetos/aegis-core/docs/LAUNCH_KIT.md) | Playbook de crescimento orgânico, posts prontos (TabNews, Show HN, Reddit, LinkedIn, X) e script `publicar-repo.sh` |
| [ECLIPSE ZERO (jogo original)](projetos/eclipse-zero/README.md) | Arcade orbital 1-toque em Canvas + Web Audio API, desafio diário, ghost replay e card PNG |
| [Inventário do GitHub](docs/github-inventario.md) | Auditoria completa dos 35 repositórios de `@kasulajunio`, alertas e plano de limpeza |
| [Novo README de perfil](docs/perfil-github-readme.md) | Modelo pronto para atualizar `kasulajunio/kasulajunio` |
| [Briefing do novo projeto](docs/novo-projeto/briefing.md) | Ficha de 1 página para começar um projeto do zero |
| [Arquitetura do novo projeto](docs/novo-projeto/arquitetura.md) | Template técnico com diagrama Mermaid |
| [Roadmap do novo projeto](docs/novo-projeto/roadmap.md) | Planejamento por marcos (`v0.1`, `v0.2`, `v1.0`) |
| [ADR 0001 — Reestruturação](docs/decisoes/0001-reestruturacao-do-repositorio.md) | Registro da decisão de limpeza do repositório |
| [Changelog](CHANGELOG.md) | Histórico real de mudanças |
| [Como contribuir](CONTRIBUTING.md) | Padrões e validação local da documentação |

---

## Estrutura do repositório

```text
kasula-docs/
├── .github/workflows/
│   ├── aegis-core-ci.yml                     # Testa o Aegis Core no Node.js 22
│   ├── docs-check.yml                        # Valida links, nomes e sintaxe no CI
│   └── synapse-ci.yml                        # Testa o Synapse e roda benchmark no Node.js 22
├── .nojekyll                                 # Publicação direta no GitHub Pages
├── assets/
│   ├── banner.svg                            # Banner do repositório
│   └── favicon.svg                           # Ícone do Kasula Hub
├── docs/
│   ├── README.md                             # Índice da documentação
│   ├── github-inventario.md                  # Auditoria dos 35 repos e plano de ação
│   ├── perfil-github-readme.md               # README pronto para o perfil @kasulajunio
│   ├── decisoes/
│   │   └── 0001-reestruturacao-do-repositorio.md
│   └── novo-projeto/
│       ├── briefing.md
│       ├── arquitetura.md
│       └── roadmap.md
├── projetos/
│   ├── aegis-core/                           # Control Plane enterprise (DAG, KMS AES-256-GCM, RBAC, Audit SHA-256)
│   ├── eclipse-zero/                         # Arcade orbital 1-toque (pasta autossuficiente)
│   └── synapse/                              # AI Agent Runtime (ReAct/Swarm, BM25+RRF, KG, Guardrails, MCP)
├── scripts/
│   ├── check_docs.py                         # Verificador automático de Markdown (stdlib)
│   └── organizar-github.sh                   # Script seguro (dry-run) para organizar a conta via gh
├── site/
│   ├── app.js                                # Lógica do Kasula Hub (zero dependências)
│   ├── data.js                               # Snapshot auditado dos 35 repositórios
│   └── styles.css                            # Tema escuro/claro mobile-first
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
├── README.md
└── index.html                                # Painel interativo Kasula Hub
```

---

## Projetos em destaque (`@kasulajunio`)

Abaixo estão os principais projetos ativos do perfil. A lista completa com todos os 35 repositórios (incluindo demos, itens a arquivar e candidatos à exclusão) está em [docs/github-inventario.md](docs/github-inventario.md).

### Apps, Lojas e Produtividade
| Projeto | Descrição | Online |
| --- | --- | --- |
| [loja-zero-dois](https://github.com/kasulajunio/loja-zero-dois) | Catálogo público independente de apps e jogos Android (com APK em releases) | [Abrir](https://kasulajunio.github.io/loja-zero-dois/) |
| [desenha-junto](https://github.com/kasulajunio/desenha-junto) | Quadro colaborativo com desenho e conversa em tempo real | [Abrir](https://kasulajunio.github.io/desenha-junto/) |
| [lumen-focus](https://github.com/kasulajunio/lumen-focus) | App web offline-first de foco com intenções e timer de 25 min | — |
| [ponto-de-ia](https://github.com/kasulajunio/ponto-de-ia) | Painel mobile-first para organizar tarefas, fontes e prompts de IA | [Abrir](https://kasulajunio.github.io/ponto-de-ia/) |

### Jogos Web e Android
| Projeto | Descrição | Online |
| --- | --- | --- |
| [grimorio-das-cinzas](https://github.com/kasulajunio/grimorio-das-cinzas) | Protótipo de FPS original de magia para navegador e celular | [Abrir](https://kasulajunio.github.io/grimorio-das-cinzas/) |
| [arco-de-papel-jogo](https://github.com/kasulajunio/arco-de-papel-jogo) | Jogo web gratuito de matemática e arco e flecha | [Abrir](https://kasulajunio.github.io/arco-de-papel-jogo/) |
| [aether-blocks-android](https://github.com/kasulajunio/aether-blocks-android) | Protótipo Android original em Java de sandbox e combate anime | — |
| [TOQI-LAB](https://github.com/kasulajunio/TOQI-LAB) | Laboratório colaborativo de jogos web (protótipo *MARÉ ZERO*) | [Abrir](https://kasulajunio.github.io/TOQI-LAB/) |

### IA, Segurança e Termux
| Projeto | Descrição | Online |
| --- | --- | --- |
| [R.P-AI](https://github.com/kasulajunio/R.P-AI) | Motor modular em Python (notas, tarefas, SQLite, diagnóstico e backup) | — |
| [fris-reverse](https://github.com/kasulajunio/fris-reverse) | Análise estática de APK Android orientada a evidências + MCP local | — |
| [fris-ai-studio-online](https://github.com/kasulajunio/fris-ai-studio-online) | Interface web para orquestração de IAs na criação de projetos | [Abrir](https://kasulajunio.github.io/fris-ai-studio-online/) |
| [guia-hacking-etico](https://github.com/kasulajunio/guia-hacking-etico) | Curadoria em português de segurança defensiva e hacking ético | — |
| [termux-dev-toolkit](https://github.com/kasulajunio/termux-dev-toolkit) | Scripts prontos para Termux e Linux em português | — |

### Estúdio, Conteúdo e Comunidade
| Projeto | Descrição | Online |
| --- | --- | --- |
| [coroa-viva](https://github.com/kasulajunio/coroa-viva) | Site de apresentação do Fris Black Estúdio (antigo Coroa Viva) | [Abrir](https://kasulajunio.github.io/coroa-viva/) |
| [cronicas-de-fabio](https://github.com/kasulajunio/cronicas-de-fabio) | Crônicas autorais de Fábio Pereira de Jesus | [Abrir](https://kasulajunio.github.io/cronicas-de-fabio/) |
| [fris-black-comunidade](https://github.com/kasulajunio/fris-black-comunidade) | Comunidade pública *Brasil em Pauta* (debates e sugestões) | — |
| [kasulajunio](https://github.com/kasulajunio/kasulajunio) | Repositório especial do perfil no GitHub | [Perfil](https://github.com/kasulajunio) |

---

## Como usar os scripts

### 1. Validar a documentação localmente
Não precisa instalar pacotes externos (usa apenas Python 3):

```bash
python3 scripts/check_docs.py
```

### 2. Organizar a conta no GitHub (Termux / Linux)
Simula primeiro sem alterar nada (`dry-run` é o padrão):

```bash
bash scripts/organizar-github.sh
```

Para aplicar apenas metadados (descrições, links de GitHub Pages e *topics* — 100% reversível):

```bash
bash scripts/organizar-github.sh --apply-metadata
```

Consulte [docs/github-inventario.md](docs/github-inventario.md) antes de rodar `--archive-inactive` ou `--delete-empty`.

---

## Licença

Distribuído sob a licença **MIT**. Veja [LICENSE](LICENSE).
