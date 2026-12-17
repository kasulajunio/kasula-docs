# Arquitetura — Aegis Core

## Visão Geral do Control Plane

```mermaid
flowchart LR
  subgraph Clients["Clientes"]
    UI["Web Console SPA\n(Zero-dep · DOM API)"]
    CLI["CLI (bin/aegis.mjs)"]
    SDK["JS/TS SDK"]
    EXT["Webhooks Externos\n(HMAC-SHA256)"]
  end

  subgraph Edge["Camada HTTP (src/api)"]
    RL["Token-Bucket\nRate Limiter"]
    AUTH["Auth (JWT HS256 /\nAPI Key SHA-256)"]
    RBAC["RBAC & Scopes"]
    IDEM["Idempotency Guard"]
  end

  subgraph Core["Núcleo (src/core)"]
    DAG["Validador DAG\n(Kahn Cycle Check)"]
    ENG["Workflow Engine\n(Async Fan-out / Retry / Replay)"]
    VM["Sandbox node:vm\n(transform / condition)"]
    CB["Circuit Breaker\n+ SSRF Guard"]
    SCH["Scheduler"]
    BUS["Event Bus (SSE)"]
    AUD["Audit Ledger\n(SHA-256 Chain)"]
  end

  subgraph Crypto["Criptografia (src/crypto)"]
    KMS["Envelope KMS\n(scrypt KEK + AES-256-GCM DEK)"]
    RED["Redaction Engine"]
  end

  subgraph Store["Persistência (src/db)"]
    DB[("SQLite WAL\n17 tabelas versionadas")]
  end

  UI & CLI & SDK --> RL --> AUTH --> RBAC --> IDEM
  EXT --> RL --> IDEM
  IDEM --> ENG & DAG & KMS & AUD
  SCH --> ENG
  ENG --> VM & CB & KMS & RED & BUS & AUD
  ENG & KMS & AUD --> DB
  BUS -. "fetch SSE stream" .-> UI
```

## Envelope Encryption (Secrets Vault)

```mermaid
sequenceDiagram
  participant A as Admin (API)
  participant K as KMS (src/crypto/kms.mjs)
  participant D as SQLite (secret_versions)

  A->>K: encrypt(plaintext, aad="tenant:ns:name:v2")
  K->>K: Gera DEK aleatório (256-bit)
  K->>K: ct = AES-256-GCM(DEK, iv1, plaintext, aad+":data")
  K->>K: wdek = AES-256-GCM(KEK, iv2, DEK, aad+":dek")
  K->>K: Zera DEK da memória (dek.fill(0))
  K->>D: Persiste {v, kid, wdek, div, dtag, ct, iv, tag}
  Note over D: Nenhum plaintext nem DEK puro é gravado em disco
```

## Ciclo de Vida de uma Execução (DAG)

1. **`POST /api/v1/workflows/:id/runs`** (ou `/hooks/:slug` ou `Scheduler`): valida `Idempotency-Key`, fixa a execução na `workflow_version` atual e cria os registros `runs` + `step_runs` dentro de uma transação SQLite.
2. **Escalonamento paralelo:** a engine avalia nós `pending` cujas dependências estejam `succeeded` ou `skipped`, propaga desvios condicionais (`when`) e dispara os prontos concorrentemente até `AEGIS_MAX_CONCURRENCY`.
3. **Execução segura:** templates `{{secret.NAME}}` são descriptografados sob demanda; cada valor entra no mapa `usedSecrets` e passa por `redactValue()` antes de qualquer gravação em banco ou publicação SSE.
4. **Resiliência:** falhas transitórias acionam retry com *backoff* exponencial + *jitter*. Steps `http` atualizam o registro de *Circuit Breaker* por endpoint (`CLOSED → OPEN → HALF_OPEN`).
5. **Human-in-the-Loop (HITL):** nós do tipo `approval` pausam o pipeline em `waiting_approval` e emitem `approval.requested`. Ao aprovar, o nó é concluído e a engine retoma os dependentes automaticamente.
6. **DLQ & Replay:** falhas terminais registram entrada na `dlq_items`. O comando `replay` cria uma nova execução com `parent_run_id`, reutiliza os nós `succeeded` a montante e reexecuta apenas o nó com falha e seus dependentes (calculados via busca em profundidade no grafo).

## Cadeia de Auditoria Imutável

Cada bloco `seq` armazena:

```text
entry_hash = SHA-256(
  prev_hash | seq | created_at | tenant_id | actor_id | action | resource_type | resource_id | payload_json
)
```

O bloco `1` referencia o *genesis hash* (`0000...` — 64 zeros). `GET /api/v1/audit/verify` percorre a tabela inteira em ordem crescente e detecta qualquer alteração de campo, lacuna de sequência ou forja de `prev_hash`.
