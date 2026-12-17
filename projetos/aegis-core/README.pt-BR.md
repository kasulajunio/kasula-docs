<p align="center">
  <img src="assets/social-preview.png" alt="Aegis Core — Control Plane Enterprise Self-Hosted" width="100%">
</p>

<h1 align="center">Aegis Core</h1>

<p align="center">
  <strong>Control Plane enterprise <em>self-hosted</em> para workflows DAG, cofre KMS AES-256-GCM, RBAC e auditoria SHA-256 imutável — em ~444 KB de Node.js 22 + SQLite WAL com zero dependências.</strong>
</p>

<p align="center">
  <a href="README.md">🇺🇸 English</a> · <strong>🇧🇷 Português</strong> ·
  <a href="docs/ARCHITECTURE.md">Arquitetura</a> ·
  <a href="SECURITY.md">Segurança</a> ·
  <a href="ROADMAP.md">Roadmap</a> ·
  <a href="docs/LAUNCH_KIT.md">Kit de Lançamento</a>
</p>

---

## Por que o Aegis Core existe?

Rodar automação confiável em produção geralmente obriga você a subir e manter **4 ou mais serviços separados** — motor de workflow (mais Redis/Kafka), cofre de segredos, gateway RBAC e pipeline de auditoria — consumindo gigabytes de RAM antes mesmo de executar o primeiro job.

O **Aegis Core** reúne o essencial de **Temporal**, **HashiCorp Vault** e **SIEM auditável** em **um único processo Node.js 22 com zero dependências externas**, usando `node:sqlite` (WAL) e `node:crypto` nativos:

* **Sem `npm install`** — 39 arquivos de código-fonte (`~444 KB` no total: backend, console web de 9 módulos, CLI e SDK TypeScript).
* **Sobe em `161 ms`** e consome **`~81 MB` de RAM em repouso** — roda em Docker, VPS barata, CI ou até no Android/Termux.
* **Segurança por padrão** — *envelope encryption* AES-256-GCM, `scrypt`, JWT `HS256` (rejeita `alg: none`), API Keys com escopo e hash SHA-256, webhooks `HMAC-SHA256` anti-replay, proteção SSRF e console web com **zero `innerHTML`**.

<p align="center">
  <img src="assets/console-overview.svg" alt="Visão geral do Console Web do Aegis Core" width="100%">
</p>

---

## Teste em 10 segundos

Requer **Node.js `>= 22.5.0`**.

```bash
cd projetos/aegis-core
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start
```

Abra **`http://127.0.0.1:8080`** e clique em **Owner**, **Operator** ou **Viewer** na tela de login para testar o RBAC ao vivo, com **2 tenants isolados**, **4 segredos criptografados** e **3 pipelines enterprise** prontos.

### Docker (produção)

```bash
export AEGIS_MASTER_KEY="$(node bin/aegis.mjs keygen)"
docker compose up -d --build
```

### Termux (Android)

```bash
pkg install nodejs-lts
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true node --no-warnings src/index.mjs
```

---

## Comparativo rápido

| Recurso | **Aegis Core** | Temporal | n8n | HashiCorp Vault |
| --- | :---: | :---: | :---: | :---: |
| Processo único, zero deps npm | **Sim** | Não | Não | Sim (Go) |
| Banco/broker externo obrigatório | **Nenhum (SQLite WAL)** | Postgres/Cassandra | Opcional | Opcional |
| Workflows DAG + retries + replay | **Sim** | Sim | Parcial | Não |
| Aprovações humanas (HITL) | **Nativo** | Via código | Sim | Não |
| Cofre KMS com Envelope Encryption | **Nativo** | Não | Só credenciais | Sim |
| Auditoria encadeada SHA-256 | **Nativo** | Não | Não | Backend externo |
| RBAC multi-tenant + API keys | **Nativo (MIT)** | Enterprise | Enterprise | Sim |

---

## Benchmarks reais (`npm run bench`)

Medido em **Node.js v22.22.3 · Linux x64 · 2 vCPU (Intel Xeon @ 2.60 GHz)** com SQLite em memória:

| Métrica | Resultado |
| --- | ---: |
| Boot frio + migração SQLite + `scrypt` KEK + seed | **161.1 ms** |
| Memória residente (RSS em repouso) | **80.8 MB** |
| Criptografia KMS envelope (AES-256-GCM, 2.000 ops) | **34.322 ops/s** (`0.029 ms/op`) |
| Descriptografia KMS envelope (AES-256-GCM, 2.000 ops) | **70.831 ops/s** (`0.014 ms/op`) |
| Escrita no Audit Ledger (1.000 blocos SHA-256) | **51.171 blocos/s** |
| Verificação completa da cadeia (1.000 blocos) | **6.90 ms** |
| Workflow DAG de 9 nós ponta a ponta (p50 / p95) | **8.6 ms / 25.7 ms** |

---

## Testes, CLI e SDK

```bash
npm test                                    # 13/13 testes (unitários + integração + segurança)
npm run bench                               # Reproduz os benchmarks acima
node bin/aegis.mjs keygen                   # Gera AEGIS_MASTER_KEY (256-bit hex)
node bin/aegis.mjs audit verify             # Valida integridade SHA-256 da cadeia
```

Veja exemplos completos da CLI e do SDK em [`README.md`](README.md), arquitetura em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) e checklist de segurança em [`SECURITY.md`](SECURITY.md).

## Publicar como repositório próprio e divulgar

* **Script de publicação 1-comando:** `bash scripts/publicar-repo.sh` (roda em `--dry-run` por padrão; use `--publish` no Termux/PC para criar `kasulajunio/aegis-core`, configurar os 15 topics e lançar a release `v1.0.0`).
* **Kit de lançamento orgânico:** [`docs/LAUNCH_KIT.md`](docs/LAUNCH_KIT.md) com posts prontos para Show HN, TabNews, Reddit, LinkedIn, X, Dev.to e roteiro de vídeo curto.

## Licença

MIT — veja [`LICENSE`](LICENSE). Criado por **Fabio7X (Fris Black Estúdio)**.
