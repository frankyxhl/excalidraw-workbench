# Excalidraw Local Skill

A local-first GitHub Copilot CLI Skill for authoring Excalidraw diagrams from natural-language prompts. **No MCP required.** Everything runs on your machine, bound to `127.0.0.1`.

> Use this when company policy forbids MCP servers but you still want AI-assisted, editable, version-controlled diagrams alongside your code.

---

## 10-minute onboarding

### 1. Prerequisites

- **Node.js 22 LTS (Jod)** — `node --version` should print `v22.x.x`
- **bash** + **curl** (built into macOS / Linux)
- (optional, for tests) `bats-core` — `brew install bats-core`

### 2. Install

```bash
git clone <this-repo> excalidraw-workbench
cd excalidraw-workbench
npm install
npm run build
```

`npm run build` compiles TypeScript to `dist/*.mjs` and bundles the React UI to `workbench/dist/`. Both are required.

### 3. Start the local UI

```bash
bash scripts/start.sh
# → started: http://127.0.0.1:3131 (pid=12345)
# → scene:   /path/to/.excalidraw-workbench/current.excalidraw
```

Open the URL in your browser. You'll see an empty Excalidraw canvas with a small header strip showing the scene path and a save indicator.

The server **only** listens on `127.0.0.1`. To expose it on the LAN you must explicitly opt in via `EXCALIDRAW_ALLOW_REMOTE=1` (a stderr warning will be printed). Don't.

### 4. Render your first diagram

Pick one of the bundled examples:

```bash
node dist/cli/render-spec.mjs examples/architecture.spec.json --replace
# → rendered 30 elements (30 new, 0 updated, 0 kept) → http://127.0.0.1:3131/api/scene (via UI API)
```

Refresh the browser tab. The architecture diagram appears, fully editable.

### 5. Manually edit in the browser

Drag boxes, change colors, add a sticky note. The UI auto-saves to `current.excalidraw` (debounced 800ms) using HTTP `PUT /api/scene` with `If-Match` ETag arbitration so concurrent CLI writes can't clobber your edits.

Before any overwrite, the previous scene is copied to `.excalidraw-workbench/backups/current-YYYYMMDD-HHMMSS.excalidraw`.

### 6. Have AI summarise & continue

```bash
node dist/cli/summarize-scene.mjs .excalidraw-workbench/current.excalidraw
```

Paste the output into Copilot CLI and ask it to make changes — e.g.

> Use the local Excalidraw skill. The summary above shows the current scene. Add a "Rate Limiter" rectangle between `frontend` and `gateway`, then re-render incrementally without redrawing the rest.

Copilot will produce a new spec; you re-run `node dist/cli/render-spec.mjs <new-spec>` (no `--replace`) and the server's upsert merges by stable ID, **preserving your manual edits and the rest of the diagram**.

### 7. Stop the server

```bash
bash scripts/stop.sh
```

That's it. You're 10 minutes in.

---

## Reference

### Working directory

All runtime state lives under `.excalidraw-workbench/` next to your repo:

```
.excalidraw-workbench/
├── current.excalidraw       # the live scene
├── backups/                 # auto-backups before every overwrite (gitignored)
├── exports/                 # for user exports from the UI's built-in export menu (gitignored)
├── server.pid               # gitignored
└── server.log               # gitignored
```

### Spec format

A `diagram.spec.json` is a high-level intermediate format that's easier for an LLM to produce than raw Excalidraw JSON. See `examples/architecture.spec.json` for the full shape and `CONTRACTS.md` §2 for the type definition.

Minimal example:

```json
{
  "title": "Login flow",
  "direction": "LR",
  "nodes": [
    { "id": "user", "label": "User" },
    { "id": "frontend", "label": "Frontend" },
    { "id": "api", "label": "API" }
  ],
  "edges": [
    { "from": "user", "to": "frontend", "label": "submits" },
    { "from": "frontend", "to": "api", "label": "POST /login" }
  ]
}
```

