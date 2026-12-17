<p align="center">
  <img src="./assets/social-preview.png" alt="SYNAPSE — AI Agent Kernel, Hybrid Memory & MCP Sandbox" width="100%">
</p>

<h1 align="center">SYNAPSE</h1>

<p align="center">
  <strong>Runtime de Agentes de IA local-first e zero-dependências em Node.js 22 + SQLite WAL.</strong><br>
  Kernel multi-agente ReAct &amp; Swarm · Memória híbrida BM25 + vetores RRF · Knowledge Graph · Firewall de prompt injection · Servidor MCP JSON-RPC 2.0 · Console Web com 7 módulos.
</p>

<p align="center">
  <a href="./README.md">English</a> ·
  <a href="./docs/ARCHITECTURE.md">Arquitetura</a> ·
  <a href="./SECURITY.md">Segurança</a> ·
  <a href="./LICENSE">Licença MIT</a>
</p>

---

## O que é o Synapse?

Um sistema operacional de agentes completo e auditável em **24 arquivos de runtime (~256 KB)** e **zero dependências npm** — roda 100% offline sem chave de API ou banco vetorial externo, e também se conecta a **Ollama** ou qualquer gateway **OpenAI-compatible** com credenciais cifradas em **AES-256-GCM**.

- **Kernel Multi-Agente (ReAct + Swarm):** 4 especialistas pré-configurados (**Nova**, **Cipher**, **Atlas**, **Mnemos**), com execução transparente passo a passo (Thought → Recall → Tool → Observation → Answer) e delegação colaborativa em modo Swarm via SSE em tempo real.
- **Memória Cognitiva Híbrida + Knowledge Graph:** combina **Okapi BM25**, vetores esparsos/densos de **256 dimensões** (signed feature hashing), **Reciprocal Rank Fusion (`k=40`)** e **decaimento de Ebbinghaus**, com extração automática de triplas e busca BFS no grafo + consolidação/deduplicação em um clique.
- **Firewall de Guardrails:** 6 regras de **prompt injection** (override, prompt leak, role hijack, delimiter spoofing, exfiltração, Unicode bidi) e detecção/redação de segredos e PII (AWS, GitHub, PEM, JWT, CPF, e-mail e entropia de Shannon `>= 4.25`).
- **12 Tools em Sandbox + Servidor MCP (stdio e HTTP):** parser matemático recursivo sem `eval`, SQL `SELECT` somente leitura restrito às tabelas `ds_*`, filesystem virtual no SQLite, auditor de JWT (`alg:none`), análise forense de logs, estatística/outliers, SHA-256 e integração preview com o **Aegis Core** — tudo exposto em `POST /mcp` e `bin/synapse-mcp.mjs`.
- **Console Web com 7 telas:** Mission Console + Reasoning Trace Inspector, Memory & Knowledge Graph SVG interativo (arraste e zoom), Agentes, Tools & MCP Studio, Guardrails Red-Team Scanner, Traces & Eval Harness (9 casos) e Workspace & LLM Providers.

## Início rápido

Requer **Node.js 22+**. Não precisa rodar `npm install`.

```bash
git clone https://github.com/kasulajunio/kasula-docs.git
cd kasula-docs/projetos/synapse
SYNAPSE_LOCAL_MODE=true npm start
```

Acesse **`http://127.0.0.1:8090`**. Em `SYNAPSE_LOCAL_MODE=true` o console abre direto sem tela de login com agentes, memórias, grafo e logs prontos para testar. Em produção, defina `SYNAPSE_LOCAL_MODE=false` e `SYNAPSE_API_KEY` (veja [`.env.example`](./.env.example)).

## Benchmarks reais

Medido com `npm run bench` em **Node v22.22.3 · linux x64 · 2 vCPU** (SQLite em memória):

| Métrica | Resultado |
| --- | ---: |
| Cold boot + schema SQLite + seed | **64.5 ms** |
| Memória residente (RSS) | **65.8 MB** |
| Embedding híbrido 256-dim (5.000 ops) | **71,390 ops/s** |
| Busca híbrida BM25 + Vetor + RRF (500 docs) | **4.31 ms/query** |
| Firewall Guardrails (3.000 scans) | **102,203 scans/s** |
| Suíte Agent Eval (9/9 casos) | **61.1 ms total** |

## Testes e publicação em repo próprio

```bash
npm test
./scripts/publicar-repo.sh --dry-run
./scripts/publicar-repo.sh --execute
```
