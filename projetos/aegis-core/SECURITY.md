# Segurança — Aegis Core

## Modelo Criptográfico

| Camada | Algoritmo / Parâmetro | Finalidade |
| --- | --- | --- |
| Derivação da KEK | `scrypt` (`N=16384, r=8, p=1`, 32 bytes) | Deriva a *Key Encryption Key* a partir de `AEGIS_MASTER_KEY` |
| Criptografia de segredos | **Envelope Encryption AES-256-GCM** | Cada versão de segredo gera um DEK aleatório de 256 bits, IV único de 96 bits e tag de 128 bits |
| Autenticação de contexto (AAD) | `${tenantId}:${namespace}:${name}:v${version}` | Impede *ciphertext transplant* entre tenants, namespaces ou versões |
| Derivação de chave JWT | `HKDF-SHA256` (quando `AEGIS_JWT_SECRET` é omitido) | Separação criptográfica entre KEK do Vault e assinatura de sessão |
| Senhas de usuários | `scrypt` + salt aleatório de 16 bytes + `timingSafeEqual` | Resistência a força bruta e *timing attacks* |
| Tokens de sessão | JWT `HS256` com `iat`, `exp`, `jti` e rejeição explícita de `alg: none` | Sessões stateless com TTL configurável |
| API Keys | 24 bytes CSPRNG (`agk_live_...`), armazenadas apenas como **SHA-256** | Exibidas uma única vez na emissão; suporte a escopos e revogação |
| Webhooks de entrada | `HMAC-SHA256(secret, "${timestamp}.${rawBody}")` | Verificação em tempo constante + janela de ±300s contra *replay* |
| Trilha de auditoria | Cadeia linear `SHA-256` (`prev_hash \| seq \| ...`) | Detecção determinística de adulteração ou remoção de blocos |
| Redação em logs | Substituição recursiva (texto puro e URL-encoded) | Substitui segredos por `[REDACTED:NOME]` antes de persistir no SQLite ou emitir via SSE |

## Proteções de Aplicação

* **RBAC multi-tenant (`owner` > `admin` > `operator` > `viewer`):** todas as consultas SQL filtram explicitamente por `tenant_id`.
* **SSRF Guard:** steps `http` bloqueiam `file://`, `169.254.169.254` (IMDS), `metadata.google.internal`, RFC1918 (`10/8`, `172.16/12`, `192.168/16`), CGNAT (`100.64/10`), loopback e domínios `.local`/`.internal` por padrão.
* **Isolamento do sandbox loopback:** o endpoint `/api/v1/sandbox/*` só é acessível por steps quando `AEGIS_ALLOW_LOOPBACK_SANDBOX=true`, e exige um token aleatório gerado por boot (`x-aegis-internal-token`) ou autenticação Bearer válida.
* **Token-bucket Rate Limiter:** aplica cabeçalhos `X-RateLimit-*` e `Retry-After` em rotas `/api/*` e `/hooks/*`.
* **Idempotência:** suporte ao cabeçalho `Idempotency-Key` em disparos de execução e webhooks.
* **Console Web sem `innerHTML`:** toda a interface é construída via DOM API (`document.createElement` / `textContent`) com CSP estrita (`script-src 'self'; object-src 'none'`).

## Limite de Confiança do Sandbox de Expressões (`node:vm`)

Os steps `transform` e `condition` executam em `node:vm` com `codeGeneration: { strings: false, wasm: false }`, contexto sem protótipo (`Object.create(null)`), inputs congelados via clone JSON, bloqueio de identificadores perigosos e timeout estrito de CPU.

> **Aviso de produção:** o módulo `node:vm` do Node.js **não** é uma fronteira de segurança contra código arbitrário hostil de terceiros não confiáveis. Em ambientes SaaS multi-tenant abertos ao público, isole steps de código em processos/containers efêmeros com *microVM* (Firecracker, gVisor ou Kata Containers).

## Checklist de Produção

1. Defina `AEGIS_DEMO_MODE=false` e `AEGIS_ALLOW_LOOPBACK_SANDBOX=false`.
2. Gere `AEGIS_MASTER_KEY` forte (`node bin/aegis.mjs keygen`) e armazene fora do repositório (KMS/secret manager externo).
3. Sirva atrás de proxy reverso TLS 1.3 (Caddy/Nginx/Traefik) com `Strict-Transport-Security` e `frame-ancestors 'self'` se não precisar de embed em iframe.
4. Faça backup periódico e criptografado do arquivo SQLite (`sqlite3 aegis.db ".backup ..."`).
5. Execute `aegis audit verify` em rotina de monitoramento e exporte o ledger para armazenamento WORM externo.
