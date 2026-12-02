[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/onichan179/best-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/onichan179/best-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# SUNSET GRAND PRIX — a top-down circuit racer

Race 3 laps around the sunset circuit against 3 rivals. Brake early, drift the
hairpins, stay on the asphalt — the grass is slow and the lap only counts if you
cover every sector of the track. An original racing game built for make.fun's
[Make the best racing game](https://make.fun/bounty/best-racing-game-20261202-2000)
bounty: plain static files, no library, no network request, desktop keyboard + mouse.

## How to play

- **Accelerate / brake** — ↑ / W and ↓ / S (or arrow keys). ↓ reverses at a stop.
- **Steer** — ← → or A D. Steering bites harder with speed; it flips when reversing.
- **Drift** — hold **Space** (the handbrake) through a corner: the tail hangs out,
  you turn sharper and leave smoke, but you scrub speed.
- **Start** — 3 red lights, then GO. Jumping the lights is impossible: the cars are
  locked until green.
- **Laps** — 3 laps. A lap only counts when you have visited all 8 checkpoint sectors,
  so cutting across the infield never banks a lap.
- **Off-track** — the grass caps your speed hard and kicks up dust. Get back on the
  asphalt.
- **Positions** — live 1st–4th against AZURA, VIOLET and MOSS, with light
  rubber-banding so the field stays close. The minimap shows the whole circuit and
  every car.
- **Finish** — the race ends when you cross the line the third time: final position,
  total time, best lap and the full standings. Press **R** or click to race again.
- **Pause** — **P** or Esc. **M** mutes the synth engine and effects.

## Run it locally

```sh
node serve.ts
# open http://localhost:8080
```

## Files

- `game/` — the game: `index.html` plus `src/` modules (`config` for tuning and the
  track shape, `random` for the seeded generator, `world` for the circuit, physics,
  lap rules and AI, `render` for the drawing and HUD, `input`, `audio` for WebAudio
  synth effects, `shots` for the deterministic screenshot scenes, `main` for the loop).
- `tests/logic.test.mjs` — headless rule tests: `node --test tests/logic.test.mjs`.
- `screenshots/` — 4 real renders of the game (title, lap 1, lap 2, finish).
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` via `vendor/makefun-game.ts`.
- `shots.json` — the four screenshot scenes (`?shot=start|play|race|end&seed=1`).

## Screenshot scenes

`?shot=start` title screen with the grid and the start lights, `?shot=play` lap 1
racing, `?shot=race` lap 2 with the field still bunched, `?shot=end` the finish
screen after a 3-lap win. Each is staged by playing the real rules forward from a
seeded world with a committed autopilot, so the same seed always gives the same frame.
