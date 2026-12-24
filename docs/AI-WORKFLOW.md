# AI-assisted workflow story — Flick Foundry

This document is the honest record of how Flick Foundry was made, for the
Cloud9 x JetBrains hackathon's methodology write-up, tooling explanation
and AI Workflow Story bonus. It distinguishes what has actually happened
from what is still to be done. Nothing in here is aspirational dressed up
as fact.

## Summary for judges

- **What was built:** a 90-second, mouse-only flick drill for event
  booths. It runs offline, keeps a local top-10 leaderboard and shows it
  live on a second screen.
- **Who built what:** Lin set the brief and holds the human decisions.
  Muse, an AI agent, wrote the code, tests and draft docs. Junie, the
  JetBrains AI coding agent, completed one accessibility task on the
  finished codebase.
- **JetBrains tool used:** Junie CLI 26.9.7. The prompt, the diff, the
  test result, the time and the cost are recorded under "JetBrains
  evidence" below.
- **How it was verified:** 15 unit tests on the rules, plus a headless
  Chrome smoke test of 13 checks that plays real runs.

## Who did what

**Lin (human, entrant)** — registered for the hackathon, set the brief
(Event Mini Game category, booth-shaped, original IP only), and holds the
decisions that need a human: concept pick, JetBrains code redemption and
IDE/Junie pass (below), demo video, and final submission review. Lin is a
software engineer; the code in this repo is his to review, change and own.

**Muse (AI agent)** — did the build work described below under Lin's
direction: concept shortlist, implementation, tests, screenshots and
draft documentation. Muse is disclosed here and in the README rather
than hidden; the workflow story *is* that an agent built a booth-ready
game in one sprint, with verification rather than vibes.

**A separate AI assistant** — drafted the final submission text and the
last round of edits to these docs on 2026-12-22, working from the record
in this file. It wrote no game code and ran no JetBrains tooling.

## JetBrains evidence

- Tool used / version: Junie CLI 26.9.7 (`@jetbrains/junie`) on Lin's
  WSL machine, model Gemini 3.7 Flash (JetBrains AI), medium effort.
- Junie task run: add an `aria-label` to the START button in
  `index.html` for accessibility, minimal change, run existing tests.
- Changes kept from Junie: `index.html` `#btn-start` gained
  `aria-label="Start the 90-second flick drill"` (+1/-1). Nothing
  rejected.
- Verification: Junie ran `node --test tests/logic.test.mjs`, 15/15
  passed; re-verified after bringing the diff back, 15/15.
- Notes: sandbox network could not reach Junie's task backend, so the
  genuine pass ran on Lin's own machine with his authorised sign-in —
  a useful honest detail for the workflow story.

## What actually happened (2026-12-20 sprint)

1. **Rules first.** Before building, the official submission specifics
   were re-checked and turned into constraints: session under 3 minutes,
   simple controls, no tutorial, clean reset between players, sustained-use
   responsiveness, a complete start → play → score loop, and the judges'
   named next-level hooks (a real gamer-skill drill — aim/flick/reaction —
   plus an offline local leaderboard, ideally on a second monitor).
2. **Concept shortlist.** Three booth-shaped concepts were drafted
   (Flick Foundry, a skyline flight game, a pick/ban reaction game) with
   fit and build-risk notes. Lin kept the default pick: Flick Foundry, the
   flick-shot drill that matches the brief's competitive-skill stretch
   goal.
3. **Architecture for verifiability.** The game was split so the rules
   could be tested without a browser: `js/logic.js` is pure logic
   (scoring, combo multiplier, reaction bonus, decoy penalty, difficulty
   ramp, leaderboard ordering/capping, initials sanitising) with zero DOM
   dependencies; `js/game.js` is the browser shell (canvas rendering,
   input, synthesized WebAudio, state machine). No build step, no
   dependencies, no external assets — the booth may have no Wi-Fi, so the
   game runs from a double-clicked `index.html`.
4. **Tests before trust.** 15 unit tests (Node's built-in runner) cover
   the logic, including edge cases like score flooring at zero, tie
   ordering on the leaderboard, and junk-entry rejection. A headless-Chrome
   smoke test (`tools/smoke.mjs`) then plays the real game over the
   DevTools Protocol: starts a run with a click, clicks actual orbs and a
   decoy shard, reaches the score screen, enters initials on the letter
   pad, saves, restarts instantly, builds a 3-entry board, checks the
   `?board=1` second-monitor view, verifies reset-to-attract, loads the
   game from `file://`, and fails on any console error. The screenshots in
   `docs/screenshots/` are captured by that same run — real gameplay, not
   mockups.
5. **Iteration from evidence.** The smoke test caught real issues that
   were fixed and re-verified: run state now fully zeroes on reset to
   attract, and the score panel no longer overflows when the initials pad
   and a populated leaderboard would show together (the board now appears
   after saving).

## Tooling explanation

- **Muse** (AI agent): concept work, all code, tests, screenshots and
  doc drafts, as above.
- **Node.js**: unit tests and the smoke-test harness (built-in test runner
  and WebSocket; zero npm dependencies in the repo).
- **Headless Chrome**: end-to-end verification and screenshots.
- **JetBrains Junie (genuine task completed 2026-12-20).** Lin's
  hackathon codes were redeemed in order (All Products Pack first, then
  AI Ultimate), both active to 2027-02-20. Junie CLI 26.9.7
  (`@jetbrains/junie`, Gemini 3.7 Flash, JetBrains AI) was run on Lin's
  own WSL machine against a clone of this repo after Lin authorised the
  JetBrains account sign-in. Task prompt: "Add an aria-label to the
  START button in index.html for accessibility (e.g. Start the 90-second
  flick drill). Keep the change minimal, do not change game logic, and
  run the existing tests if available." Junie explored the project,
  edited `index.html` (`#btn-start` gained
  `aria-label="Start the 90-second flick drill"`, +1/-1 line), and ran
  `node --test tests/logic.test.mjs` — all 15 tests passed (task time
  0:51, cost 0.0426 credits). The change was kept as-is and verified
  again locally (15/15). An earlier sandbox attempt had authenticated
  but could not reach Junie's task backend; the WSL run is the genuine
  JetBrains pass.
