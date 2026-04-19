# CONTRACTS.md — Module IO Contracts

This file is **the implementation spec** for the Excalidraw Local Skill. Reading order:

1. `PRD.md` (product requirements; authoritative for everything not overridden)
2. `rules/EXC-2100-REF-PRD-Addendum-MVP-Scope-Override.md` (D-decision overrides — PRD takes second place where they conflict)
3. **This file** (concrete module signatures + behavior)

Workers MUST conform to the signatures and behaviors below. Tests under `test/` encode them; tests are the final arbiter.

---

## 1. Project Tree (target)

```
excalidraw-workbench/
├── PRD.md                                  # product requirements
├── CONTRACTS.md                            # this file
├── README.md                               # 10-min onboarding (P5)
├── SKILL.md                                # Copilot CLI Skill manifest (P5)
├── package.json
├── package-lock.json
├── tsconfig.json
├── vitest.config.ts
├── .gitignore
├── rules/                                  # af PRJ-layer docs
│   ├── EXC-0000-REF-Document-Index.md
│   ├── EXC-2000-REF-Discussion-Tracker-2026-04-19.md
│   └── EXC-2100-REF-PRD-Addendum-MVP-Scope-Override.md
├── src/                                    # TS source — compiled to dist/*.mjs
│   ├── cli/
│   │   ├── render-spec.ts                  # CLI entry: spec → scene
│   │   ├── summarize-scene.ts              # CLI entry: scene → summary
│   │   └── server.ts                       # CLI entry: starts Express
│   ├── core/
│   │   ├── spec-schema.ts                  # Zod-like manual validator (no extra dep) for DiagramSpec
│   │   ├── render.ts                       # Pure: spec → Excalidraw elements (with upsert)
│   │   ├── layout-dagre.ts                 # Pure: assigns x/y to unanchored nodes
│   │   ├── summarize.ts                    # Pure: scene → summary text
│   │   ├── scene-store.ts                  # File IO + auto-backup + ETag
│   │   ├── stable-id.ts                    # ID derivation rules (D17)
│   │   └── exit-codes.ts                   # Exit code constants
│   └── server/
│       └── http.ts                         # Express app factory (testable via supertest)
├── workbench/                              # Vite + React UI (built separately)
│   ├── vite.config.ts
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       └── style.css
├── scripts/                                # bash wrappers
│   ├── start.sh
│   ├── stop.sh
│   ├── status.sh
│   └── clear.sh
├── examples/
│   ├── architecture.spec.json
│   ├── flowchart.spec.json
│   └── sequence.spec.json
├── test/                                   # vitest + bats — DO NOT MODIFY (read-only for worker)
│   ├── render-spec.test.ts
│   ├── summarize-scene.test.ts
│   ├── api-scene.test.ts
│   ├── auto-backup.test.ts
│   ├── exit-codes.test.ts
│   └── scripts.bats
├── dist/                                   # tsc output (.mjs) — gitignored
└── .excalidraw-workbench/                  # runtime working dir
    ├── current.excalidraw
    ├── specs/
    ├── exports/                            # gitignored
    ├── backups/                            # gitignored
    ├── server.pid                          # gitignored
    └── server.log                          # gitignored
```

---

## 2. DiagramSpec (input format)

TypeScript type and runtime validator both live in `src/core/spec-schema.ts`. JSON shape:

```ts
interface DiagramSpec {
  title?: string;                              // optional diagram title
  direction?: 'LR' | 'TB';                     // dagre rankdir, default 'LR'
  mode?: 'upsert' | 'replace';                 // default 'upsert' (D16)
  deletions?: string[];                        // node/edge IDs to remove (D16)
  nodes: NodeSpec[];                           // required, may be empty []
  edges?: EdgeSpec[];                          // optional
}

interface NodeSpec {
  id: string;                                  // REQUIRED, stable, unique within spec
  label: string;                               // REQUIRED, display text
  type?: 'rectangle' | 'ellipse' | 'diamond' | 'text';  // default 'rectangle'
  // Layout hints — explicit positioning is a HARD CONSTRAINT (D19):
  x?: number;
  y?: number;
  row?: number;                                // grid hint (cellSize 200×120 default)
  column?: number;
  width?: number;                              // default 160 (text auto-sizes)
  height?: number;                             // default 60
  style?: Record<string, unknown>;             // reserved, ignored by MVP
}

interface EdgeSpec {
  from: string;                                // REQUIRED, must reference an existing or spec node id
  to: string;                                  // REQUIRED, same
  label?: string;
  type?: 'arrow' | 'line';                     // default 'arrow'
  style?: Record<string, unknown>;             // reserved
}
```

