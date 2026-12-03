// Headless tests for SUNSET GRAND PRIX's rules (node:test, no browser): countdown lock,
// lap counting, the checkpoint anti-cheat, off-track slowdown, race positions, drifting,
// collisions and finishing a 3-lap race. The world is pure logic — no canvas, no audio,
// no window — so it runs in plain Node.
//   node --test tests/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR, COUNTDOWN_TIME, STEP, TOTAL_LAPS } from '../game/src/config.js';
import { createRandom } from '../game/src/random.js';
import { EVENT_FINISH, EVENT_GO, EVENT_LAP, PHASE_FINISHED, PHASE_RACING, createWorld } from '../game/src/world.js';

const IDLE = { up: false, down: false, steer: 0, drift: false };
const FULL = { up: true, down: false, steer: 0, drift: false };

function freshWorld(seed = 1) {
  return createWorld(createRandom(seed));
}

/** Drive the player with the same autopilot the AI cars use, for up to `seconds`. */
function autopilot(world, seconds, until) {
  const player = world.state.player;
  const steps = Math.floor(seconds / STEP);
  let events = 0;
  for (let i = 0; i < steps; i += 1) {
    events |= world.step(STEP, world.driveInput(player));
    if (until && until(world.state, events)) break;
  }
  return events;
}

test('reset starts a fresh race: 4 cars on the grid, lap 1, countdown running', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  assert.equal(s.cars.length, 4);
  assert.equal(s.player.lap, 1);
  assert.equal(s.player.lapsDone, 0);
  assert.equal(s.phase, 'countdown');
  assert.equal(s.raceTime, 0);
  assert.equal(s.positions.length, 4);
  // The grid is staggered behind the line, all four cars on the asphalt.
  for (const car of s.cars) assert.ok(car.s > s.track.length - 200, `car ${car.name} is on the grid`);
  assert.ok(s.cars.every((c) => !c.offTrack));
});

test('the countdown locks the cars: no movement until the lights go out', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  const before = s.cars.map((c) => [c.x, c.y]);
  let events = 0;
  for (let i = 0; i < 60; i += 1) events |= world.step(STEP, FULL);
  assert.equal(s.phase, 'countdown');
  for (let i = 0; i < 4; i += 1) assert.deepEqual([s.cars[i].x, s.cars[i].y], before[i]);
  for (let i = 0; i < Math.ceil(COUNTDOWN_TIME / STEP) + 5; i += 1) events |= world.step(STEP, FULL);
  assert.equal(s.phase, PHASE_RACING);
  assert.ok(events & EVENT_GO, 'the GO event fires when the lights go out');
});

test('the autopilot drives a full lap and the lap counter advances', () => {
  const world = freshWorld();
  world.reset();
  let lapEvent = false;
  const events = autopilot(world, 60, (state, e) => {
    if (e & EVENT_LAP) lapEvent = true;
    return state.player.lap >= 2;
  });
  assert.ok(lapEvent, 'crossing the line after a full lap fires EVENT_LAP');
  assert.equal(world.state.player.lap, 2);
  assert.equal(world.state.player.lapsDone, 1);
  assert.equal(world.state.player.lapTimes.length, 1);
  assert.ok(world.state.player.lapTimes[0] > 5, `a lap takes real time, got ${world.state.player.lapTimes[0]}`);
  void events;
});

test('teleporting across the line without visiting the sectors banks no lap', () => {
  const world = freshWorld();
  world.reset();
  world.state.phase = PHASE_RACING;
  const player = world.state.player;
  const track = world.track;
  // Park the car just before the line with no sectors visited this lap.
  const p = track.pointAt(track.length - 5);
  player.x = p.x;
  player.y = p.y;
  player.angle = track.headingAt(track.length - 5);
  player.vx = 0;
  player.vy = 0;
  player.sectorMask = 0;
  // Step across the line.
  for (let i = 0; i < 30; i += 1) world.step(STEP, FULL);
  assert.equal(player.lap, 1, 'a cut lap does not count');
  assert.equal(player.lapsDone, 0);
});

test('off-track is slower than on-track at full throttle', () => {
  const world = freshWorld();
  world.reset();
  world.state.phase = PHASE_RACING;
  const player = world.state.player;
  const track = world.track;
  // Full throttle down the top straight, steering straight: measure the top speed reached
  // only while the car is in the state being tested (on the asphalt, or out on the grass).
  function run(offset) {
    const p = track.pointAt(100);
    const heading = track.headingAt(100);
    player.x = p.x - Math.sin(heading) * offset;
    player.y = p.y + Math.cos(heading) * offset;
    player.angle = heading;
    player.vx = 0;
    player.vy = 0;
    let top = 0;
    for (let i = 0; i < 180; i += 1) {
      world.step(STEP, FULL);
      const on = track.onTrack(player.x, player.y);
      if ((offset === 0) === on) top = Math.max(top, player.speed);
    }
    return top;
  }
  const topOn = run(0);
  const topOff = run(160);
  assert.ok(topOn > 300, `on-track the car should reach racing speed, got ${topOn.toFixed(0)}`);
  assert.ok(topOff < topOn * 0.6, `off-track top ${topOff.toFixed(0)} should be well under on-track top ${topOn.toFixed(0)}`);
  assert.ok(topOff <= CAR.offTrackMax * 1.1, `off-track top ${topOff.toFixed(0)} respects the off-track cap`);
});

