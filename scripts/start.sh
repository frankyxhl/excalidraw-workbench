#!/usr/bin/env bash
# scripts/start.sh — start the local Excalidraw workbench server.
#
# Behavior (CONTRACTS.md §5):
#   1. Check Node ≥ 22 (friendly error otherwise).
#   2. Check node_modules/ present (friendly error otherwise).
#   3. Build dist/ if absent or stale.
#   4. Build workbench/dist/ if absent.
#   5. If pid file present + process alive → idempotent success.
#   6. Otherwise launch via nohup, write pid + log, poll /health for up to 5s.
#   7. Honors EXCALIDRAW_PORT and EXCALIDRAW_HOST.

set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORKBENCH_DIR="${REPO_DIR}/.excalidraw-workbench"
PID_FILE="${WORKBENCH_DIR}/server.pid"
LOG_FILE="${WORKBENCH_DIR}/server.log"
SCENE_FILE="${WORKBENCH_DIR}/current.excalidraw"
PORT="${EXCALIDRAW_PORT:-3131}"
HOST="${EXCALIDRAW_HOST:-127.0.0.1}"

mkdir -p "${WORKBENCH_DIR}"

# 1. Check Node version.
if ! command -v node >/dev/null 2>&1; then
  echo "error: node is not installed. Install Node.js 22+ from https://nodejs.org/" >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "${NODE_MAJOR}" -lt 22 ]; then
  echo "error: node ${NODE_MAJOR} detected; this project requires Node 22+." >&2
  exit 1
fi

# 2. Check dependencies installed.
if [ ! -d "${REPO_DIR}/node_modules" ]; then
  echo "error: node_modules missing. Run: npm install" >&2
  exit 1
fi

# 3. Build TypeScript if dist/cli/server.mjs missing or older than any .ts source.
NEED_BUILD=0
if [ ! -f "${REPO_DIR}/dist/cli/server.mjs" ]; then
  NEED_BUILD=1
else
  # find any source file newer than the built server
  if find "${REPO_DIR}/src" -type f -name '*.ts' -newer "${REPO_DIR}/dist/cli/server.mjs" 2>/dev/null | grep -q .; then
    NEED_BUILD=1
  fi
fi
if [ "${NEED_BUILD}" -eq 1 ]; then
  echo "building scripts (npm run build:scripts)..."
  (cd "${REPO_DIR}" && npm run --silent build:scripts)
fi

# 4. Build UI if missing (best-effort; we still start the server even if it fails).
if [ ! -f "${REPO_DIR}/workbench/dist/index.html" ]; then
  echo "building UI (npm run build:ui) — this may take a moment..."
  (cd "${REPO_DIR}" && npm run --silent build:ui) || \
    echo "warning: UI build failed — server will still serve API but no UI" >&2
fi

# 5. Idempotent restart guard.
if [ -f "${PID_FILE}" ]; then
  EXISTING_PID="$(cat "${PID_FILE}" 2>/dev/null || true)"
  if [ -n "${EXISTING_PID}" ] && kill -0 "${EXISTING_PID}" 2>/dev/null; then
    echo "already running on http://${HOST}:${PORT} (pid=${EXISTING_PID})"
    exit 0
  fi
  # stale pid file
  rm -f "${PID_FILE}"
fi

# 6. Launch.
export EXCALIDRAW_PORT="${PORT}"
export EXCALIDRAW_HOST="${HOST}"
export EXCALIDRAW_SCENE="${SCENE_FILE}"
nohup node "${REPO_DIR}/dist/cli/server.mjs" >"${LOG_FILE}" 2>&1 &
PID=$!
echo "${PID}" > "${PID_FILE}"

# 7. Poll /health for up to 5s.
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -s -o /dev/null -w '%{http_code}' "http://${HOST}:${PORT}/health" 2>/dev/null | grep -q '^200$'; then
    echo "started: http://${HOST}:${PORT} (pid=${PID})"
    echo "scene:   ${SCENE_FILE}"
    exit 0
  fi
  if ! kill -0 "${PID}" 2>/dev/null; then
    echo "error: server died during startup. Tail of ${LOG_FILE}:" >&2
    tail -n 40 "${LOG_FILE}" >&2 || true
    rm -f "${PID_FILE}"
    exit 6
  fi
  sleep 0.5
done

echo "error: server failed to respond on /health within 5s. Tail of ${LOG_FILE}:" >&2
tail -n 40 "${LOG_FILE}" >&2 || true
exit 6