### Validation rules

- `nodes[].id` must be unique → exit code `5` on duplicate.
- `edges[].from`/`to` must reference an existing node ID (in spec OR in current scene if upsert mode) → exit code `5` if missing.
- Unknown top-level fields are silently ignored (forward compat).
- Invalid JSON → exit code `4`. File missing → exit code `3`. Bad CLI args → exit code `2`.

---

## 3. `.excalidraw` (output format)

Always produced as:

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "excalidraw-local-skill",
  "elements": [],
  "appState": { "viewBackgroundColor": "#ffffff" },
  "files": {}
}
```

Element subset MVP supports (per Excalidraw 0.18.0 schema):

- `rectangle` / `ellipse` / `diamond`: `{id, type, x, y, width, height, strokeColor, backgroundColor, fillStyle, strokeWidth, strokeStyle, roughness, opacity, angle, seed, version, versionNonce, isDeleted, groupIds, frameId, roundness, boundElements, updated, link, locked}` — fill any missing required Excalidraw fields with sensible defaults; do not crash the UI when loading.
- `text`: same plus `{text, fontSize, fontFamily, textAlign, verticalAlign, baseline, containerId}`. Bound to a node when `containerId` is set.
- `arrow`/`line`: `{id, type, x, y, width, height, points, startBinding, endBinding, lastCommittedPoint, startArrowhead, endArrowhead}`.

**Stable IDs (D17, MUST):**

| Element | ID derivation |
|---|---|
| Node element (rect/ellipse/diamond) | `node.id` (verbatim) |
| Standalone text node | `node.id` (verbatim) |
| Bound text (label inside a node) | `text:<node.id>` |
| Edge element | `edge:<from>:<to>` (with `:<index>` suffix on collision) |

---

## 4. CLI Contracts

All CLIs are TS files under `src/cli/` compiled to `dist/cli/<name>.mjs`. Bash scripts call them via `node dist/cli/<name>.mjs ...`.

### 4.1 `render-spec`

```
node dist/cli/render-spec.mjs <spec-file> [--out <path>] [--replace] [--no-backup]
```

| Flag | Default | Behavior |
|---|---|---|
| `<spec-file>` | (required, positional) | Path to `*.spec.json` |
| `--out <path>` | `.excalidraw-workbench/current.excalidraw` | Output scene file |
| `--replace` | false | Force `mode: replace` regardless of spec |
| `--no-backup` | false | Skip auto-backup (D18 — for tests/CI) |

**Behavior:**
1. Read + parse spec; validate per §2.
2. Read current scene (if exists) for upsert; otherwise treat as empty.
3. Compute element set:
   - `replace` mode: discard existing, render fresh from spec.
   - `upsert` mode: update existing elements by stable ID; add new; keep elements not in spec; honor `deletions[]`.
4. Run dagre layout for nodes lacking explicit `x`/`y`/`row`/`column`. Hard-positioned nodes anchor the graph.
5. If UI is alive (`server.pid` exists AND `GET /health` responds 200), `PUT /api/scene` with `If-Match: <current ETag>`. On 409, refetch + retry once; second 409 → exit `1` with clear message.
6. If UI is dead, write directly to `--out` after auto-backup.
7. Print one-line summary to stdout: `rendered N elements (X new, Y updated, Z kept) → <path>`.

Exit codes per §6.

### 4.2 `summarize-scene`

```
node dist/cli/summarize-scene.mjs <scene-file> [--json] [--max-elements <N>]
```

| Flag | Default | Behavior |
|---|---|---|
| `<scene-file>` | (required) | Path to `.excalidraw` |
| `--json` | false | Emit machine-readable JSON instead of text |
| `--max-elements <N>` | 300 | Truncation threshold per PRD §15.2 |

**Output sections (text mode):**
1. `Scene file: <path>`
2. `Updated at: <mtime ISO>`
3. `Total elements: <N>` + breakdown by type
4. `Nodes:` list of `<id> [type] "<label>" @ (x,y) <w>x<h>`
5. `Edges:` list of `<from> -[<label>]-> <to>`
6. `Text-only elements:` list of `<id> "<text>"`
7. If `> max-elements`: prepend `... (truncated, showing first N of M; use --json for full dump)` and emit only counts + first N nodes/edges.

**JSON mode:** `{path, mtime, totals, nodes, edges, texts, truncated}`.

Exit `3` if file missing; `4` on parse error.

### 4.3 `server`

```
node dist/cli/server.mjs [--port <N>] [--host <addr>] [--scene <path>]
```

| Flag | Default |
|---|---|
| `--port` | `3131` (env `EXCALIDRAW_PORT` overrides) |
| `--host` | `127.0.0.1` (env `EXCALIDRAW_HOST` overrides — but reject anything other than `127.0.0.1` unless `EXCALIDRAW_ALLOW_REMOTE=1` per PRD §11.2) |
| `--scene` | `.excalidraw-workbench/current.excalidraw` |

Routes (all under same Express app, mounted at root):

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/health` | `200 {status:"ok", scene:<path>, etag:<current>}` |
| `GET` | `/` | Serves built UI (workbench/dist/index.html) |
| `GET` | `/assets/*` | Serves UI static assets |
| `GET` | `/api/scene` | `200` body=scene JSON, header `ETag: "<sha256>"`. If file missing, returns empty scene with ETag of empty scene. |
| `PUT` | `/api/scene` | Requires `If-Match: "<etag>"`. On match: auto-backup (D18) + write + `200 {etag:<new>}`. On mismatch: `409 {etag:<current>}`. On invalid JSON: `400`. |
| `POST` | `/api/clear` | Auto-backup + write empty scene + `200 {etag:<new>}` |