test('positions rank the cars by progress along the race', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  // Put each car at a different point in the race and recompute.
  const place = (car, lapsDone, s) => {
    const p = world.track.pointAt(s);
    car.x = p.x;
    car.y = p.y;
    car.lapsDone = lapsDone;
    car.s = s;
  };
  place(s.cars[0], 1, 100);
  place(s.cars[1], 1, 900);
  place(s.cars[2], 0, 2000);
  place(s.cars[3], 1, 500);
  world.state.phase = PHASE_RACING;
  world.step(STEP, IDLE);
  assert.deepEqual(s.positions, [1, 3, 0, 2], 'most progress first');
  assert.equal(world.playerPosition(), 4);
});

test('a finished car ranks ahead of one still racing, by finish time', () => {
  const world = freshWorld();
  world.reset();
  const s = world.state;
  s.cars[0].finished = true;
  s.cars[0].finishTime = 95;
  s.cars[1].finished = true;
  s.cars[1].finishTime = 88;
  const place = (car, lapsDone, sAt) => {
    const p = world.track.pointAt(sAt);
    car.x = p.x;
    car.y = p.y;
    car.lapsDone = lapsDone;
    car.s = sAt;
  };
  place(s.cars[2], 2, 2000);
  place(s.cars[3], 2, 100);
  world.state.phase = PHASE_RACING;
  world.step(STEP, IDLE);
  assert.deepEqual(s.positions, [1, 0, 2, 3]);
});

test('the handbrake sharpens the turn: more heading change while drifting', () => {
  const world = freshWorld();
  world.reset();
  world.state.phase = PHASE_RACING;
  const player = world.state.player;
  const track = world.track;
  function turnWith(drift) {
    const p = track.pointAt(100);
    player.x = p.x;
    player.y = p.y;
    player.angle = track.headingAt(100);
    player.vx = Math.cos(player.angle) * 300;
    player.vy = Math.sin(player.angle) * 300;
    const start = player.angle;
    for (let i = 0; i < 30; i += 1) world.step(STEP, { up: true, down: false, steer: 1, drift });
    return Math.abs(player.angle - start);
  }
  const normal = turnWith(false);
  const drifting = turnWith(true);
  assert.ok(drifting > normal, `drift turn ${drifting.toFixed(2)} should beat normal turn ${normal.toFixed(2)}`);
});

test('drifting leaves skid marks on the asphalt', () => {
  const world = freshWorld();
  world.reset();
  world.state.phase = PHASE_RACING;
  const player = world.state.player;
  const track = world.track;
  const p = track.pointAt(100);
  player.x = p.x;
  player.y = p.y;
  player.angle = track.headingAt(100);
  player.vx = Math.cos(player.angle) * 300;
  player.vy = Math.sin(player.angle) * 300;
  for (let i = 0; i < 60; i += 1) world.step(STEP, { up: true, down: false, steer: 1, drift: true });
  const marks = world.state.skids.filter((s) => s.active).length;
  assert.ok(marks > 0, `drifting should leave skid marks, got ${marks}`);
});

test('braking lights the brake-lights flag, coasting clears it', () => {
  const world = freshWorld();
  world.reset();
  world.state.phase = PHASE_RACING;
  world.step(STEP, { up: false, down: true, steer: 0, drift: false });
  assert.equal(world.state.player.braking, true);
  world.step(STEP, FULL);
  assert.equal(world.state.player.braking, false);
});

test('two cars that overlap are pushed apart', () => {
  const world = freshWorld();
  world.reset();
  world.state.phase = PHASE_RACING;
  const a = world.state.cars[0];
  const b = world.state.cars[1];
  a.x = 640;
  a.y = 360;
  a.vx = 0;
  a.vy = 0;
  b.x = 645;
  b.y = 360;
  b.vx = 0;
  b.vy = 0;
  world.step(STEP, IDLE);
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  assert.ok(dist > 5, `overlapping cars separate, distance now ${dist.toFixed(1)}`);
});

test('the autopilot finishes a 3-lap race with a best lap recorded', () => {
  const world = freshWorld();
  world.reset();
  let finished = false;
  const events = autopilot(world, 240, (state, e) => {
    if (e & EVENT_FINISH) finished = true;
    return state.phase === PHASE_FINISHED;
  });
  assert.ok(finished, 'EVENT_FINISH fires when the player completes lap 3');
  assert.equal(world.state.phase, PHASE_FINISHED);
  assert.equal(world.state.player.lapsDone, TOTAL_LAPS);
  assert.ok(world.state.player.finishTime > 0, 'a finish time is recorded');
  assert.ok(world.state.bestLap > 0, 'a best lap is recorded');
  assert.equal(world.state.player.lapTimes.length, TOTAL_LAPS);
  assert.ok(world.playerPosition() >= 1 && world.playerPosition() <= 4, 'a final position exists');
  void events;
});
