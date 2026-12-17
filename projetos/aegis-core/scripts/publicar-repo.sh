#!/usr/bin/env bash
# Publica projetos/aegis-core como repositório standalone kasulajunio/aegis-core,
# configura descrição, 15 topics, GitHub Discussions e cria a Release v1.0.0.
#
# Por segurança, roda em modo simulação (--dry-run) por padrão.
# Uso:
#   bash scripts/publicar-repo.sh            # apenas mostra o que fará
#   bash scripts/publicar-repo.sh --publish  # executa de verdade

set -euo pipefail

OWNER="${AEGIS_GH_OWNER:-kasulajunio}"
REPO="${AEGIS_GH_REPO:-aegis-core}"
VERSION="v1.0.0"
FULL="${OWNER}/${REPO}"
DESCRIPTION="Self-hosted enterprise control plane: DAG workflows, AES-256-GCM KMS vault, RBAC & SHA-256 audit ledger — zero-dependency Node.js 22 + SQLite WAL"

TOPICS=(
  "workflow-engine"
  "dag"
  "secrets-manager"
  "kms"
  "self-hosted"
  "nodejs"
  "sqlite"
  "zero-dependencies"
  "devops"
  "audit-log"
  "rbac"
  "openapi"
  "prometheus"
  "control-plane"
  "security"
)

MODE="dry-run"
if [[ "${1:-}" == "--publish" ]]; then
  MODE="publish"
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AEGIS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=== Aegis Core · Publicação Standalone (${MODE}) ==="
echo "Origem : ${AEGIS_DIR}"
echo "Destino: https://github.com/${FULL}"
echo "Release: ${VERSION}"
echo "Topics : ${#TOPICS[@]} (${TOPICS[*]})"
echo ""

if [[ "${MODE}" == "dry-run" ]]; then
  echo "[dry-run] Passos que serão executados com --publish:"
  echo "  1. Verificar gh auth status, git e node"
  echo "  2. Rodar npm test em ${AEGIS_DIR}"
  echo "  3. Criar repositório público ${FULL} (se ainda não existir)"
  echo "  4. Exportar arquivos limpos (sem data/, *.db, .master.key) e enviar para main"
  echo "  5. Aplicar descrição, 15 topics e ativar GitHub Discussions"
  echo "  6. Criar tag ${VERSION} e publicar Release oficial no GitHub"
  echo ""
  echo "Para executar de verdade (no Termux/PC com gh logado):"
  echo "  bash projetos/aegis-core/scripts/publicar-repo.sh --publish"
  exit 0
fi

for cmd in git gh node npm; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "Erro: comando '${cmd}' não encontrado." >&2; exit 1; }
done

gh auth status >/dev/null

echo "-> Rodando testes antes de publicar..."
(cd "${AEGIS_DIR}" && npm test)

echo "-> Garantindo repositório ${FULL}..."
if ! gh repo view "${FULL}" >/dev/null 2>&1; then
  gh repo create "${FULL}" --public --description "${DESCRIPTION}"
else
  echo "   Repositório já existe; atualizando metadados e branch main."
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

echo "-> Copiando snapshot limpo (funciona mesmo em clone shallow)..."
tar -C "${AEGIS_DIR}" \
  --exclude='./data' \
  --exclude='./.git' \
  --exclude='./node_modules' \
  --exclude='./*.db' \
  --exclude='./*.db-wal' \
  --exclude='./*.db-shm' \
  --exclude='./.env' \
  --exclude='./.master.key' \
  --exclude='./*.log' \
  -cf - . | tar -C "${TMP_DIR}" -xf -

cd "${TMP_DIR}"
git init -b main
cat > .gitignore <<'EOF'
data/
*.db
*.db-wal
*.db-shm
*.sqlite
.env
.env.*
!.env.example
.master.key
*.pem
*.key
*.log
node_modules/
.DS_Store
EOF

git add -A
git commit -m "feat: initial release of Aegis Core ${VERSION}"
git remote add origin "https://github.com/${FULL}.git"
git push -u origin main --force-with-lease || git push -u origin main

echo "-> Aplicando descrição, topics e Discussions..."
gh repo edit "${FULL}" --description "${DESCRIPTION}" --enable-discussions --enable-issues
for t in "${TOPICS[@]}"; do
  gh repo edit "${FULL}" --add-topic "${t}"
done

echo "-> Publicando Release ${VERSION}..."
if ! gh release view "${VERSION}" --repo "${FULL}" >/dev/null 2>&1; then
  gh release create "${VERSION}" \
    --repo "${FULL}" \
    --title "Aegis Core ${VERSION} — Initial Release" \
    --notes "First public release of **Aegis Core** — a self-hosted enterprise control plane in ~444 KB of zero-dependency Node.js 22 + SQLite WAL.

### Highlights
- **DAG Workflow Engine:** Kahn cycle detection, 8 node types, parallel fan-out/fan-in, conditional branching, immutable versions & rollback, exponential backoff retries, circuit breakers, HITL approvals, DLQ, and selective replay.
- **Secrets Vault (KMS):** AES-256-GCM envelope encryption (\`scrypt\` KEK + unique 256-bit DEK per version + AAD), rotation, TTL, audited reveal, and recursive secret redaction.
- **Zero-Trust & Audit Ledger:** Multi-tenant RBAC, \`scrypt\`, HS256 JWT, scoped SHA-256 API keys, HMAC-SHA256 webhooks (anti-replay), SSRF guard, token-bucket rate limiter, and tamper-evident SHA-256 hash-chained audit ledger.
- **Console, CLI & SDK:** 9-module Web Console (draggable SVG DAG Studio, Gantt waterfall, SSE, OpenAPI 3.1 Explorer, zero \`innerHTML\`), official CLI, TypeScript SDK, Prometheus \`/metrics\`, and hardened Docker setup.

### Quickstart
\`\`\`bash
AEGIS_DEMO_MODE=true AEGIS_ALLOW_LOOPBACK_SANDBOX=true npm start
\`\`\`"
fi

echo ""
echo "=== Publicado com sucesso! ==="
echo "Repo: https://github.com/${FULL}"
echo ""
echo "Último toque visual (10 segundos no navegador):"
echo "  1. Abra https://github.com/${FULL}/settings"
echo "  2. Em 'Social preview' -> Edit -> Upload an image"
echo "  3. Envie o arquivo: projetos/aegis-core/assets/social-preview.png (1280x640)"
echo "  4. Fixe (Pin) o repositório no seu perfil: https://github.com/${OWNER}"