Server logs to `.excalidraw-workbench/server.log`. PID written to `.excalidraw-workbench/server.pid` by the bash wrapper, not the server itself.

**Port conflict** → exit `7` with friendly message. **Bind failure** → exit `6`.

---

## 5. Bash Script Contracts

All scripts are POSIX-bash; pass `shellcheck`.

### `scripts/start.sh`

1. Check Node ≥ 22 → friendly error if not (exit `1`).
2. Check `node_modules` present → if not, hint `npm install` (exit `1`).
3. Build if `dist/` missing or older than `src/` (run `npm run build:scripts`).
4. Build UI if `workbench/dist/` missing (run `npm run build:ui`).
5. If `.excalidraw-workbench/server.pid` exists AND process alive → print "already running on http://127.0.0.1:$PORT" + exit `0`.
6. Start server in background: `nohup node dist/cli/server.mjs > .excalidraw-workbench/server.log 2>&1 & echo $! > .excalidraw-workbench/server.pid`.
7. Poll `/health` for up to 5s. Success → print URL + exit `0`. Timeout → tail log + exit `6`.
8. Honor `EXCALIDRAW_PORT` and `EXCALIDRAW_HOST` env.

### `scripts/stop.sh`

1. If no `server.pid` → print "not running" + exit `0`.
2. Read PID, send `SIGTERM`, wait up to 3s, then `SIGKILL`.
3. Remove `server.pid`. Exit `0`.

### `scripts/status.sh`

1. PID file present? Process alive?
2. Port open?
3. `GET /health` returns `200`?
4. Print one-line status: `running pid=N port=P scene=<path>` or `stopped`.
5. Exit `0` if running, `1` otherwise (for shell scripting).

### `scripts/clear.sh`

1. Default: prompt `Clear current scene? [y/N]` unless `--force` or `--yes`.
2. If UI alive: `POST /api/clear`.
3. Else: auto-backup + write empty scene to `current.excalidraw`.
4. Exit `0`.

