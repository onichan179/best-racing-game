// The screenshot scenes behind ?shot=start|play|race|end. Each one plays the real rules
// forward from a fresh world, the player steered by the same driveInput the AI cars use,
// so the frame is what a real race looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { EVENT_FINISH, EVENT_LAP, PHASE_FINISHED } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const RACE_SECONDS = 8;
const LIMIT_SECONDS = 240;

/**
 * Set `world` to the named scene (start, play, race or end; any other name is start) and
 * return the screen to draw over it and the best race time to show.
 */
export function stageShot(name, world) {
  world.reset();
  const player = world.state.player;
  if (name !== 'play' && name !== 'race' && name !== 'end') {
    // Title screen: the grid, two start lights lit, the race about to begin.
    world.state.countdown = 1.7;
    return { screen: SCREEN_TITLE, best: 0 };
  }
  // Skip the lights: the race is already running.
  world.state.phase = 'racing';
  world.state.countdown = 2.4;
  world.state.goFlash = 0;
  for (const car of world.state.cars) car.lapStart = 0;

  let steps = 0;
  const maxSteps = Math.floor(LIMIT_SECONDS / STEP);
  if (name === 'play') {
    const target = Math.floor(RACE_SECONDS / STEP);
    for (let i = 0; i < target; i += 1) world.step(STEP, world.driveInput(player, 1.25));
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'race') {
    // Lap 2, a few seconds in, the field still bunched.
    while (steps < maxSteps) {
      const events = world.step(STEP, world.driveInput(player, 1.25));
      steps += 1;
      if (events & EVENT_LAP) break;
      if (world.state.phase === PHASE_FINISHED) break;
    }
    const extra = Math.floor(2 / STEP);
    for (let i = 0; i < extra; i += 1) world.step(STEP, world.driveInput(player, 1.25));
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // End: drive until the player crosses the line for the third time.
  while (steps < maxSteps) {
    const events = world.step(STEP, world.driveInput(player, 1.25));
    steps += 1;
    if (events & EVENT_FINISH) break;
  }
  const best = world.state.player.finishTime;
  return { screen: SCREEN_OVER, best: Number.isFinite(best) && best > 0 ? best : 0 };
}
