#!/usr/bin/env bats

# bats-core tests for scripts/*.sh
# Requires: bats-core installed (brew install bats-core), node 22+, npm run build run.

setup() {
  REPO="$BATS_TEST_DIRNAME/.."
  export EXCALIDRAW_PORT="${EXCALIDRAW_PORT:-31999}"   # avoid clobbering dev port
  export EXCALIDRAW_HOST="127.0.0.1"
  WORKBENCH_DIR="$REPO/.excalidraw-workbench"
}

teardown() {
  bash "$REPO/scripts/stop.sh" >/dev/null 2>&1 || true
}

@test "scripts/start.sh — starts the server and writes pid+log" {
  run bash "$REPO/scripts/start.sh"
  [ "$status" -eq 0 ]
  [ -f "$WORKBENCH_DIR/server.pid" ]
  [ -f "$WORKBENCH_DIR/server.log" ]
  PID="$(cat "$WORKBENCH_DIR/server.pid")"
  kill -0 "$PID"
}

@test "scripts/status.sh — reports running" {
  bash "$REPO/scripts/start.sh" >/dev/null
  run bash "$REPO/scripts/status.sh"
  [ "$status" -eq 0 ]
  [[ "$output" == *"running"* ]]
}

@test "scripts/start.sh is idempotent — second start returns success without orphaning" {
  bash "$REPO/scripts/start.sh" >/dev/null
  PID1="$(cat "$WORKBENCH_DIR/server.pid")"
  run bash "$REPO/scripts/start.sh"
  [ "$status" -eq 0 ]
  PID2="$(cat "$WORKBENCH_DIR/server.pid")"
  [ "$PID1" = "$PID2" ]
}

@test "scripts/stop.sh — stops server and removes pid" {
  bash "$REPO/scripts/start.sh" >/dev/null
  run bash "$REPO/scripts/stop.sh"
  [ "$status" -eq 0 ]
  [ ! -f "$WORKBENCH_DIR/server.pid" ]
}

@test "scripts/stop.sh — friendly when nothing to stop" {
  rm -f "$WORKBENCH_DIR/server.pid"
  run bash "$REPO/scripts/stop.sh"
  [ "$status" -eq 0 ]
}

@test "scripts/status.sh — exit 1 when not running" {
  rm -f "$WORKBENCH_DIR/server.pid"
  run bash "$REPO/scripts/status.sh"
  [ "$status" -eq 1 ]
}

@test "scripts/clear.sh --force — empties scene file" {
  printf '%s' '{"type":"excalidraw","version":2,"source":"x","elements":[{"id":"a","type":"rectangle"}],"appState":{},"files":{}}' \
    > "$WORKBENCH_DIR/current.excalidraw"
  run bash "$REPO/scripts/clear.sh" --force
  [ "$status" -eq 0 ]
  grep -q '"elements":\[\]' "$WORKBENCH_DIR/current.excalidraw"
}