---

## 6. Exit Codes (D20)

| Code | Meaning | Used by |
|---|---|---|
| 0 | Success | all |
| 1 | Generic error | all |
| 2 | Argument error (bad flag, missing required) | all CLIs |
| 3 | File not found | render-spec, summarize-scene |
| 4 | JSON parse error | render-spec, summarize-scene |
| 5 | Schema validation failure | render-spec |
| 6 | Service start failure | server, start.sh |
| 7 | Port conflict | server, start.sh |

CLIs emit error text to stderr; exit code is the program's return value, never `process.exit(0)` after an error.

---

## 7. Auto-backup (D18)

`src/core/scene-store.ts` exposes:

```ts
interface SceneStore {
  read(path: string): Promise<{ scene: ExcalidrawFile; etag: string } | null>;
  write(path: string, scene: ExcalidrawFile, opts?: { skipBackup?: boolean }): Promise<{ etag: string; backedUp: string | null }>;
  clear(path: string, opts?: { skipBackup?: boolean }): Promise<{ etag: string; backedUp: string | null }>;
}
```

Behavior:
- `write()` and `clear()` first compute `sha256(JSON.stringify(currentContent))`. If equal to `sha256` of new content → no backup (`backedUp: null`).
- Otherwise copy current bytes to `.excalidraw-workbench/backups/current-YYYYMMDD-HHMMSS.excalidraw` (use local timezone, second precision; collision → suffix `-1`, `-2`).
- Then write new content.

Backup directory auto-created on first write. No retention limit in MVP.

---

## 8. UI Contract (workbench/)

- React 19 + Vite 8 + `@excalidraw/excalidraw@0.18.0`.
- Single page. On load: `GET /api/scene` → hydrate `<Excalidraw initialData={...}>`.
- On every Excalidraw `onChange`: debounce 800ms, then `PUT /api/scene` with current `If-Match` header.
- On `409` response: `GET /api/scene`, merge by stable ID (UI changes win for fields the user touched; server's other elements preserved), `PUT` again with new ETag. If second 409 → toast "Save conflict — please reload".
- Header strip shows: scene file path, save status (`saving…` / `saved` / `error`), `Reload from disk` button (re-`GET`), `Save now` button (force `PUT`).
- Excalidraw element ID generator: when user creates an element bound to an existing spec node (e.g. label inside it), use `text:<node-id>` for the bound text — otherwise let Excalidraw generate. **Existing IDs from disk MUST round-trip unchanged.**

---

## 9. Examples (P5 deliverable but listed here for spec parity)

### `examples/architecture.spec.json`
Architecture diagram per PRD §22.1: React Frontend → API Gateway → Auth/User services → PostgreSQL/Redis/Worker. Direction `LR`.

### `examples/flowchart.spec.json`
Login flow per PRD §22.2: User → Frontend → API → Auth → Token → Dashboard. Direction `LR`.

### `examples/sequence.spec.json`
Simple top-to-bottom sequence (TB) showing 4–5 steps.

All three MUST render successfully via `render-spec` and look reasonable in the UI.

---

## 10. Testing Notes

- Unit tests under `test/*.test.ts` use `vitest`. They exercise `src/core/*` directly (no CLI shell-out where avoidable).
- API tests use `supertest` + `src/server/http.ts` factory (not the CLI process).
- CLI exit-code tests use `child_process.spawnSync('node', ['dist/cli/...'])` after build.
- Bash tests in `test/scripts.bats` exercise the four `.sh` files end-to-end against a real (compiled) server.
- Workers MUST run `npm run build` before bash tests.
- Workers MUST NOT modify any file under `test/`.

---

## 11. Out of Scope (do not implement)

- PNG/SVG/PDF export scripts (deferred — Excalidraw UI exports natively)
- Patch/diff scenes (`patch-scene.mjs`) — future M3
- Cross-platform Windows support
- Multi-user / collaboration
- Authentication / TLS
- Cloud / SaaS integration
- MCP server
- Auto-detection of company themes / templates
