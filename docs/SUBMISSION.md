# Devpost submission draft — Flick Foundry

Category: **Event Mini Game**. Also entering the **AI Workflow Story**
bonus (see the pending JetBrains step in AI-WORKFLOW.md — the bonus only
counts JetBrains IDEs / Junie / Air, so that pass must happen before
submission for the bonus claim to be true).

Deadline: 2027-01-13 08:00 NZDT. Entrant: Lin (solo).

---

## Inspiration

Event booths live or die on the first ten seconds: a passer-by either
gets it instantly or keeps walking. The judges for this category named
exactly what works — a real gamer-skill drill (aim, flick, reaction) and
a local leaderboard that survives booth Wi-Fi. Flick Foundry is built
around those two hooks: a 90-second flick-shot drill in an original
sky-forge, where the score chase on a second monitor does the attracting.

## What it does

Ember orbs pop up over floating anvils; click them to score. Faster flicks
earn a reaction bonus, consecutive hits build a combo multiplier up to
x3.0, and dark spiky ash shards punish spray-clicking (−150 and combo
reset). Difficulty ramps across the 90 seconds — faster spawns, shorter
lifetimes, up to five targets at once, more decoys, smaller orbs. The run
ends on a score screen (score, hits, accuracy, best combo, average
reaction), top-10 players enter arcade-style initials on a mouse-friendly
letter pad, and a separate `?board=1` view turns any second monitor into
a live, offline leaderboard.

## How we built it

Plain HTML/CSS/JavaScript with zero dependencies and no build step — the
game runs from a double-clicked `index.html`, fully offline. All art is
procedural canvas drawing; all sound is synthesized with WebAudio. Game
rules live in a pure-logic module (`js/logic.js`) covered by 15 unit
tests; the browser shell (`js/game.js`) handles rendering, input and the
attract → play → score → reset loop. A headless-Chrome harness plays real
runs end-to-end (clicking actual targets, saving scores, checking the
board view and `file://` loading) and captures the screenshots.

The build itself was AI-assisted: Muse (an AI agent) produced the
concept shortlist, code, tests and docs under Lin's direction in a single
sprint, with automated verification at each step. The full, honest
workflow story — including the JetBrains IDE/Junie pass, which is Lin's
step and is marked pending until done — is in `docs/AI-WORKFLOW.md`.

## Challenges

- **Booth-proofing the loop.** No tutorial, one click to start, instant
  restart, auto-return to attract after 45 s idle on the score screen,
  pause on focus loss, and a fully zeroed state between players.
- **Fair decoys.** Shards are distinct by shape *and* colour (spiky
  diamond + X vs glowing orb) for colour-blind players, never spawn as
  the first targets, and never leave the field without an orb to hit.
- **Offline everything.** No CDN, fonts, assets or network calls; scores
  persist in `localStorage` with an in-memory fallback, and the board view
  syncs via storage events plus polling.

## Accomplishments

- Complete booth loop: attract → 90 s run → score/initials → leaderboard
  → instant restart or clean reset, verified by automated playthroughs
  with zero console errors.
- Second-monitor leaderboard that works with no Wi-Fi.
- 15/15 logic tests and 13/13 headless smoke checks passing; screenshots
  captured from real gameplay by the test harness.

## What's next

- Lin's JetBrains pass on his own machine (licences already redeemed to
  2027-02-20; WebStorm + a real Junie task, e.g. difficulty tuning) and
  the evidence write-up for the AI Workflow bonus.
- Possible additions if time allows: golden bonus orbs, daily-seed mode,
  attract-mode auto-demo.

## Booth-suitability proof points

| Requirement | Flick Foundry |
|---|---|
| Session under 3 minutes | 90-second run; full loop ≈ 2 minutes with initials |
| Simple controls | Mouse only; one click to start |
| No tutorial | One line on the attract screen; first orb is up instantly |
| Clean reset | Play Again / Done / 45 s idle auto-return; state fully zeroed |
| Sustained use | No leaks by design (bounded particles/targets), pause on focus loss, works fullscreen, offline |
| Complete loop | Attract → play → score + stats → initials → leaderboard |
| Gamer-skill hook | Flick/reaction drill with reaction bonus + combo |
| Offline leaderboard | `localStorage` top 10 + `?board=1` second-monitor view |

## Remaining submission checklist

- [x] **JetBrains licences:** All Products Pack then AI Ultimate redeemed
      2026-12-20, both active to 2027-02-20; Junie token created/stored;
      Junie CLI authenticated from Muse sandbox but task backend
      unreachable there (see `docs/AI-WORKFLOW.md`).
- [ ] **JetBrains pass (Lin, own machine):** open project in
      WebStorm/Rider; run a real Junie task; fill in the evidence
      placeholder in `docs/AI-WORKFLOW.md`.
- [x] **Working access link:** https://flick-foundry.pages.dev/
      (Cloudflare Pages, verified loading and playable 2026-12-20).
- [ ] **Repository link + visibility decision (Lin):** repo is private by
      default; re-check the hackathon's repo-public/licence requirements
      at submission review and decide with Lin before making it public.
- [x] **Demo video recorded:** `docs/flick-foundry-demo.mp4` (~2:15, real
      automated gameplay capture + voiceover, 75 s run disclosed in script).
- [x] **Demo video public:** https://youtu.be/jQy9g3RQOl0 (2:15, published 2026-12-20).
- [ ] **Screenshots:** upload from `docs/screenshots/` (start, gameplay,
      score, saved, board).
- [ ] **Tooling explanation:** finalise from `docs/AI-WORKFLOW.md` once
      the JetBrains step is real.
- [ ] Final read-through and submit (Lin reviews first; deadline
      2027-01-13 08:00 NZDT).
