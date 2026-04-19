# REF-1200: Session Retrospective 2026-04-19 MVP Kickoff

**Applies to:** EXC project
**Last updated:** 2026-04-19
**Last reviewed:** 2026-04-19
**Status:** Active
**Per:** COR-1200 (Session Retrospective)

---

## What Is It?

End-of-session retrospective for the kickoff session of the Excalidraw Local Skill MVP. Captures: SOPs used, what worked, what didn't, deferred items, and v1.1 backlog.

---

## Session Outcome

✅ **MVP shipped.** Both code reviewers (trinity-codex + trinity-gemini) PASSed at ≥9.0 on round 2.

| Phase | Outcome | Tests |
|---|---|---|
| P0 Bootstrap | af PRJ layer created (prefix EXC, 4 docs); deps pinned per D12; CONTRACTS.md written | — |
| P1 RED | 6 test files written by Claude (renderSpec, summarize, api-scene, auto-backup, exit-codes, scripts.bats) | 47 RED |
| P1.7 RED (round 2) | 3 regression tests added after round-1 review | 50 RED |
| P2 GREEN round 1 | trinity-glm implemented full source, UI, scripts, examples, SKILL.md | 47/47 vitest, 7/7 bats |
| P3 review round 1 | codex 8.3 FIX, gemini 9.0 borderline PASS — gate FAIL | — |
| P2 GREEN round 2 | trinity-glm fixed all 7 findings | 50/50 vitest, 7/7 bats |
| P3 review round 2 | codex 9.25 PASS, gemini 9.32 PASS — **gate PASS** | — |
| P4 Acceptance | TC-002, 003, 004, 005, 006, 007, 008 all PASS end-to-end | — |
| P5 Docs | README (10-min onboarding) + SKILL.md (10/10 sections) + this retro | — |

Total iteration: 2 review rounds (well within max 5 / D9).

---

## SOPs Actually Used

| SOP | Where | Notes |
|---|---|---|
| COR-1103 Workflow Routing | session start | Used twice — at kickoff and to map trinity workflow to COR-1600/1602 |
| COR-1402 Declare Active SOP | every phase transition | Worked smoothly |
| COR-1201 Discussion Tracking | session start + tracker updates | EXC-2000 captures D1-D20 + dispatch log |
| COR-1202 Compose Session Plan | round-trip planning | Used to generate ASCII graph user wanted |
| COR-1700 Initialize Project | P0 | `af create ref` auto-bootstrapped PRJ layer + index |
| COR-1001 Create Document | P0, P5 | EXC-2000, EXC-2100, EXC-1200 (this doc) |
| COR-1500 TDD | P1, P2 | RED→GREEN→REFACTOR with separate roles for test-author and impl-author |
| COR-1600 Direct Review Loop | P2 worker section | Single GLM worker iterating against fixed test contract |
| COR-1602 Multi-Model Parallel Review | P3 | codex (Lead) + gemini in parallel |
| COR-1610 Code Review Scoring | P3 | Both reviewers used the 5-dimension weighted matrix |
| COR-1611 Reviewer Calibration | implicit | Two rounds achieved alignment without explicit recalibration |
| COR-1300 Update Document | P5 | tracker updates throughout |
| COR-1200 Session Retrospective | P5 | this doc |

---

## What Worked

1. **Test-author / impl-author separation (COR-1500 strict).** Claude wrote the test contract; trinity-glm implemented against it. Round-1 GLM passed 47 tests on the first attempt with no test-modification attempts. Reviewers found real gaps (D15 API arbitration was uncovered by tests but spotted by both reviewers anyway), validating the multi-model review as the second line of defense.

2. **Two-reviewer parallel review (COR-1602).** codex caught architectural issues; gemini caught security / PRD-compliance issues. Independent enough that they didn't double-deduct, complementary enough that the union covered everything that mattered.

3. **PRD addendum (EXC-2100).** PRD §24.3 self-contradicts D3 (PRD says "no PNG/SVG"; D3 said "add PNG"; later D13 walked back PNG but kept dagre). Writing the addendum upfront meant GLM never read the conflict — they read PRD → addendum → CONTRACTS in order, addendum wins on conflict. No scope drift.

4. **CONTRACTS.md.** A 200-line concrete spec (file tree + type signatures + CLI flags + route shapes + exit codes + ID rules + backup rules) gave GLM an unambiguous target. Both reviewers cited CONTRACTS to ground their deductions.

5. **Pinned versions (D12).** Zero "which version did we use" rabbit holes during P3 review.

6. **Git commit at every phase boundary.** Made it trivial for round-2 reviewers to `git diff` since round-1 to scope their re-review.

---

## What Didn't Work / Improve Next Time

1. **D15 API-arbitration not test-covered upfront.** Tests covered the server side (api-scene.test.ts) but not the CLI-when-server-alive path. GLM round 1 implemented the server contract fully but missed the CLI side, and only a manual code-walk by the reviewers caught it. Lesson: when a contract crosses two binaries, write the integration test even if it's annoying (live HTTP fixture). For v1.1, add a bats test that boots the server and runs `render-spec`, asserting `(via UI API)` in stdout + a backup file appearing in `.excalidraw-workbench/backups/`.

