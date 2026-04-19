#!/usr/bin/env bash
# scripts/stop.sh — stop the local Excalidraw workbench server.
#
# Behavior (CONTRACTS.md §5):
#   1. No pid file → friendly "not running" + exit 0.
#   2. Read pid, send SIGTERM, wait up to 3s, then SIGKILL.
#   3. Remove pid file. Exit 0.

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKBENCH_DIR="${REPO_DIR}/.excalidraw-workbench"
PID_FILE="${WORKBENCH_DIR}/server.pid"

if [ ! -f "${PID_FILE}" ]; then
  echo "not running (no pid file)"
  exit 0
fi

PID="$(cat "${PID_FILE}" 2>/dev/null || true)"
if [ -z "${PID}" ]; then
  rm -f "${PID_FILE}"
  echo "not running (empty pid file)"
  exit 0
fi

if ! kill -0 "${PID}" 2>/dev/null; then
  rm -f "${PID_FILE}"
  echo "not running (stale pid ${PID})"
  exit 0
fi

kill -TERM "${PID}" 2>/dev/null || true
for _ in 1 2 3 4 5 6; do
  if ! kill -0 "${PID}" 2>/dev/null; then
    break
  fi
  sleep 0.5
done

if kill -0 "${PID}" 2>/dev/null; then
  kill -KILL "${PID}" 2>/dev/null || true
  sleep 0.2
fi

rm -f "${PID_FILE}"
echo "stopped pid=${PID}"
exit 0
