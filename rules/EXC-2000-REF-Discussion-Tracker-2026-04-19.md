# REF-2000: Discussion Tracker 2026-04-19

**Applies to:** EXC project
**Last updated:** 2026-04-19
**Last reviewed:** 2026-04-19
**Status:** Active

---

## What Is It?

Today's session discussion tracker per COR-1201. Records all D-items raised between user and Claude during the kickoff session for the Excalidraw Local Skill MVP. Each item captures a decision, scope change, or workflow choice that drives the implementation.

---

## Active Items

| ID  | Topic | Status | Decision |
|-----|-------|--------|----------|
| D1  | Learn `af` system (af setup, af guide) | Done | Read COR-1103, COR-1201, COR-1202 |
| D2  | Read PRD and propose MVP plan | Done | Confirmed PRD §7.1 MVP scope, drafted P0–P5 phases |
| D3  | Add PNG export + auto-layout to MVP | **Revised** | Auto-layout IN (dagre); PNG export OUT (use Excalidraw UI built-in export per D13) |
| D4  | Workflow: TDD + COR-1202 + ASCII graph + trinity for dev and review | Done | Composed plan with COR-1500 / 1600 / 1602 / 1610 / 1611 |
| D5  | Confirm D3 PNG + auto-layout | Superseded by D13 | Initially confirmed both; D13 reverted PNG |
| D6  | Trinity role assignments | Done | Worker = trinity-glm; Reviewers = trinity-codex + trinity-gemini |
| D7  | Create af PRJ layer for project | Done | Prefix = `EXC`; created EXC-2000 (this doc), EXC-2100 (addendum) |
| D8  | Test stack | Done | TypeScript everywhere + vitest for TS + bats-core for bash |
| D9  | Review iteration policy | Done | Max 5 rounds (override default 3); approval gate = both reviewers ≥ 9/10 |
| D10 | PRD §24.3 contradicts D3 — write addendum | Done | EXC-2100 created to override §24.3 |
| D11 | TS delivery form | Done | `tsc` compile to `dist/*.mjs`; users see `.mjs` + bash wrappers only |
| D12 | Pin tech stack versions (latest as of 2026-04-19) | Done | Node 22 LTS (Jod), React 19.2.5, @excalidraw/excalidraw 0.18.0, Vite 8.0.8, Vitest 4.1.4, @dagrejs/dagre 3.0.0, TypeScript 6.0.3 |
| D13 | PNG export route (Puppeteer vs jsdom vs UI export) | **Cancelled** | Skipped from MVP — Excalidraw UI has built-in PNG/SVG export |
| D14 | Accept Puppeteer ~170MB Chrome download | **Moot** | D13 cancelled, no need |
| D15 | UI autosave vs script-write conflict arbitration | Done | Express is sole writer; `PUT /api/scene` uses `If-Match`/ETag; conflict → 409; CLI scripts go via API when UI alive |
| D16 | render-spec full-replace vs incremental upsert | Done | Default upsert by stable ID; do not delete existing elements; `--replace` flag or explicit spec deletion marker required to remove |
| D17 | Stable ID contract scope | Done | `<node-id>` for nodes; `text:<node-id>` for text; `edge:<from>:<to>` for edges; UI edits preserve original IDs |
| D18 | auto-backup in MVP? | Done | Yes. Every overwrite of `current.excalidraw` first backs up to `.excalidraw-workbench/backups/current-YYYYMMDD-HHMMSS.excalidraw`; no-op identical-content writes skip backup |
| D19 | Layout algorithm + mixed-mode hints | Done | `@dagrejs/dagre`; explicit `x`/`y`/`row`/`column` are hard constraints; dagre only positions unanchored nodes |
| D20 | Test + repo strategy | Done | All 8 PRD §14.2 exit codes covered by acceptance tests; bash via `bats-core` + `shellcheck`; commit `package-lock.json`; `.gitignore` per PRD §26 |

---

## Archived Items

(none — D1 through D20 are all live decisions for this session.)

---

## Deferred Items

(none.)

---

## Session State

- `next_d` = 21
- Active SOPs in this session: COR-1103, COR-1201, COR-1202, COR-1402, COR-1500, COR-1600, COR-1602, COR-1610, COR-1611, COR-1700, COR-1001, COR-1300, COR-1200
- Trinity workers spawned this session: (logged at dispatch time below)

---

## Trinity Dispatch Log

(populated by Claude when each Agent call is made)

| Time | Phase | Subagent | Round | Notes |
|------|-------|----------|-------|-------|
| 2026-04-19 P2.1 dispatch | P2 GREEN | trinity-glm | 1 | Implement src/, workbench/, scripts/, examples/, SKILL.md to satisfy all RED tests — returned: 47 vitest + 7 bats GREEN |
| 2026-04-19 P3.1 dispatch | P3 review | trinity-codex (Lead) | 1 | Code review — architecture / TS / tests / API arbitration / Excalidraw schema. **Returned: 8.3/10 FIX** (3 blocking: D15 API bypass, upsert overwrites user positions, boundElements missing arrows) |
| 2026-04-19 P3.1 dispatch | P3 review | trinity-gemini | 1 | Code review — PRD §11 security / §17 acceptance / §14.2 exit codes / §21 backup / no MCP. **Returned: 9.0/10 borderline PASS** (1 blocking: same as codex's D15 finding) |
| 2026-04-19 P3.2 gate | P3 synthesis | claude (Leader) | 1 | **FIX** — both reviewers agree on D15 blocker; codex catches 2 more. Round 2 dispatched. |
| 2026-04-19 P2.3 dispatch | P2 GREEN | trinity-glm | 2 | Fix 7 round-1 findings — returned: 50/50 vitest + 7/7 bats GREEN; 4 files modified +376/-72 |
| 2026-04-19 P3.3 dispatch | P3 review | trinity-codex (Lead) | 2 | Re-review focused on round-1 findings — **Returned: 9.25/10 PASS** |
| 2026-04-19 P3.3 dispatch | P3 review | trinity-gemini | 2 | Re-review focused on round-1 findings — **Returned: 9.32/10 PASS** |
| 2026-04-19 P3.4 gate | P3 synthesis | claude (Leader) | 2 | **PASS** — both reviewers ≥ 9.0. Proceeding to P4 acceptance. |
| 2026-04-19 P4 acceptance | P4 | claude (Leader) | — | TC-002..TC-008 all PASS end-to-end (incl. live D15 verification: render-spec → "(via UI API)") |
| 2026-04-19 P5 docs | P5 | claude (Leader) | — | README.md (10-min onboarding), SKILL.md verified (10/10 sections), EXC-1200 retrospective written |
| 2026-04-19 SESSION END | — | claude (Leader) | — | **MVP shipped.** All D1-D20 resolved. v1.1 backlog in EXC-1200. |

---

## Change History

| Date | Change | By |
|------|--------|----|
| 2026-04-19 | Initial version with D1–D20 captured | Frank + Claude |
