# REF-2100: PRD Addendum — MVP Scope Override

**Applies to:** EXC project · `PRD.md` v0.1
**Last updated:** 2026-04-19
**Last reviewed:** 2026-04-19
**Status:** Active
**Supersedes (in part):** PRD.md §4, §7.2, §24
**Read order for implementers:** **PRD.md → THIS FILE → CONTRACTS.md**. Where this file conflicts with PRD.md, this file wins.

---

## What Is It?

An addendum that overrides specific clauses of `PRD.md` based on D1–D20 decisions made in the kickoff session (see `EXC-2000-REF-Discussion-Tracker-2026-04-19.md`). The PRD remains authoritative for everything not listed here.

---

## Why

`PRD.md` §24.3 explicitly states "MVP only `.excalidraw` file, no PNG/SVG export." A worker reading the PRD alone would skip auto-layout (PRD §7.2) and would be ambiguous about scope. This addendum locks in the post-discussion scope.

---

## Override Table

| PRD Clause | Original Statement | This Addendum |
|---|---|---|
| §4 item 5 (non-goal) | "Does not require first version to support complex automatic layout" | **Overridden.** Auto-layout via `@dagrejs/dagre` is **IN** for MVP |
| §7.2 item 6 | "Auto-layout algorithm" listed under future versions | **Promoted to MVP** |
| §7.2 item 9 | "Export PNG/SVG/PDF" listed under future versions | **Stays in future versions.** PNG/SVG export is **OUT** of MVP — users use Excalidraw UI's built-in `Menu → Export image` instead |
| §17.2 TC-009 | (would have been added for PNG) | **Not applicable** — TC-008 covers auto-layout; no TC-009 |
| §24 item 3 | "Only support `.excalidraw` file, no PNG/SVG" | **Refined.** No script-side PNG export; PNG export is delegated to Excalidraw UI itself |
| §24 item 4 | "Only basic nodes and arrows" | **Confirmed.** Node types limited to `rectangle`, `ellipse`, `diamond`, `text`; edge types limited to `arrow`, `line` |

---

## Pinned Tech Stack (D12)

The following versions are **pinned exactly** (no caret, no tilde) in `package.json`:

| Package | Version | Purpose |
|---|---|---|
| `node` | 22.x LTS (Jod) | Engine; declared in `engines.node` |
| `react` | `19.2.5` | UI |
| `react-dom` | `19.2.5` | UI |
| `@excalidraw/excalidraw` | `0.18.0` | Canvas component (peer supports React 17/18/19) |
| `vite` | `8.0.8` | UI bundler / dev server |
| `vitest` | `4.1.4` | Test runner |
| `@dagrejs/dagre` | `3.0.0` | Auto-layout |
| `typescript` | `6.0.3` | Compiler |
| `express` | latest stable at install | HTTP server |

`bats-core` and `shellcheck` are bash-side dev dependencies (system / brew install).

---

## TS Build Contract (D11)

- All source under `src/`, `workbench/src/`, `scripts/` is **TypeScript**.
- `tsc` compiles to `dist/*.mjs`.
- `tsconfig.json`: `target=ES2022`, `module=NodeNext`, `moduleResolution=NodeNext`, `outDir=dist`, `declaration=true`.
- Bash entrypoints (`scripts/*.sh`) call `node dist/<name>.mjs`.
- Users and `SKILL.md` reference only the `.mjs` outputs and `.sh` wrappers.

---

## Behavior Contracts (D15–D20)

These supplement PRD §9–§10. Implementers MUST follow.

### D15 · Concurrency / source of truth
- The Express server is the **only writer** of `current.excalidraw`.
- `GET /api/scene` returns body + `ETag: "<sha256>"` header.
- `PUT /api/scene` requires `If-Match: "<etag>"`. Mismatch → HTTP `409 Conflict` with current ETag in response body.
- When the UI is running (PID file present + `/health` responds), CLI scripts (`render-spec`, `clear`) MUST go through the HTTP API rather than touching disk directly.
- When the UI is not running, CLI scripts write directly and create the file if missing.

### D16 · Incremental upsert
- `render-spec` defaults to **upsert by stable ID**: existing elements are updated in place; missing-from-spec elements are **kept** (not deleted).
- `--replace` flag (or `"mode": "replace"` in spec) enables full overwrite.
- Spec may declare `"deletions": ["<id>", ...]` to explicitly remove elements without `--replace`.

### D17 · Stable ID rules
- Node element ID = spec node `id` (verbatim).
- Bound text element ID = `text:<node-id>`.
- Edge element ID = `edge:<from-node-id>:<to-node-id>`. If multiple edges share `from`/`to`, append `:<index>` (e.g. `edge:a:b:1`).
- The UI MUST preserve element IDs through autosave roundtrips. Excalidraw's default ID generator must be replaced/seeded so user-created elements get IDs that follow these conventions when bound to spec nodes.

### D18 · Auto-backup
- Before any overwrite of `.excalidraw-workbench/current.excalidraw`, copy current contents to `.excalidraw-workbench/backups/current-YYYYMMDD-HHMMSS.excalidraw` (timestamp = local time, second precision).
- **Skip backup** when the new content is byte-identical to the current file (no-op write).
- The `backups/` dir is auto-created.
- No retention policy for MVP; cleanup is user-driven.

### D19 · Auto-layout
- Algorithm: `@dagrejs/dagre`.
- For nodes that have explicit `x`+`y` (or `row`+`column`), those positions are **hard constraints** — dagre only places the remaining nodes.
- `direction` field controls dagre `rankdir`: `"LR"` → left-to-right, `"TB"` → top-to-bottom.
- Default node size: 160×60 for `rectangle`/`ellipse`/`diamond`; `text` auto-sizes from label length.

### D20 · Exit codes (per PRD §14.2)
All Node CLIs MUST use these:

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | Generic error |
| 2 | Argument error |
| 3 | File not found |
| 4 | JSON parse error |
| 5 | Schema validation failure |
| 6 | Service start failure |
| 7 | Port conflict |

---

## Workflow Decisions (D6, D9)

- Worker model: `trinity-glm` (1 worker, COR-1600 direct review loop).
- Reviewer models: `trinity-codex` (Lead) + `trinity-gemini` (per COR-1602 multi-model parallel review).
- Iteration cap: **5 rounds** (overrides COR-1600/1602 default of 3 / 5 — explicitly 5 here).
- Approval gate: **both reviewers ≥ 9/10** per COR-1610 weighted matrix.
- On round-5 failure: escalate to Claude (Leader) for scope reduction or worker swap.

---

## Change History

| Date | Change | By |
|------|--------|----|
| 2026-04-19 | Initial version capturing D10–D20 overrides | Frank + Claude |
