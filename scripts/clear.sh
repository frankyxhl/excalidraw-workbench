#!/usr/bin/env bash
# scripts/clear.sh — empty the current Excalidraw scene.
#
# Behavior (CONTRACTS.md §5):
#   1. Without --force/--yes, prompt for confirmation.
#   2. If UI server is alive, POST /api/clear.
#   3. Otherwise auto-backup + write empty scene to current.excalidraw.

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKBENCH_DIR="${REPO_DIR}/.excalidraw-workbench"
PID_FILE="${WORKBENCH_DIR}/server.pid"
SCENE_FILE="${WORKBENCH_DIR}/current.excalidraw"
BACKUPS_DIR="${WORKBENCH_DIR}/backups"
PORT="${EXCALIDRAW_PORT:-3131}"
HOST="${EXCALIDRAW_HOST:-127.0.0.1}"

FORCE=0
for arg in "$@"; do
  case "${arg}" in
    -f|--force|-y|--yes)
      FORCE=1
      ;;
    -h|--help)
      echo "usage: clear.sh [--force|--yes]"
      exit 0
      ;;
    *)
      echo "error: unknown argument: ${arg}" >&2
      exit 2
      ;;
  esac
done

if [ "${FORCE}" -eq 0 ]; then
  printf 'Clear current scene? [y/N] '
  read -r REPLY
  case "${REPLY}" in
    y|Y|yes|YES) ;;
    *)
      echo "aborted"
      exit 0
      ;;
  esac
fi

mkdir -p "${WORKBENCH_DIR}"

EMPTY_SCENE='{"type":"excalidraw","version":2,"source":"excalidraw-local-skill","elements":[],"appState":{"viewBackgroundColor":"#ffffff"},"files":{}}'

# If a server is alive, route through the API so it stays the sole writer (D15).
SERVER_ALIVE=0
if [ -f "${PID_FILE}" ]; then
  PID="$(cat "${PID_FILE}" 2>/dev/null || true)"
  if [ -n "${PID}" ] && kill -0 "${PID}" 2>/dev/null; then
    if command -v curl >/dev/null 2>&1; then
      if curl -s -o /dev/null -w '%{http_code}' "http://${HOST}:${PORT}/health" 2>/dev/null | grep -q '^200$'; then
        SERVER_ALIVE=1
      fi
    fi
  fi
fi

if [ "${SERVER_ALIVE}" -eq 1 ]; then
  curl -s -X POST -o /dev/null -w '%{http_code}' "http://${HOST}:${PORT}/api/clear" \
    | grep -q '^200$' || {
      echo "error: server returned non-200 from /api/clear" >&2
      exit 1
    }
  echo "cleared via server: ${SCENE_FILE}"
  exit 0
fi

# Server not alive → write directly with auto-backup.
mkdir -p "${BACKUPS_DIR}"
if [ -f "${SCENE_FILE}" ]; then
  TS="$(date '+%Y%m%d-%H%M%S')"
  BACKUP="${BACKUPS_DIR}/current-${TS}.excalidraw"
  # Avoid overwriting in the unlikely case of same-second collisions.
  if [ -e "${BACKUP}" ]; then
    N=1
    while [ -e "${BACKUPS_DIR}/current-${TS}-${N}.excalidraw" ]; do
      N=$((N + 1))
    done
    BACKUP="${BACKUPS_DIR}/current-${TS}-${N}.excalidraw"
  fi
  cp "${SCENE_FILE}" "${BACKUP}"
  echo "backup: ${BACKUP}"
fi

printf '%s\n' "${EMPTY_SCENE}" > "${SCENE_FILE}"
echo "cleared: ${SCENE_FILE}"
exit 0
