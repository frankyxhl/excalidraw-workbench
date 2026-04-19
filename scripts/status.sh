#!/usr/bin/env bash
# scripts/status.sh — report local Excalidraw workbench server status.
#
# Behavior (CONTRACTS.md §5):
#   1. PID file present + process alive?
#   2. Port open?
#   3. /health 200?
#   4. Single-line status to stdout.
#   5. Exit 0 if running, 1 otherwise (so callers can branch in shell).

set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKBENCH_DIR="${REPO_DIR}/.excalidraw-workbench"
PID_FILE="${WORKBENCH_DIR}/server.pid"
SCENE_FILE="${WORKBENCH_DIR}/current.excalidraw"
PORT="${EXCALIDRAW_PORT:-3131}"
HOST="${EXCALIDRAW_HOST:-127.0.0.1}"

if [ ! -f "${PID_FILE}" ]; then
  echo "stopped"
  exit 1
fi

PID="$(cat "${PID_FILE}" 2>/dev/null || true)"
if [ -z "${PID}" ] || ! kill -0 "${PID}" 2>/dev/null; then
  echo "stopped (stale pid file)"
  exit 1
fi

# Optional: probe /health. We don't fail if curl is missing; the pid+process
# is the source of truth for "running".
HEALTH_OK="?"
if command -v curl >/dev/null 2>&1; then
  if curl -s -o /dev/null -w '%{http_code}' "http://${HOST}:${PORT}/health" 2>/dev/null | grep -q '^200$'; then
    HEALTH_OK="ok"
  else
    HEALTH_OK="unreachable"
  fi
fi

echo "running pid=${PID} port=${PORT} health=${HEALTH_OK} scene=${SCENE_FILE}"
exit 0
