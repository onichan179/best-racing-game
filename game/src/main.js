// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between four screens: title, play, paused and race over; inside play, the world
// runs its own countdown lights before the race starts.
//
// ?seed=N fixes the race. ?shot=start|play|race|end (with &seed=N) stages that scene instead
// of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, CAR, FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { EVENT_COLLISION, EVENT_FINISH, EVENT_GO, EVENT_LAP, PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING, createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { FINISH_RESTART_BUTTON, TITLE_START_BUTTON, createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { ensureAudio, playBump, playCountBeep, playFinish, playGoBeep, playLap, setEngine, toggleMute } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, world.track, createRandom(seed ^ 0x9e3779b9));

// Debug handle for screenshot tooling: the live world, so a shot script can read the lap,
// position and speed of the frame it just took.
window.__sunsetGP = {
  get state() {
    return world.state;
  },
  get screen() {
    return currentScreen;
  },
};

let currentScreen = SCREEN_TITLE;

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  currentScreen = scene.screen;
  let painted = 0;
  function paint() {
    renderer.draw(world.state, currentScreen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastLights = 0;

  function syncScreen() {
    currentScreen = screen;
  }

  // Screen readers (and anyone watching the page's text) hear the screen changes and each lap.
  function announce(message) {
    status.textContent = message;
  }

  function startRace() {
    ensureAudio();
    world.reset();
    lastLights = 0;
    accumulator = 0;
    screen = SCREEN_PLAY;
    syncScreen();
    announce('Sunset Grand Prix. Lights out in 3, 2, 1.');
  }

  function finishRace() {
    screen = SCREEN_OVER;
    const player = world.state.player;
    if (player.finishTime > 0 && (best === 0 || player.finishTime < best)) {
      best = player.finishTime;
      saveBest(best);
    }
    syncScreen();
    announce(`Finished. Total ${player.finishTime.toFixed(2)} seconds. Best lap ${world.state.bestLap.toFixed(2)}.`);
  }

  function inButton(click, button) {
    if (!click) return false;
    const scaleX = FIELD.width / click.width;
    const scaleY = FIELD.height / click.height;
    const x = click.x * scaleX;
    const y = click.y * scaleY;
    return x >= button.x && x <= button.x + button.width && y >= button.y && y <= button.y + button.height;
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) toggleMute();
    if (screen === SCREEN_TITLE) {
      if ((actions & ACTION_CONFIRM) || inButton(click, TITLE_START_BUTTON)) startRace();
      return;
    }
    if (screen === SCREEN_OVER) {
      if ((actions & (ACTION_CONFIRM | ACTION_RESTART)) || inButton(click, FINISH_RESTART_BUTTON)) startRace();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      syncScreen();
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      syncScreen();
      announce('Racing.');
    }
  }

  function step() {
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, input.drive());
    const lights = world.countdownLights();
    if (world.state.phase === PHASE_COUNTDOWN && lights !== lastLights) {
      lastLights = lights;
      playCountBeep();
    }
    if (events & EVENT_GO) {
      lastLights = 0;
      playGoBeep();
    }
    if (events & EVENT_LAP) {
      playLap();
      announce(`Lap ${world.state.player.lap} of 3.`);
    }
    if (events & EVENT_COLLISION) playBump();
    if (events & EVENT_FINISH) {
      playFinish();
      finishRace();
    }
    const player = world.state.player;
    setEngine(player.speed / CAR.maxSpeed, player.drifting, world.state.phase === PHASE_RACING);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      syncScreen();
      announce('Paused.');
    }
  });

  announce('Sunset Grand Prix. Press Space or click Start Race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
