# Devpost submission text — Flick Foundry

This file holds the text prepared for the Devpost entry, so the repo and
the entry tell the same story.

- **Hackathon:** Cloud9 x JetBrains: Sky's The Limit Hackathon 2026
- **Category:** Category 3 (Event Mini Game)
- **Bonus prize entered:** Best AI-Powered Workflow Story, with
  [AI-WORKFLOW.md](AI-WORKFLOW.md) as the write-up
- **Entrant:** Lin (solo)
- **Demo:** https://flick-foundry.pages.dev/
- **Video:** https://youtu.be/jQy9g3RQOl0 (2:15, published 2026-12-20)
- **JetBrains licences:** All Products Pack, then AI Ultimate, redeemed
  2026-12-20, both active to 2027-02-20
- **JetBrains tooling:** one Junie CLI task, completed 2026-12-20; the
  evidence is in [AI-WORKFLOW.md](AI-WORKFLOW.md)

---

## Elevator pitch

A 90-second, mouse-only flick drill for event booths: one click to start, no tutorial, clean reset, and a live second-screen leaderboard that works with no Wi-Fi.

## About the project

### Inspiration

Event booths live or die on the first ten seconds: a passer-by either gets it at once or keeps walking. The Category 3 brief asks for a run under three minutes, controls that need no tutorial and a clean reset between players. It also names two stretch goals: a mechanic tied to a real competitive skill, and a leaderboard that works without Wi-Fi.

Flick Foundry is built around those two hooks. It is a flick drill that rewards speed and punishes spray-clicking, and its score chase sits on a second screen where the next person in line can see it.

### What it does

Flick Foundry is a 90-second, mouse-only aim drill set in an original sky-forge.

- **Hit embers, skip ash.** Glowing ember orbs score 100 points plus up to 100 more for a fast reaction. Dark, spiky ash shards cost 150 points and reset your combo. Clicking empty sky resets it too.
- **Combo.** Each consecutive hit adds 0.1x, up to 3.0x.
- **It gets harder.** Across the run, spawns speed up, targets live for less time, the cap on targets rises from two to five, shards become more common and orbs shrink.
- **Fair decoys.** Shards differ from orbs by shape as well as colour, so the game does not rely on colour vision. The first two targets of a run are always orbs, and a shard only appears while an orb is on screen.
- **A readout, not just a number.** The end screen shows score, hits, accuracy, best combo, average reaction time, shards hit and orbs that escaped.
- **Top 10 on the spot.** Make the board and enter three initials on an on-screen letter pad. No keyboard needed.

Built for the people who run the booth:

- **One click to start.** No tutorial, no menu. The first orb is already on screen.
- **It resets itself.** Play Again restarts at once. An abandoned score screen returns to the start screen after 45 seconds. The run pauses if the window loses focus.
- **Second-screen leaderboard.** Open `?board=1` on another display for a top 10 in large type that highlights the newest entry and updates live.
- **No Wi-Fi, no install.** Zero dependencies, no CDN, no external fonts or assets. Scores live in the browser's local storage, and the game runs from a double-clicked `index.html`.
- **Tunable.** `?seconds=60` shortens runs when the line is long. Any value from 10 to 180 seconds works.
- **Original IP only.** All art is procedural canvas drawing and all sound is synthesized with WebAudio. No third-party names, logos, art or audio.

### How I built it

Flick Foundry is plain HTML, CSS and JavaScript with no build step. `js/logic.js` holds the rules as pure functions with no DOM access: scoring, combo, reaction bonus, shard penalty, difficulty ramp, leaderboard ordering and initials sanitising. `js/game.js` is the browser shell: canvas rendering, input, synthesized audio and the state machine.

**AI disclosure.** I am a solo entrant. I set the brief (Event Mini Game, booth-shaped, original IP only), went with the default pick from a shortlist of three concepts, and do the final review and submission myself. The code, tests, screenshots and first-draft docs were written by Muse, an AI agent, working to my direction in a sprint on 2026-12-20. This submission text was drafted with a separate AI assistant, working from the records in the repo.

**JetBrains tooling.** Junie, the JetBrains AI coding agent, was then run on the finished codebase through Junie CLI 26.9.7 on my own WSL machine. It was asked to add an accessibility label to the START button with a minimal change and to run the existing tests. Junie explored the project, edited `index.html` (+1/-1 line) and ran the test suite: 15 of 15 passed. The change was kept as-is. This is the one Junie task in the build. The full prompt, diff summary, time and cost are in `docs/AI-WORKFLOW.md`.

**Verification.** 15 unit tests cover the rules. A headless Chrome smoke test of 13 checks then plays the real game over the DevTools Protocol: it starts a run with a click, clicks real orbs and a shard, reaches the score screen, enters initials on the letter pad, saves, restarts, builds a three-entry board, checks the second-screen view, verifies the reset to the start screen, loads the game from `file://` and fails on any console error. The screenshots in the gallery were captured by that same automated run.

### Challenges I ran into