2. **`>50` position-preservation heuristic in render.ts.** GLM picked a heuristic that satisfies the test (777, 555) but has known false negatives near origin. Both reviewers flagged it; codex deducted -0.8. Lesson: when the test value chosen for a case is far from the heuristic boundary, the test rewards a fragile implementation. Better test would have used `(15, 25)` to force GLM toward a robust signal (e.g. tracking `userMoved` provenance).

3. **PRD §24 ↔ §7.2 inconsistencies should be fixed in PRD itself**, not in an addendum. Addendum works as a tactical fix but leaves PRD self-contradictory for future readers. v1.1: open a CHG to amend PRD §24 directly per COR-1101.

4. **Task-tag coverage gap.** `af plan --task "..."` matched only the ALWAYS / TDD / scoring SOPs. To get COR-1500/1600/1602/1610 explicitly composed, I had to pin them positionally. Per COR-1202 step 7, this goes in the retro: backfill `Task tags` on COR-1600, COR-1602, COR-1603 with `[trinity, multi-model, parallel]` so future "implement with trinity" tasks auto-resolve.

5. **`current.excalidraw` runtime artifact got committed in P2 round 1.** Both reviewers flagged. Decision still open per `.gitignore` lines 17-19 (commented). v1.1: explicitly choose — commit-as-starter (then it's an asset) or ignore.

6. **`localhost` literal not DNS-checked** (`server.ts:78`, `render-spec.ts:163`). gemini round-1 advisory carried over to round 2 unchanged. Acceptable for MVP (local dev tool, not a security boundary), but logged here so it doesn't get forgotten.

7. **TS 6.0.3 doesn't support `outExtension`.** GLM workaround (post-tsc rename script) is fine but is a wart in the build pipeline. v1.1: either downgrade to TypeScript 5.x (which has `--rewriteRelativeImportExtensions`) or wait for TS to land the feature.

---

## v1.1 Backlog (carried from reviewer advisories)

1. Replace `>50` position-preservation heuristic with explicit `userMoved` marker in scene metadata.
2. Add end-to-end bats test for `render-spec` → API path (live server fixture).
3. App.tsx: seed Excalidraw's element-ID generator so user-created bound text gets `text:<container-id>` per D17.
4. PRD §24 amendment via CHG (resolve §24.3 self-contradiction durably).
5. `localhost` literal → `dns.lookup` verification before bind.
6. Constant-fold `'process.env.VITE_APP_ENABLE_TRACKING': JSON.stringify('false')` in workbench/vite.config.ts to dead-code-eliminate Excalidraw's gated Simple Analytics path.
7. Decide `current.excalidraw` gitignore vs commit-as-starter; document in CONTRIBUTING.
8. Soft warning when `--out`/`--scene` resolve outside `.excalidraw-workbench/` (PRD §11.3 documented safety posture).
9. Refactor `render-spec.ts main()` — two near-duplicate render+counter blocks (API path + disk path) could share a `computeNext` helper.
10. Clean up `as never` / `as unknown as Record<string,unknown>` casts in summarize.ts and render-spec.ts.
11. Edge-label width/height: precompute Excalidraw glyph metrics rather than approximate 100×25.
12. CLI-side stderr warning when `EXCALIDRAW_HOST` resolves to non-loopback (mirror server-side warning).
13. Update trinity skill docs: `codex exec` (v0.121.0) does not accept `-r xhigh` flag; default profile already at high reasoning.

---

## Stats

- **Reviewer rounds:** 2 (max 5 per D9 — well under)
- **GLM rounds:** 2
- **Lines of code (src/ + workbench/src/):** ~1,500 TS + ~450 bash + ~200 examples
- **Tests:** 50 vitest + 7 bats = 57 tests, all GREEN
- **Reviewer scores final:** codex 9.25, gemini 9.32 (target ≥ 9.0)
- **Commits:** 7 phase-boundary commits (P0, P1, P2.r1, P1.7, P2.r2, P3.r2 PASS, P5)
- **af docs created:** 4 (EXC-0000 index auto, EXC-1200 retro, EXC-2000 tracker, EXC-2100 addendum)
- **D-items resolved:** 20

---

## Followups for the Operator (Frank)

1. Decide on the v1.1 backlog priority — anything urgent vs anything that can wait for the next session.
2. Decide `.gitignore` policy for `.excalidraw-workbench/current.excalidraw` and `specs/` (currently commented out).
3. Optionally `cp SKILL.md ~/.copilot/skills/excalidraw-local/` to wire Copilot CLI to actually use the skill.
4. Optionally `git push` once you're satisfied (Claude has not pushed anywhere; everything is local commits on `main`).

---

## Change History

| Date | Change | By |
|------|--------|----|
| 2026-04-19 | Initial retrospective covering MVP kickoff session | Frank + Claude |