Nodes without `x`/`y`/`row`/`column` get auto-laid-out via [dagre](https://github.com/dagrejs/dagre). Explicit positions are hard constraints — dagre routes around them.

### Commands

```bash
bash scripts/start.sh                 # start UI
bash scripts/stop.sh                  # stop UI
bash scripts/status.sh                # check UI status (exit 0 = running, 1 = not)
bash scripts/clear.sh --force         # clear current scene (auto-backs-up first)

node dist/cli/render-spec.mjs <spec> [--out <path>] [--replace] [--no-backup]
node dist/cli/summarize-scene.mjs <scene> [--json] [--max-elements N]
```

`render-spec` automatically routes through the UI's HTTP API when the server is alive (PID + `/health` check). Otherwise it writes to disk directly. Either way, auto-backup applies.

### Environment variables

| Var | Default | Purpose |
|---|---|---|
| `EXCALIDRAW_PORT` | `3131` | UI / API port |
| `EXCALIDRAW_HOST` | `127.0.0.1` | Bind address |
| `EXCALIDRAW_ALLOW_REMOTE` | unset | Set to `1` to allow non-loopback bind (with warning) |

### Exit codes (CLIs)

| Code | Meaning |
|---|---|
| 0 | success |
| 1 | generic error |
| 2 | argument error |
| 3 | file not found |
| 4 | JSON parse error |
| 5 | schema validation failure |
| 6 | service start failure |
| 7 | port conflict |

---

## How it fits with Copilot CLI

Copy or symlink the repo's `SKILL.md` into your Copilot CLI skills directory:

```bash
mkdir -p ~/.copilot/skills/excalidraw-local
cp SKILL.md ~/.copilot/skills/excalidraw-local/
```

Then in Copilot CLI:

```
> Use /excalidraw-local to draw the auth flow: User → Frontend → Auth → DB. LR layout.
```

Copilot reads `SKILL.md`, generates a spec, calls `render-spec`, and tells you to refresh the browser. See `SKILL.md` §10 for more example prompts.

---

## Security & local-first

- All scene data lives in `.excalidraw-workbench/` — nothing leaves your machine
- Server binds to `127.0.0.1` only (override requires explicit env var with stderr warning)
- No telemetry, no analytics, no CDN-loaded assets at runtime
- No MCP server / client anywhere in the codebase
- No `sudo`, no `curl | bash`, no `--no-verify` git tricks
- All dependencies pinned to exact versions in `package.json`; lockfile committed
- Auto-backup before every overwrite — recoverable from `.excalidraw-workbench/backups/`

For a full audit checklist see PRD §11.

---

## Architecture

```
GitHub Copilot CLI  ─reads─▶  SKILL.md
                                  │
                                  │ runs (with user approval)
                                  ▼
                  scripts/render-spec  ───── PUT /api/scene ─────┐
                                                                 │
                                                                 ▼
                  scripts/summarize-scene  ◀── GET /api/scene ── Express server (127.0.0.1)
                                                                 │
                                                                 │ reads/writes
                                                                 ▼
                                              .excalidraw-workbench/current.excalidraw
                                                                 ▲
                                                                 │ autosave (PUT, debounced 800ms)
                                                                 │
                                              Browser  ◀── Vite + React + Excalidraw UI
```

When the UI server is running, the CLI tools route through the HTTP API and the server is the **sole writer** to disk. This means your manual edits and concurrent script writes can't silently overwrite each other — the server's `If-Match`/ETag arbitration returns `409 Conflict` on a stale write, which the CLI handles by refetching, re-rendering against the latest scene, and retrying once.

---

## Development

```bash
npm test                       # vitest unit + integration tests
npm run test:bats              # bash script tests (requires bats-core)
npm run test:all               # both
npm run typecheck              # tsc --noEmit
npm run build                  # tsc + rename .js→.mjs + vite build
```

Test status as of v0.1: **50 vitest + 7 bats GREEN**, both code reviewers PASS at ≥9.0/10.

---

## Project layout

```
.
├── PRD.md                  # product requirements (Chinese, authoritative)
├── CONTRACTS.md            # module IO contracts (read by AI workers)
├── SKILL.md                # GitHub Copilot CLI skill manifest
├── README.md               # this file
├── package.json            # exact-pinned dependencies
├── rules/                  # af PRJ-layer docs (decisions + addenda)
├── src/                    # TypeScript source → compiled to dist/*.mjs
│   ├── core/               # pure logic (render, layout, summarize, scene-store, ...)
│   ├── cli/                # CLI entrypoints
│   └── server/             # Express factory (createApp)
├── workbench/              # Vite + React + Excalidraw UI
├── scripts/                # bash wrappers
├── examples/               # 3 example specs
├── test/                   # vitest + bats tests
└── .excalidraw-workbench/  # runtime state (mostly gitignored)
```

---

## Out of scope (not in MVP)

- PNG / SVG / PDF export from CLI (use Excalidraw UI's built-in `Menu → Export image`)
- Multi-user / live collaboration
- Cross-platform Windows support
- MCP server or client integration
- Automatic theme / corporate-style packs
- Mermaid / PlantUML import

See PRD §4 + `rules/EXC-2100-REF-PRD-Addendum-MVP-Scope-Override.md` for the full out-of-scope list.

---

## License

(Add your team's license here.)
