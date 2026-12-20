# AI-assisted workflow story — Flick Foundry

This document is the honest record of how Flick Foundry was made, for the
Cloud9 x JetBrains hackathon's methodology write-up, tooling explanation
and AI Workflow Story bonus. It distinguishes what has actually happened
from what is still to be done. Nothing in here is aspirational dressed up
as fact.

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

## What actually happened (2026-12-20 sprint)

1. **Rules first.** Before building, the official submission specifics
   were re-checked and turned into constraints: session under 3 minutes,
   simple controls, no tutorial, clean reset between players, sustained-use
   responsiveness, a complete start → play → score loop, and the judges'
   named next-level hooks (a real gamer-skill drill — aim/flick/reaction —
   plus an offline local leaderboard, ideally on a second monitor).
2. **Concept shortlist.** Three booth-shaped concepts were drafted
   (Flick Foundry, a skyline flight game, a pick/ban reaction game) with
   fit and build-risk notes. Lin let the default stand: Flick Foundry, the
   flick-shot drill the judges named.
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
- **JetBrains licences redeemed; Junie CLI authenticated, task run
  blocked on network.** On 2026-12-20 Lin's hackathon codes were redeemed
  in order (All Products Pack first, then AI Ultimate), both active to
  2027-02-20. A Junie CLI token was generated at junie.jetbrains.com/cli
  and stored in Muse's secure credential store (never in this repo).
  Junie CLI 26.9.7 (`@jetbrains/junie`) was then run against this
  project with that token via a surrogate-credential helper: it printed
  "Authenticated successfully", then failed with "Connection failed"
  while building the task issue, before making any change. The CLI's
  task backend is not reachable from Muse's sandbox network (only the
  registered junie.jetbrains.com host is credential-swapped), so no
  Junie-authored change exists yet. See next section for the exact
  remaining step.

## ⚠️ To be completed by Lin: genuine JetBrains pass

The hackathon requires genuine use of a JetBrains tool (IDE, Junie or
Air), and the AI Workflow bonus only counts JetBrains IDEs / Junie / Air.
Muse's work above does **not** satisfy that, and this repo does not claim
otherwise. The remaining steps, in order:

1. ~~Redeem the hackathon codes~~ Done 2026-12-20: All Products Pack
   then AI Ultimate, both to 2027-02-20; Junie token created and stored.
2. Open this project in **WebStorm** (natural fit for a JS game) or Rider
   on Lin's own machine, signed in with the same JetBrains account.
3. Run at least one **real Junie task** on the codebase there (the
   sandbox attempt authenticated but could not reach Junie's task
   backend) — good candidates:
   tune the difficulty ramp in `js/logic.js` (`difficultyAt`), add a
   "golden orb" bonus target, or have Junie review/extend the test suite.
   Keep whatever it produces that is genuinely useful; commit it so the
   `.idea/` / Junie artefacts and the change itself are in the repo as
   evidence.
4. Fill in the placeholder below with what was actually done (IDE + version,
   Junie task prompt in summary, what changed, what was kept/rejected).

### Placeholder — JetBrains evidence (fill in after the pass)

- IDE used / version: _TBD_
- Junie task(s) run: _TBD_
- Changes kept from Junie: _TBD_
- Notes on the experience (for the workflow story): _TBD_

Until this section is filled in from real use, any submission text derived
from this document must keep the JetBrains step marked as pending.
