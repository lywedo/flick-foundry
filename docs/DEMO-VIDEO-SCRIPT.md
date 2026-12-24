# Demo video script — Flick Foundry (≤ 3 minutes, public YouTube)

> Status, 2026-12-22: this is the shot plan written before recording.
> The published video is https://youtu.be/jQy9g3RQOl0. The Junie task
> that this plan treats as still to come was completed on 2026-12-20,
> after the plan was written, and is recorded in
> [AI-WORKFLOW.md](AI-WORKFLOW.md).

Target length ~2:30. Record at 1920×1080, game fullscreen, sound on.
Two windows ready before recording: main game, and `?board=1` for the
leaderboard shot (second monitor or a window you can cut to). Clear the
leaderboard first so the board builds up on camera
(`localStorage.removeItem('flick-foundry.leaderboard.v1')`, then reload).
Optional: use `?seconds=60` for the recorded run to keep the video tight —
say so on camera if you do; the shipped default is 90.

| Time | Shot | Voiceover / on-screen text |
|---|---|---|
| 0:00–0:10 | Attract screen, slow push-in. Title + START visible. | "Flick Foundry — a 90-second flick drill built for an event booth. Mouse only, no tutorial." |
| 0:10–0:20 | Click START. First orbs pop; click 3–4 cleanly. Combo counter climbs. | "Click the ember orbs. Faster flicks earn a reaction bonus, and consecutive hits build your combo multiplier." |
| 0:20–0:35 | Keep playing; deliberately click an ash shard once — red flash, −150, combo reset. | "The dark spiky ash shards punish spray-clicking: minus 150 and your combo resets. Shape and colour, so there's no excuse." |
| 0:35–1:05 | Mid-run gameplay. Targets faster, more on screen. Let one orb expire to show the lifetime ring. | "Difficulty ramps the whole run — faster spawns, shorter lifetimes, up to five targets, more decoys. The ring shows how long you have left to flick each orb." |
| 1:05–1:25 | Final seconds: timer pulses, countdown ticks, time-up fanfare. Score screen with stats. | "Ninety seconds, done. Score, accuracy, best combo, average reaction time." |
| 1:25–1:45 | Enter initials on the letter pad (mouse), SAVE SCORE. Rank highlight + leaderboard in panel. | "Made the board? Arcade initials, mouse-friendly pad, saved locally — no Wi-Fi needed." |
| 1:45–2:00 | Cut to `?board=1` second-monitor view; newest entry highlighted. Ideally save another quick score on the main screen and show the board updating live. | "A second monitor becomes a live leaderboard. It updates the moment a score is saved, fully offline." |
| 2:00–2:20 | Back to main screen: PLAY AGAIN for instant restart, then Esc/Done to attract. Show the clean reset. | "Instant restart for the next player, or back to attract — and if someone walks away, it resets itself after 45 seconds." |
| 2:20–2:35 | Attract screen again; overlay text: repo/demo links. Optional quick cut: code/tests in the IDE (use the real JetBrains session once it exists). | "Zero dependencies, runs offline from a single HTML file, logic unit-tested and verified by automated playthroughs. Flick Foundry — how fast is your flick?" |

## Recording notes

- Play genuinely; a missed orb or a shard hit is good footage, not a
  retake reason. Aim for a score that makes the board.
- Keep the cursor visible (the game draws its own crosshair during play).
- If the JetBrains/Junie pass is done by recording time, add a 5-second
  IDE shot in the last segment and name the tool in the voiceover —
  only if it actually happened.
- Upload as **public** on YouTube, title e.g.
  "Flick Foundry — 90-second booth flick drill (Cloud9 x JetBrains hackathon)".
- Paste the link into `docs/SUBMISSION.md` checklist when live.
