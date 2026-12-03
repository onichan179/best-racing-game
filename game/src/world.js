// The game's rules and state, with no drawing and no browser in it: the closed circuit, the
// four cars' physics, the countdown, lap counting with anti-cheat checkpoints, positions,
// collisions and race timing. step() advances one fixed step and returns what happened as bit
// flags, so the caller can react without the world knowing about screens or sound.

import { AI, CAR, CARS, CHECKPOINTS, COUNTDOWN_TIME, FIELD, KMH_PER_PX, PLAYER_INDEX, TOTAL_LAPS, TRACK_POINTS, TRACK_WIDTH } from './config.js';

export const EVENT_LAP = 1;
export const EVENT_FINISH = 2;
export const EVENT_GO = 4;
export const EVENT_COLLISION = 8;

export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished';

const FULL_MASK = (1 << CHECKPOINTS) - 1;
const SUBDIV = 24;

/** Wrap an angle to (-PI, PI]. */
export function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle <= -Math.PI) angle += Math.PI * 2;
  return angle;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? value : value;
}

/** A closed Catmull-Rom spline through the control points, sampled into a dense centreline. */
function buildCentreline(points) {
  const n = points.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < SUBDIV; j += 1) {
      const t = j / SUBDIV;
      const t2 = t * t;
      const t3 = t2 * t;
      samples.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  const cum = [0];
  for (let i = 1; i <= samples.length; i += 1) {
    const a = samples[i - 1];
    const b = samples[i % samples.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { samples, cum, length: cum[samples.length] };
}

/** The circuit: centreline samples, arc length, and the queries the cars and renderer need. */
export function createTrack() {
  const { samples, cum, length } = buildCentreline(TRACK_POINTS);
  const count = samples.length;

  function wrapS(s) {
    let v = s % length;
    if (v < 0) v += length;
    return v;
  }

  /** Index of the sample at arc length s (wrapped), and how far past it. */
  function locate(s) {
    const target = wrapS(s);
    let lo = 0;
    let hi = count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid + 1] < target) lo = mid + 1;
      else hi = mid;
    }
    const index = Math.min(lo, count - 1);
    const seg = Math.max(cum[index + 1] - cum[index], 0.0001);
    return { index, t: clamp((target - cum[index]) / seg, 0, 1) };
  }

  function pointAt(s) {
    const { index, t } = locate(s);
    const a = samples[index];
    const b = samples[(index + 1) % count];
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function headingAt(s) {
    const a = pointAt(s - 4);
    const b = pointAt(s + 4);
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  /** Nearest centreline sample to (x, y): its arc length and how far off the line it is. */
  function nearest(x, y) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < count; i += 1) {
      const dx = samples[i].x - x;
      const dy = samples[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return { s: cum[best], dist: Math.sqrt(bestDist), index: best };
  }

  function onTrack(x, y) {
    return nearest(x, y).dist <= TRACK_WIDTH / 2 - 4;
  }

  return { samples, cum, length, count, wrapS, pointAt, headingAt, nearest, onTrack, width: TRACK_WIDTH };
}

export function createWorld(random) {
  const track = createTrack();
  const cars = [];
  for (let i = 0; i < CARS.length; i += 1) {
    cars.push({
      index: i,
      name: CARS[i].name,
      color: CARS[i].color,
      dark: CARS[i].dark,
      lane: CARS[i].lane,
      speedFactor: CARS[i].speedFactor,
      baseFactor: CARS[i].speedFactor,
      shape: CARS[i].shape,
      isPlayer: i === PLAYER_INDEX,
      x: 0, y: 0, angle: 0, vx: 0, vy: 0,
      speed: 0, speedKmh: 0,
      s: 0, lap: 1, lapsDone: 0, sectorMask: 0,
      lapStart: 0, lapTimes: [], finishTime: 0, finished: false,
      offTrack: false, drifting: false, braking: false, dustTimer: 0, skidTimer: 0,
    });
  }
  const dust = [];
  for (let i = 0; i < 120; i += 1) dust.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 4, smoke: false });

  // Skid marks: dark stamps a drifting car's rear wheels leave on the asphalt, fading over
  // a few seconds, so a drift reads on the track long after the smoke clears.
  const skids = [];
  for (let i = 0; i < 240; i += 1) skids.push({ active: false, x: 0, y: 0, angle: 0, life: 0, max: 3 });

  const state = {
    track,
    cars,
    player: cars[PLAYER_INDEX],
    dust,
    skids,
    phase: PHASE_COUNTDOWN,
    countdown: 0,
    goFlash: 0,
    raceTime: 0,
    bestLap: 0,
    positions: [0, 1, 2, 3],
    collisionTimer: 0,
  };

  function gridPlace(car, slot) {
    const s = track.length - 34 - slot * 38;
    const p = track.pointAt(s);
    const heading = track.headingAt(s);
    const nx = -Math.sin(heading);
    const ny = Math.cos(heading);
    car.x = p.x + nx * car.lane;
    car.y = p.y + ny * car.lane;
    car.angle = heading;
    car.vx = 0;
    car.vy = 0;
    car.speed = 0;
    car.speedKmh = 0;
    car.s = track.wrapS(s);
    car.lap = 1;
    car.lapsDone = 0;
    car.sectorMask = 1; // the start sector is visited at the grid
    car.lapStart = 0;
    car.lapTimes = [];
    car.finishTime = 0;
    car.finished = false;
    car.offTrack = false;
    car.drifting = false;
    car.braking = false;
  }

  function reset() {
    for (let i = 0; i < cars.length; i += 1) gridPlace(cars[i], i);
    for (const p of dust) p.active = false;
    for (const s of skids) s.active = false;
    state.phase = PHASE_COUNTDOWN;
    state.countdown = 0;
    state.goFlash = 0;
    state.raceTime = 0;
    state.bestLap = 0;
    state.positions = [0, 1, 2, 3];
    state.collisionTimer = 0;
  }

  /** How many of the three start lights are lit right now (0..3). */
  function countdownLights() {
    if (state.phase !== PHASE_COUNTDOWN) return 0;
    return Math.min(3, Math.floor(state.countdown / 0.8) + 1);
  }

  /** Total progress along the race: completed laps plus arc length, for ranking. */
  function progress(car) {
    return car.lapsDone * track.length + car.s;
  }

  function updatePositions() {
    const order = [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return progress(b) - progress(a);
    });
    state.positions = order.map((c) => c.index);
  }

  function playerPosition() {
    return state.positions.indexOf(PLAYER_INDEX) + 1;
  }

  /**
   * The steering/throttle a driver uses to follow the racing line: aim at a point ahead on the
   * centreline, brake for corners it can see coming, drift when the turn is sharp. The player
   * autopilot in shots.js and every AI car drive through this one function. `boost` scales the
   * target speed: 1 is the car's own pace, above 1 is a committed driver braking later.
   */
  function driveInput(car, boost) {
    const target = track.pointAt(car.s + AI.lookahead);
    const heading = track.headingAt(car.s + AI.lookahead);
    const nx = -Math.sin(heading);
    const ny = Math.cos(heading);
    const tx = target.x + nx * car.lane;
    const ty = target.y + ny * car.lane;
    const desired = Math.atan2(ty - car.y, tx - car.x);
    const diff = wrapAngle(desired - car.angle);
    const steer = clamp(diff * 2.5, -1, 1);

    const h0 = track.headingAt(car.s);
    const h1 = track.headingAt(car.s + AI.cornerLookahead);
    const turn = Math.abs(wrapAngle(h1 - h0));
    const targetSpeed = CAR.maxSpeed * car.speedFactor * (boost || 1) * (1 - Math.min(0.6, turn * 1.05));
    const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
    return {
      up: forward < targetSpeed,
      down: forward > targetSpeed + 40,
      steer,
      // Drift the sharp corners: the tail hangs out, the car rotates faster, and the
      // drift leaves smoke and skid marks. The bar is low enough that the hairpin
      // always drifts, high enough that the fast kink only drifts when committed.
      drift: Math.abs(diff) > 0.38 && forward > 250,
    };
  }

  function spawnDust(car, smoke) {
    for (let i = 0; i < dust.length; i += 1) {
      const p = dust[i];
      if (p.active) continue;
      const backX = car.x - Math.cos(car.angle) * (CAR.length / 2);
      const backY = car.y - Math.sin(car.angle) * (CAR.length / 2);
      p.active = true;
      p.x = backX + (random() - 0.5) * 10;
      p.y = backY + (random() - 0.5) * 10;
      p.vx = (random() - 0.5) * 30 - car.vx * 0.1;
      p.vy = (random() - 0.5) * 30 - car.vy * 0.1;
      p.life = 0;
      p.max = smoke ? 0.9 : 0.9;
      p.size = smoke ? 9 + random() * 7 : 5 + random() * 6;
      p.smoke = smoke;
      return;
    }
  }

  /** One skid stamp under a rear wheel: the oldest faded stamp is reused when the pool runs out. */
  function spawnSkid(x, y, angle) {
    let slot = null;
    for (let i = 0; i < skids.length; i += 1) {
      if (!skids[i].active) {
        slot = skids[i];
        break;
      }
      if (slot === null || skids[i].life > slot.life) slot = skids[i];
    }
    if (slot === null) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.angle = angle;
    slot.life = 0;
    slot.max = 4;
  }

  /** One car's physics for a step. `input` is { up, down, steer (-1..1), drift }. */
  function integrate(car, input, dt) {
    const prevAngle = car.angle;
    let fwdX = Math.cos(car.angle);
    let fwdY = Math.sin(car.angle);
    let rightX = -fwdY;
    let rightY = fwdX;
    let vF = car.vx * fwdX + car.vy * fwdY;
    let vL = car.vx * rightX + car.vy * rightY;

    const onTrack = track.onTrack(car.x, car.y);
    car.offTrack = !onTrack;
    const maxSpeed = (onTrack ? CAR.maxSpeed : CAR.offTrackMax) * car.speedFactor;

    // Steering bites harder the faster the car goes (up to a point), and sharper on the
    // handbrake; it flips when reversing so the wheel still points the way the car goes.
    const authority = clamp(Math.abs(vF) / 140, 0, 1) * (1 - Math.min(Math.abs(vF) / 1100, 0.55));
    const dir = vF >= 0 ? 1 : -1;
    car.angle += input.steer * CAR.steerRate * (input.drift ? 1.45 : 1) * authority * dir * dt;
    fwdX = Math.cos(car.angle);
    fwdY = Math.sin(car.angle);
    rightX = -fwdY;
    rightY = fwdX;
    // Re-split the (unchanged) velocity across the new heading: the car keeps its momentum.
    vF = car.vx * fwdX + car.vy * fwdY;
    vL = car.vx * rightX + car.vy * rightY;

    if (input.up) vF += CAR.accel * (onTrack ? 1 : 0.45) * dt;
    if (input.down) vF -= (vF > 0 ? CAR.brake : CAR.reverseAccel) * dt;
    vF -= vF * CAR.drag * dt;
    if (!onTrack) vF -= vF * CAR.offDrag * dt;
    if (vF > maxSpeed) vF = maxSpeed;
    if (vF < -CAR.reverseMax) vF = -CAR.reverseMax;

    // Grip kills sideways slide on asphalt; the handbrake lets the tail hang out.
    const grip = input.drift ? CAR.driftGrip : CAR.grip;
    vL *= Math.exp(-grip * dt);

    car.vx = fwdX * vF + rightX * vL;
    car.vy = fwdY * vF + rightY * vL;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    car.speed = Math.hypot(car.vx, car.vy);
    car.speedKmh = car.speed * KMH_PER_PX;
    car.drifting = input.drift && Math.abs(vL) > 40 && Math.abs(vF) > 120;
    void prevAngle;

    // Dust off the racing line, smoke from a drift.
    car.dustTimer -= dt;
    if (car.dustTimer <= 0 && ((car.offTrack && car.speed > 60) || car.drifting)) {
      spawnDust(car, car.drifting && !car.offTrack);
      car.dustTimer = 0.05;
    }

    // Skid marks: while the tail hangs out, each rear wheel stamps the asphalt.
    car.skidTimer -= dt;
    if (car.drifting && car.skidTimer <= 0) {
      const backX = car.x - fwdX * (CAR.length / 2);
      const backY = car.y - fwdY * (CAR.length / 2);
      spawnSkid(backX + rightX * 8, backY + rightY * 8, car.angle);
      spawnSkid(backX - rightX * 8, backY - rightY * 8, car.angle);
      car.skidTimer = 0.04;
    }
  }

  /** Cars bump each other: separate the circles and bleed off the closing speed. */
  function collideCars() {
    let bumped = false;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = CAR.radius * 2;
        if (dist >= min || dist === 0) continue;
        const nx = dx / dist;
        const ny = dy / dist;
        const push = (min - dist) / 2;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const impulse = -rel * 0.45;
          a.vx -= nx * impulse;
          a.vy -= ny * impulse;
          b.vx += nx * impulse;
          b.vy += ny * impulse;
        }
        bumped = true;
      }
    }
    return bumped;
  }

  /**
   * One fixed step. `playerInput` is { up, down, steer, drift }; it is ignored while the
   * lights are on. Returns EVENT_* flags for what happened this step.
   */
  function step(dt, playerInput) {
    let events = 0;
    if (state.collisionTimer > 0) state.collisionTimer -= dt;

    if (state.phase === PHASE_COUNTDOWN) {
      state.countdown += dt;
      if (state.countdown >= COUNTDOWN_TIME) {
        state.phase = PHASE_RACING;
        state.goFlash = 0.9;
        state.raceTime = 0;
        for (const car of cars) car.lapStart = 0;
        events |= EVENT_GO;
      }
      return events;
    }
    if (state.phase === PHASE_FINISHED) {
      for (const p of dust) {
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.max) p.active = false;
      }
      for (const s of skids) {
        if (!s.active) continue;
        s.life += dt;
        if (s.life >= s.max) s.active = false;
      }
      return events;
    }

    state.raceTime += dt;
    if (state.goFlash > 0) state.goFlash -= dt;

    // Light rubber-banding: a rival far behind gets a little faster, one far ahead a little slower.
    const playerProgress = progress(state.player);
    for (const car of cars) {
      if (car.isPlayer || car.finished) continue;
      const gap = playerProgress - progress(car);
      car.speedFactor = car.baseFactor * (gap > 420 ? 1.05 : gap < -420 ? 0.94 : 1);
    }

    for (const car of cars) {
      const input = car.isPlayer ? playerInput : driveInput(car);
      car.braking = input.down;
      const prevS = car.s;
      integrate(car, input, dt);
      const near = track.nearest(car.x, car.y);
      car.s = near.s;

      // The sector the car is in is visited; a lap only counts at the line with all 8.
      const sector = Math.floor((car.s / track.length) * CHECKPOINTS) % CHECKPOINTS;
      car.sectorMask |= 1 << sector;

      // Forward across the start/finish line (s wraps from near the end to near the start).
      if (prevS > track.length * 0.9 && car.s < track.length * 0.1) {
        if (car.sectorMask === FULL_MASK) {
          const lapTime = state.raceTime - car.lapStart;
          car.lapTimes.push(lapTime);
          car.lapStart = state.raceTime;
          car.lapsDone += 1;
          car.sectorMask = 1;
          if (car.lapsDone >= TOTAL_LAPS) {
            car.finished = true;
            car.finishTime = state.raceTime;
            if (car.isPlayer) {
              state.phase = PHASE_FINISHED;
              state.bestLap = Math.min(...car.lapTimes);
              events |= EVENT_FINISH;
            }
          } else {
            car.lap += 1;
            if (car.isPlayer) events |= EVENT_LAP;
          }
        }
        // Without every sector the crossing banks nothing: the missed sector is still
        // waiting on the next lap around, so cutting the infield never pays.
      }
    }

    if (collideCars() && state.collisionTimer <= 0) {
      state.collisionTimer = 0.5;
      events |= EVENT_COLLISION;
    }

    for (const p of dust) {
      if (!p.active) continue;
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life >= p.max) p.active = false;
    }
    for (const s of skids) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.max) s.active = false;
    }

    updatePositions();
    return events;
  }

  reset();
  return { state, track, reset, step, driveInput, countdownLights, playerPosition, progress };
}

// Keep FIELD imported for the dossier's outline even though the track defines the space.
void FIELD;
