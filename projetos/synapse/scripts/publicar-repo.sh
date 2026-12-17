#!/usr/bin/env bash
# ==============================================================================
# Publica projetos/synapse/ em um repositorio GitHub proprio (kasulajunio/synapse).
# Padrao seguro: --dry-run (nao cria, nao envia nem altera nada remoto).
# Uso:
#   ./scripts/publicar-repo.sh --dry-run
#   ./scripts/publicar-repo.sh --execute
# ==============================================================================
set -euo pipefail

REPO_OWNER="${REPO_OWNER:-kasulajunio}"
REPO_NAME="${REPO_NAME:-synapse}"
FULL_REPO="${REPO_OWNER}/${REPO_NAME}"
RELEASE_TAG="${RELEASE_TAG:-v1.0.0}"
MODE="dry-run"
[[ "${1:-}" == "--execute" ]] && MODE="execute"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
DESCRIPTION="Zero-dependency local-first AI Agent Runtime: multi-agent ReAct + Swarm kernel, hybrid BM25/vector RRF memory, Knowledge Graph, prompt-injection guardrails & MCP server."
TOPICS=(ai-agents agent-runtime mcp model-context-protocol react-agent swarm memory-graph bm25 rag knowledge-graph guardrails prompt-injection nodejs sqlite zero-dependencies)

run() {
  if [[ "$MODE" == "dry-run" ]]; then printf '[dry-run] %s\n' "$*"; else printf '[run] %s\n' "$*"; "$@"; fi
}

echo "=== Synapse Publisher ==="
echo "Modo: ${MODE} | Origem: ${SRC_DIR} | Destino: https://github.com/${FULL_REPO} | Tag: ${RELEASE_TAG}"
echo "Topicos (${#TOPICS[@]}): ${TOPICS[*]}"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
tar -C "$SRC_DIR" --exclude='./data' --exclude='./node_modules' --exclude='./.git' --exclude='./.env' -cf - . | tar -C "$STAGE" -xf -
cat > "${STAGE}/.gitignore" <<'EOF'
node_modules/
.env
data/
*.db
*.db-wal
*.db-shm
.master.key
.DS_Store
EOF

FILE_COUNT="$(find "$STAGE" -type f | wc -l | tr -d ' ')"
echo "Pacote limpo preparado com ${FILE_COUNT} arquivos (sem data/, .env ou chaves)."

GIT_NAME="$(git config user.name 2>/dev/null || echo "${REPO_OWNER}")"
GIT_EMAIL="$(git config user.email 2>/dev/null || echo "${REPO_OWNER}@users.noreply.github.com")"
(cd "$STAGE" && git init -b main >/dev/null && git config user.name "$GIT_NAME" && git config user.email "$GIT_EMAIL" && git add -A && git commit -m "feat: release Synapse ${RELEASE_TAG}" >/dev/null && git tag -a "${RELEASE_TAG}" -m "Synapse ${RELEASE_TAG}")
run gh repo create "${FULL_REPO}" --public --description "${DESCRIPTION}" --source "${STAGE}" --remote origin --push
run git -C "${STAGE}" push origin "${RELEASE_TAG}"
TOPIC_ARGS=()
for t in "${TOPICS[@]}"; do TOPIC_ARGS+=(--add-topic "$t"); done
run gh repo edit "${FULL_REPO}" --description "${DESCRIPTION}" "${TOPIC_ARGS[@]}"
run gh release create "${RELEASE_TAG}" --repo "${FULL_REPO}" --title "Synapse ${RELEASE_TAG}" --notes "Initial public release of Synapse — zero-dependency AI Agent Runtime & MCP Server."

[[ "$MODE" == "dry-run" ]] && echo "Dry-run concluido. Rode com --execute quando quiser publicar."