- **Booth-proofing the loop.** The smoke test found that run state was not fully zeroed when the game reset to the start screen. That is fixed and re-verified.
- **Fitting one screen.** The score panel overflowed when the initials pad and a populated leaderboard showed together. The board now appears after saving.
- **Offline everything.** There are no CDN links, fonts, assets or network calls. Scores persist in local storage with an in-memory fallback, and the second-screen board syncs through storage events with a polling fallback.
- **Getting a genuine JetBrains run.** A first Junie attempt from the AI agent's sandbox authenticated but could not reach Junie's task backend, so the genuine pass ran on my own machine with my own sign-in.

### Accomplishments that I'm proud of

- A complete booth loop with one line of on-screen instruction: start, play, time-up, stats, save, leaderboard, play again.
- A second-screen leaderboard that updates live with no network at all.
- Rules covered by 15 unit tests, and a smoke test that plays the real game instead of mocking it.
- Zero dependencies and zero third-party assets, so there is nothing to install and nothing to fetch at a venue.

### What I learned

- Splitting the pure rules from the browser shell made agent-written code checkable: the rules can be tested without a browser.
- A smoke test that plays the real game caught bugs that the unit tests could not see.
- An AI agent's sandbox may not reach a vendor's backend. The genuine Junie run had to happen on my own machine.

### What's next for Flick Foundry

Possible additions: golden bonus orbs, a daily-seed mode and an attract-mode auto-demo.

## Built with

javascript, html5, css3, canvas, web-audio-api, localstorage, node.js, chrome-devtools-protocol, cloudflare-pages, junie

## Methodology write-up

**Approach: treat the Category 3 brief as a test plan.** Before any code, the submission specifics were turned into constraints. Each one maps to something you can check:

- **Run under 3 minutes:** 90 seconds by default, tunable from 10 to 180 with `?seconds=`.
- **No tutorial, simple controls:** mouse only, one click to start, and the first orb is already on screen.
- **Clean reset between players:** Play Again restarts at once, an abandoned score screen returns to the start screen after 45 seconds, and run state is fully zeroed.
- **Responsive under sustained use:** no network calls and no dependencies, only canvas drawing and synthesized audio. Every effect has a fixed lifetime and targets are capped at five, so nothing builds up between runs. A headless Chrome smoke test plays four real runs, three of them back to back in one page session, and fails on any console error.
- **Complete loop:** start, play, time-up, stats, save, leaderboard, play again.
- **Stretch goal, competitive skill:** the drill scores flick speed through a reaction bonus, and target discipline through ash shards and missed clicks that reset the combo. It reports accuracy and average reaction time at the end.
- **Stretch goal, offline leaderboard:** a local top 10, plus a second-screen board at `?board=1` that updates live with no network.

**How it solves the booth problem.** Staff open one file, press fullscreen and walk away. A visitor needs one click and no explanation. The game cleans up after every player, keeps running without Wi-Fi, and puts a live leaderboard on a second display for the next person in line.

## JetBrains tooling explanation

**JetBrains tool used: Junie, the JetBrains AI coding agent, through Junie CLI 26.9.7 (`@jetbrains/junie`), model Gemini 3.7 Flash via JetBrains AI.**

- **Licences:** the hackathon's All Products Pack code and then the AI Ultimate code were redeemed in that order. Both are active to 2027-02-20.
- **Where it ran:** on my own WSL machine, against a clone of the public repo, after I authorised the JetBrains account sign-in.
- **Task prompt, verbatim:** "Add an aria-label to the START button in index.html for accessibility (e.g. Start the 90-second flick drill). Keep the change minimal, do not change game logic, and run the existing tests if available."
- **What Junie did:** explored the project, edited `index.html` (`#btn-start` gained `aria-label="Start the 90-second flick drill"`, +1/-1 line) and ran `node --test tests/logic.test.mjs`. All 15 tests passed. Task time 0:51, cost 0.0426 credits.
- **What was kept:** the change as-is, verified again locally (15/15). Nothing was rejected.
- **Scope, stated plainly:** this is the one Junie task in the build. The rest of the code was written by a different AI agent, as disclosed in the project description.

Full record: `docs/AI-WORKFLOW.md` in the repo.

## Testing instructions

No login and no install. After the page loads, no network is needed.

1. Open https://flick-foundry.pages.dev/ in a desktop browser with a mouse. Click START or press Space.
2. Click the glowing ember orbs. Avoid the dark spiky ash shards: each costs 150 points and resets the combo. A run lasts 90 seconds.
3. At "Time!", check the stats. If the score makes the top 10, enter three initials on the letter pad and press SAVE SCORE. PLAY AGAIN restarts at once.
4. Second screen: open https://flick-foundry.pages.dev/?board=1 in another window of the same browser. It updates as scores are saved.
5. Short on time: https://flick-foundry.pages.dev/?seconds=20 runs a 20-second drill.
6. Booth reset check: leave the score screen untouched for 45 seconds and it returns to the start screen.
7. Offline check: clone the repo and double-click `index.html`. There is no build step.
8. Automated tests: `node --test tests/logic.test.mjs` runs 15 logic tests. `node tools/smoke.mjs` runs a headless Chrome playthrough of 13 checks and needs a local Chrome or Chromium.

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
