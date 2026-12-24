# Flick Foundry

A 90-second, mouse-only flick/aim drill in an original sky-forge: glowing
**ember orbs** pop up over floating anvils, dark spiky **ash shards** punish
spray-clicking, and every consecutive hit builds your combo multiplier.
Built for an event booth — one click to start, no tutorial, clean reset
between players, and a local leaderboard that works with no Wi-Fi.

**Play:** https://flick-foundry.pages.dev/ · **Second-screen board:** https://flick-foundry.pages.dev/?board=1 · **Demo video:** https://youtu.be/jQy9g3RQOl0

Entry for the Cloud9 x JetBrains: Sky's The Limit Hackathon 2026,
Category 3 (Event Mini Game). How the JetBrains tooling was used is
recorded in [docs/AI-WORKFLOW.md](docs/AI-WORKFLOW.md).

![Gameplay: ember orb, ash shard, score, timer and combo](docs/screenshots/02-gameplay.png)

## Run it (offline, no build step)

Open `index.html` in any modern browser — double-clicking the file works.
There are no dependencies, no CDN links, no external fonts or assets; all
art is procedural canvas drawing and all sound is synthesized with WebAudio.

Or serve it statically, e.g.:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/
```

## How to play

- Click **START** (or press Space). The first orb is already up.
- Click ember orbs to score: 100 base points + up to 100 reaction bonus
  (faster flick = more), multiplied by your combo (x1.0, +0.1 per
  consecutive hit, capped at x3.0).
- Ash shards (dark, spiky, marked with an X — shape *and* colour) cost
  150 points and reset your combo. Clicking empty sky also resets it.
- Difficulty ramps across the run: faster spawns, shorter target lifetimes,
  up to 5 targets at once, more shards, slightly smaller orbs.
- At time-up you get your score, hits, accuracy, best combo, average
  reaction time, shards hit and orbs that escaped. If you made the local
  top 10, enter 3-letter initials on the on-screen letter pad (keyboard
  works too) and save.

Controls are mouse-only by design. Extras: Space = start / play again,
Esc = pause / back to start, corner buttons toggle sound and fullscreen.
The run pauses automatically if the window loses focus or is hidden.

## Booth setup

- **Main screen:** open `index.html`, hit the fullscreen button (bottom
  right), leave it on the attract screen. One click starts a run; after a
  run, PLAY AGAIN restarts instantly and Done returns to attract. If a
  player walks away from the score screen, it returns to attract by itself
  after 45 seconds, so the next player always gets a clean slate.
- **Second monitor leaderboard:** open `index.html?board=1` in a second
  window (same browser profile) and put it on the other display. It shows
  the top 10 in large type, highlights the newest entry, and live-updates
  as scores are saved on the main screen (storage events + polling
  fallback). No network involved — scores live in `localStorage`.
- **Run length:** `index.html?seconds=60` (or 120) tunes the drill;
  values clamp to 10–180, default 90. `?seed=N` fixes the random seed
  used for spawns, for demos/testing.
- **Resetting the board** between event days: clear the site's local
  storage, or run `localStorage.removeItem('flick-foundry.leaderboard.v1')`
  in the browser console. (If storage is unavailable, e.g. private mode,
  the game falls back to in-memory scores for the session.)

![Second-screen leaderboard at ?board=1](docs/screenshots/05-board.png)

## Project structure

```
index.html            page shell, screens, HUD
css/style.css         all styling (system fonts only)
js/logic.js           pure game logic: scoring, combo, difficulty ramp,
                      run stats, leaderboard rules (no DOM — unit tested)
js/game.js            canvas rendering, input, synthesized audio, state machine
tests/logic.test.mjs  Node built-in test runner, zero dependencies
tools/smoke.mjs       headless-Chrome end-to-end smoke test + screenshots
docs/                 workflow story, submission text, demo script, screenshots
LICENSE               MIT
```

## Tests

```sh
node --test tests/logic.test.mjs   # 15 logic tests
node tools/smoke.mjs               # headless Chrome: plays real runs,
                                   # saves scores, checks ?board=1 and
                                   # file:// loading, fails on console errors
```

The smoke test needs a Chrome/Chromium binary (`CHROME_BIN` env var, or a
standard install location). It also regenerates `docs/screenshots/`.

## Tooling & AI disclosure (summary)

Flick Foundry was built with AI assistance: the concept shortlist, code,
tests and docs were produced by Muse (an AI agent) working to Lin's
direction, with automated verification (logic tests + headless browser
playthroughs). The final submission text and the last round of doc edits
were drafted with a separate AI assistant. Final review and submission
are Lin's. The full story is in [docs/AI-WORKFLOW.md](docs/AI-WORKFLOW.md).

**JetBrains tooling: one Junie task, completed 2026-12-20.** Junie CLI
26.9.7 (`@jetbrains/junie`, Gemini 3.7 Flash, JetBrains AI) was run on
Lin's own WSL machine against a clone of this repo. Task: add an
`aria-label` to the START button for accessibility, keep the change
minimal and run the existing tests. Junie edited `index.html`
(`#btn-start` gained `aria-label="Start the 90-second flick drill"`,
+1/-1 line) and ran `node --test tests/logic.test.mjs`: all 15 tests
passed (task time 0:51, cost 0.0426 credits). The prompt, diff summary
and verification are in [docs/AI-WORKFLOW.md](docs/AI-WORKFLOW.md).

All names, art and audio are original and generated in code. No third-party
IP, logos or assets are used.

## License

MIT. See [LICENSE](LICENSE).
