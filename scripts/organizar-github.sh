#!/usr/bin/env bash
# Organiza os repositórios de kasulajunio usando o GitHub CLI (gh).
#
# Por padrão roda em modo --dry-run (NÃO altera nada).
#
# Uso:
#   bash scripts/organizar-github.sh                  # simula tudo
#   bash scripts/organizar-github.sh --apply-metadata # aplica descrições, homepage e topics (reversível)
#   bash scripts/organizar-github.sh --archive-inactive # arquiva repos dos Grupos A e B (reversível)
#   bash scripts/organizar-github.sh --delete-empty   # apaga apenas os 5 do Grupo A (pede confirmação)

set -euo pipefail

OWNER="kasulajunio"
APPLY_METADATA=false
ARCHIVE_INACTIVE=false
DELETE_EMPTY=false

for arg in "$@"; do
  case "$arg" in
    --apply-metadata) APPLY_METADATA=true ;;
    --archive-inactive) ARCHIVE_INACTIVE=true ;;
    --delete-empty) DELETE_EMPTY=true ;;
    --dry-run) ;;
    -h|--help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Opção desconhecida: $arg" >&2
      exit 1
      ;;
  esac
done

if ! command -v gh >/dev/null 2>&1; then
  echo "Erro: GitHub CLI (gh) não encontrado. Instale com: pkg install gh (Termux) ou apt install gh." >&2
  exit 1
fi

run_cmd() {
  if [ "$1" = "apply" ]; then
    shift
    if ! "$@"; then
      echo "  [aviso] comando falhou: $*" >&2
    fi
  else
    shift
    echo "[dry-run] $*"
  fi
}

MODE_META="dry"
MODE_ARCH="dry"
MODE_DEL="dry"
$APPLY_METADATA && MODE_META="apply"
$ARCHIVE_INACTIVE && MODE_ARCH="apply"
$DELETE_EMPTY && MODE_DEL="apply"

set_desc() {
  local repo="$1"
  local desc="$2"
  echo "Descrição -> $OWNER/$repo"
  run_cmd "$MODE_META" gh repo edit "$OWNER/$repo" --description "$desc"
}

set_home() {
  local repo="$1"
  local url="$2"
  echo "Homepage  -> $OWNER/$repo ($url)"
  run_cmd "$MODE_META" gh repo edit "$OWNER/$repo" --homepage "$url"
}

set_topics() {
  local repo="$1"
  shift
  local args=()
  for t in "$@"; do
    args+=(-f "names[]=$t")
  done
  echo "Topics    -> $OWNER/$repo [$*]"
  run_cmd "$MODE_META" gh api --silent -X PUT "repos/$OWNER/$repo/topics" \
    -H "Accept: application/vnd.github+json" "${args[@]}"
}

echo "=== 1. Descrições ausentes ou desatualizadas ==="
set_desc "lumen-focus" "App web offline-first de foco com lista de intenções, timer de 25 minutos e tema por humor."
set_desc "fris-dev-mod-oficial" "Repositório reservado para futuras ferramentas e experimentos da Fris Black Estúdio."
set_desc "PlayGround" "Ambiente de testes OMGithub (contém projeto Android fris-black na branch opencode-checkpoints/1)."
set_desc "coroa-viva" "Site de apresentação do Fris Black Estúdio (antigo layout demonstrativo Coroa Viva)."
set_desc "kasula-docs" "Central de documentação, arquitetura e inventário dos projetos de Fabio7X / Fris Black Estúdio."

echo ""
echo "=== 2. Links de homepage (GitHub Pages ativos) ==="
PAGES_REPOS=(
  loja-zero-dois
  coroa-viva
  desenha-junto
  grimorio-das-cinzas
  arco-de-papel-jogo
  fris-ai-studio-online
  ponto-de-ia
  cronicas-de-fabio
  TOQI-LAB
)
for repo in "${PAGES_REPOS[@]}"; do
  set_home "$repo" "https://${OWNER}.github.io/${repo}/"
done

echo ""
echo "=== 3. Topics padronizados (repositórios ativos) ==="
set_topics "loja-zero-dois"       android catalog apk mobile-first portuguese
set_topics "coroa-viva"           portfolio website fris-black mobile-first portuguese
set_topics "desenha-junto"        web-app canvas collaborative realtime portuguese
set_topics "lumen-focus"          web-app productivity pomodoro offline-first portuguese
set_topics "ponto-de-ia"          web-app ai productivity mobile-first portuguese
set_topics "grimorio-das-cinzas"  game fps web-game html5 portuguese
set_topics "arco-de-papel-jogo"   game math educational web-game portuguese
set_topics "aether-blocks-android" android java game sandbox prototype
set_topics "TOQI-LAB"             game web-game prototype experimento portuguese
set_topics "R.P-AI"               python sqlite automation ai portuguese
set_topics "fris-reverse"         android apk reverse-engineering security mcp python
set_topics "fris-ai-studio-online" ai web-app studio portuguese
set_topics "guia-hacking-etico"   cybersecurity ethical-hacking security portuguese python
set_topics "termux-dev-toolkit"   termux linux scripts automation python portuguese
set_topics "cronicas-de-fabio"    writing blog website portuguese
set_topics "fris-black-comunidade" community fris-black portuguese
set_topics "kasula-docs"          documentation fris-black portuguese
set_topics "kasulajunio"          profile github-profile portuguese
set_topics "bruno-imports-demo-site" demo html experimento portuguese
set_topics "mission-control-cabralia" space educational html experimento portuguese
set_topics "cabralia-space-archive" space archive html experimento portuguese
set_topics "neon-grid-3d"         3d web-app html experimento portuguese
set_topics "blackbox-privacidade" privacy security educational experimento portuguese
set_topics "terra-fronteira"      game 3d voxel experimento portuguese
set_topics "vigil-ruina"          game roguelike web-game experimento portuguese

echo ""
echo "=== 4. Arquivar repositórios inativos (Grupos A e B — reversível) ==="
ARCHIVE_REPOS=(
  alldo-barbearia-demo
  laboratorios-sql-seguros
  mundo-blocos-camera
  controle-com-a-mao
  lendas-da-lua
  fris-dev-mod-oficial
  scope-recon
  github-achievement-lab
  PlayGround
)
for repo in "${ARCHIVE_REPOS[@]}"; do
  echo "Arquivar  -> $OWNER/$repo"
  run_cmd "$MODE_ARCH" gh repo archive "$OWNER/$repo" --yes
done

echo ""
echo "=== 5. Apagar repositórios vazios/mortos (Grupo A — IRREVERSÍVEL) ==="
DELETE_REPOS=(
  alldo-barbearia-demo
  laboratorios-sql-seguros
  mundo-blocos-camera
  controle-com-a-mao
  go-tcg-storage
)
if $DELETE_EMPTY; then
  echo "ATENÇÃO: Os seguintes repositórios serão apagados PERMANENTEMENTE:"
  for repo in "${DELETE_REPOS[@]}"; do
    echo "  - $OWNER/$repo"
  done
  read -r -p "Digite APAGAR para confirmar: " CONFIRM
  if [ "$CONFIRM" != "APAGAR" ]; then
    echo "Exclusão cancelada."
    exit 0
  fi
fi

for repo in "${DELETE_REPOS[@]}"; do
  echo "Apagar    -> $OWNER/$repo"
  run_cmd "$MODE_DEL" gh repo delete "$OWNER/$repo" --yes
done

echo ""
echo "Concluído. Dica: revise também a visibilidade de $OWNER/R.P-AI (está público, mas a descrição diz 'privado')."
