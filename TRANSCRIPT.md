# TRANSCRIPT.md — Sunset Grand Prix build session (summary)

This is a summary of the session that built this entry, not a log exported by an
agent harness. The game, its tests and its screenshots were written by the coding
agent in this session, starting from the make.fun racing-game kit and the structure
of an earlier successful entry (the arcade game), whose game was not copied.

## What was built

SUNSET GRAND PRIX, an original top-down 2D circuit racer for the make.fun
"Make the best racing game" bounty ($100, best-racing-game-20261202-2000).
Static files only, no library, no network request, keyboard + mouse.

## Steps

1. Read the kit (`competition.yaml` Deliverables/Requirements, `starter/main.ts`,
   `starter/serve.ts`, `starter/game/src/*`, `starter/shots.json`) and the
   arcade-game entry's layout (README badges, `scripts/take-shots.mjs`,
   `tests/logic.test.mjs`, module split).
2. Copied `vendor/makefun-game.ts` from the kit unchanged and verified its sha256
   (`dc67187521b24025ff952f8c231485a6eb92d6d71d29edd2a08154ffb4376129`).
   Copied `LICENSE` (MIT) and `serve.ts` from the kit; adapted `main.ts` from the
   kit starter (header comment only).
3. Wrote the game from scratch in `game/`: `index.html` plus `src/config.js`
   (tuning, track shape, palette), `src/random.js` (seeded mulberry32),
   `src/world.js` (Catmull-Rom circuit, car physics, countdown, 8-sector
   checkpoint lap counting, live positions, collisions, dust, AI drivers),
   `src/render.js` (track, cars, HUD, minimap, countdown lights, panels),
   `src/input.js` (keyboard + mouse), `src/audio.js` (WebAudio synth engine
   and effects), `src/shots.js` (deterministic screenshot scenes),
   `src/main.js` (loop and screens).
4. Wrote `tests/logic.test.mjs` (10 headless rule tests). First run: 8 passed,
   2 failed — both were test-methodology bugs (the off-track run drove back onto
   the asphalt; the position test set `s` without moving the cars). Fixed the
   tests, not the game: final run 10/10 PASS.
5. While testing the race balance, the player autopilot finished 4th at equal
   pace (it follows the leader's line). The screenshot autopilot was given a
   1.25x corner-speed boost — a committed driver braking later, top speed still
   capped the same as every car — and then won in 29.87 s. The game itself is
   unchanged: a human who brakes later can beat the AI the same way.
6. Wrote `scripts/take-shots.mjs` (Playwright, serve.ts on port 8901,
   1280x720, fails on any console error/page error/failed or non-local request).
   First run: 4 screenshots taken but 1 console error — a favicon 404. Fixed by
   adding `<link rel="icon" href="data:,">` to `index.html`; second run clean.
7. Visually inspected all 4 screenshots and fixed what they showed: a doubled
   "LAP LAP 1/3" / "BEST BEST LAP" label prefix, countdown lights bleeding
   through the title panel, "YOU (YOU)" in the standings, and faint "or press
   Space/R" hints. Re-took the shots and re-inspected the title and race frames.
8. Ran `MAKEFUN_OUTPUT_DIR=out node main.ts`: dossier.json written (462,000
   bytes, valid). Ran it a second time into `out2` and diffed: byte-identical
   dossier, so the hand-in is deterministic. Removed both `out/` directories
   afterwards to keep the repo clean.

## Results

- `node --test tests/logic.test.mjs`: 10/10 PASS.
- `node scripts/take-shots.mjs`: SHOT RUN OK — 0 console errors, 0 page errors,
  0 failed requests, 0 external requests. 4 screenshots, all under 256 KiB.
- `MAKEFUN_OUTPUT_DIR=out node main.ts`: dossier.json valid, deterministic
  across two runs. `game/` is 52,616 bytes in 9 files (cap 48 MiB / 993 files).

## Notes

- No private key or wallet was touched; no payment was made; nothing was
  submitted and no GitHub repository was created in this session — that is for
  the owner to do.
- The screenshots are real renders of this game's own code, staged by playing
  the real rules forward from seed 1 with the autopilot described above.
