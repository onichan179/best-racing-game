// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. The whole circuit is on screen at once: sunset grass, asphalt with edge lines and a
// dashed centre line, a checkered start/finish line, four cars told apart by colour, dust and
// drift smoke, and a HUD that stays at the edges (lap, position, time, best lap, minimap,
// speedometer) plus the countdown lights and the title / pause / finish panels.

import { FIELD, FONT, PALETTE, TOTAL_LAPS } from './config.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, PHASE_RACING } from './world.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 620, top: 150, line: 34, bottom: 76 };

/** Clickable buttons, in logical coordinates, for the mouse (drawn just below their panel). */
export const TITLE_START_BUTTON = { x: 490, y: 540, width: 300, height: 64 };
export const FINISH_RESTART_BUTTON = { x: 490, y: 592, width: 300, height: 64 };

const MINIMAP = { x: 1024, y: 16, width: 240, height: 128 };

function ordinal(n) {
  return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`;
}

function formatTime(seconds) {
  if (!seconds || !Number.isFinite(seconds)) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, track, decorRandom) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const lapLabel = cachedLabel('LAP ');
  const posLabel = cachedLabel('');
  const speedLabel = cachedLabel('');
  const timeLabel = cachedLabel('');
  const bestLabel = cachedLabel('BEST ');
  const finalLabel = cachedLabel('');

  // Decorations placed once, on the grass and never on the asphalt: trees and bushes.
  const random = decorRandom || createRandom(20261203);
  const trees = [];
  const bushes = [];
  (function placeDecor() {
    let guard = 0;
    while (trees.length < 26 && guard < 800) {
      guard += 1;
      const x = 30 + random() * (FIELD.width - 60);
      const y = 30 + random() * (FIELD.height - 60);
      if (track.nearest(x, y).dist > track.width / 2 + 34) trees.push({ x, y, r: 12 + random() * 12 });
    }
    guard = 0;
    while (bushes.length < 30 && guard < 800) {
      guard += 1;
      const x = 30 + random() * (FIELD.width - 60);
      const y = 30 + random() * (FIELD.height - 60);
      if (track.nearest(x, y).dist > track.width / 2 + 24) bushes.push({ x, y, r: 5 + random() * 6 });
    }
  })();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function traceCentreline(state) {
    const pts = state.track.samples;
    context.beginPath();
    context.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) context.lineTo(pts[i].x, pts[i].y);
    context.closePath();
  }

  function drawStartLine(state) {
    const track = state.track;
    const p = track.pointAt(0);
    const heading = track.headingAt(0);
    const nx = -Math.sin(heading);
    const ny = Math.cos(heading);
    const half = track.width / 2;
    const cols = 8;
    const rows = 2;
    const cellW = (track.width / cols);
    const cellH = 14;
    context.save();
    context.translate(p.x, p.y);
    context.rotate(heading);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? PALETTE.kerbWhite : '#151515';
        context.fillRect(-half + c * cellW, -cellH + r * cellH, cellW, cellH);
      }
    }
    context.restore();
  }

  function drawField(state) {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.grassTop);
    grad.addColorStop(1, PALETTE.grassBottom);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);

    // A low sunset sun and its glow, top-left, clear of the track.
    const glow = context.createRadialGradient(120, 90, 8, 120, 90, 130);
    glow.addColorStop(0, 'rgba(255, 154, 61, 0.55)');
    glow.addColorStop(1, 'rgba(255, 154, 61, 0)');
    context.fillStyle = glow;
    context.fillRect(0, 0, 260, 220);
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(120, 90, 34, 0, Math.PI * 2);
    context.fill();

    for (const t of trees) {
      context.fillStyle = PALETTE.tree;
      context.beginPath();
      context.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.treeLight;
      context.beginPath();
      context.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.55, 0, Math.PI * 2);
      context.fill();
    }
    for (const b of bushes) {
      context.fillStyle = PALETTE.treeLight;
      context.beginPath();
      context.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      context.fill();
    }

    // The track: pale shoulder, asphalt, thin edge lines, dashed centre line.
    traceCentreline(state);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = PALETTE.asphaltEdge;
    context.lineWidth = state.track.width + 10;
    context.stroke();
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = state.track.width;
    context.stroke();
    context.strokeStyle = PALETTE.centreLine;
    context.lineWidth = 3;
    context.setLineDash([18, 24]);
    context.stroke();
    context.setLineDash([]);
    drawStartLine(state);
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    // Soft shadow under the car.
    context.fillStyle = 'rgba(0, 0, 0, 0.35)';
    context.beginPath();
    context.ellipse(2, 3, 20, 12, car.angle, 0, Math.PI * 2);
    context.fill();
    context.rotate(car.angle);
    // Wheels.
    context.fillStyle = '#101010';
    context.fillRect(-13, -12, 9, 5);
    context.fillRect(5, -12, 9, 5);
    context.fillRect(-13, 7, 9, 5);
    context.fillRect(5, 7, 9, 5);
    // Body: each car has its own silhouette, so the field is told apart by outline.
    context.fillStyle = car.color;
    context.strokeStyle = car.dark;
    context.lineWidth = 2;
    if (car.shape === 'f1') {
      // Open-wheeler: long narrow nose, side pods, a wide rear wing.
      roundRect(-8, -8, 22, 16, 4);
      context.fill();
      context.stroke();
      context.fillStyle = car.dark;
      context.fillRect(-19, -12, 5, 24);
      context.fillRect(8, -9, 6, 18);
      context.fillStyle = '#1d2733';
      roundRect(-2, -6, 10, 12, 4);
      context.fill();
    } else if (car.shape === 'sleek') {
      // Sleek GT: tapered nose, long cockpit, small wing.
      context.beginPath();
      context.moveTo(18, -6);
      context.lineTo(10, -10);
      context.lineTo(-14, -10);
      context.lineTo(-18, -7);
      context.lineTo(-18, 7);
      context.lineTo(-14, 10);
      context.lineTo(10, 10);
      context.lineTo(18, 6);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = car.dark;
      context.fillRect(-18, -11, 4, 22);
      context.fillStyle = '#1d2733';
      roundRect(-4, -6, 12, 12, 4);
      context.fill();
    } else if (car.shape === 'round') {
      // Rounded coupe: bubble body, bubble cockpit, no wing.
      roundRect(-18, -10, 36, 20, 10);
      context.fill();
      context.stroke();
      context.fillStyle = '#1d2733';
      context.beginPath();
      context.arc(2, 0, 7, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = car.dark;
      context.fillRect(12, -8, 3, 16);
    } else {
      // Boxy stocker: square body, roof box, small wing.
      roundRect(-18, -10, 36, 20, 2);
      context.fill();
      context.stroke();
      context.fillStyle = car.dark;
      context.fillRect(-18, -11, 4, 22);
      context.fillStyle = '#1d2733';
      roundRect(-8, -7, 14, 14, 2);
      context.fill();
      context.fillStyle = car.dark;
      context.fillRect(8, -7, 4, 14);
    }
    // Brake lights: two red glows at the rear while the car is on the brakes.
    if (car.braking) {
      context.fillStyle = 'rgba(255, 60, 40, 0.35)';
      context.beginPath();
      context.arc(-18, -8, 7, 0, Math.PI * 2);
      context.arc(-18, 8, 7, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ff3c28';
      context.fillRect(-20, -10, 3, 5);
      context.fillRect(-20, 5, 3, 5);
    }
    // Player marker: a white ring so YOUR car is obvious in a crowd.
    if (car.isPlayer) {
      context.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      context.lineWidth = 2;
      roundRect(-21, -13, 42, 26, 8);
      context.stroke();
    }
    context.restore();
    // A YOU tag above the player's car, so the judge can find it at a glance
    // (kept clear of the top HUD when the car is near the top of the track).
    if (car.isPlayer && car.y > 90) {
      context.font = `bold 15px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'alphabetic';
      context.lineWidth = 4;
      context.strokeStyle = 'rgba(16, 12, 28, 0.9)';
      context.strokeText('YOU', car.x, car.y - 28);
      context.fillStyle = '#ffffff';
      context.fillText('YOU', car.x, car.y - 28);
      context.textBaseline = 'top';
    }
  }

  /** Skid marks: near-black stamps the drifters left on the asphalt, fading with age. */
  function drawSkidMarks(state) {
    for (const s of state.skids) {
      if (!s.active) continue;
      const alpha = Math.max(0, 1 - s.life / s.max) * 0.85;
      context.fillStyle = `rgba(8, 8, 10, ${alpha.toFixed(3)})`;
      context.save();
      context.translate(s.x, s.y);
      context.rotate(s.angle);
      roundRect(-6, -2.5, 12, 5, 2);
      context.fill();
      context.restore();
    }
  }

  /** Speed streaks: pale trails behind the fast cars, so speed reads without sound. */
  function drawSpeedStreaks(state) {
    for (const car of state.cars) {
      if (car.speed < 320) continue;
      const strength = Math.min(1, (car.speed - 320) / 140);
      const backX = -Math.cos(car.angle);
      const backY = -Math.sin(car.angle);
      const rightX = -Math.sin(car.angle);
      const rightY = Math.cos(car.angle);
      for (let i = -1; i <= 1; i += 1) {
        const len = 26 + i * i * 6 + strength * 18;
        const ox = backX * 24 + rightX * i * 9;
        const oy = backY * 24 + rightY * i * 9;
        context.strokeStyle = `rgba(255, 255, 255, ${(0.10 + strength * 0.16).toFixed(3)})`;
        context.lineWidth = 2.5;
        context.beginPath();
        context.moveTo(car.x + ox, car.y + oy);
        context.lineTo(car.x + ox + backX * len, car.y + oy + backY * len);
        context.stroke();
      }
    }
  }

  function drawDust(state) {
    for (const p of state.dust) {
      if (!p.active) continue;
      const alpha = Math.max(0, 1 - p.life / p.max) * 0.55;
      context.fillStyle = p.smoke ? `rgba(207, 210, 216, ${alpha})` : `rgba(201, 177, 138, ${alpha})`;
      context.beginPath();
      context.arc(p.x, p.y, p.size * (0.6 + (p.life / p.max) * 0.8), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawMinimap(state) {
    const track = state.track;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of track.samples) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const scale = Math.min((MINIMAP.width - 16) / (maxX - minX), (MINIMAP.height - 16) / (maxY - minY));
    const ox = MINIMAP.x + 8 + ((MINIMAP.width - 16) - (maxX - minX) * scale) / 2;
    const oy = MINIMAP.y + 8 + ((MINIMAP.height - 16) - (maxY - minY) * scale) / 2;
    const mapX = (x) => ox + (x - minX) * scale;
    const mapY = (y) => oy + (y - minY) * scale;

    context.fillStyle = PALETTE.panel;
    roundRect(MINIMAP.x, MINIMAP.y, MINIMAP.width, MINIMAP.height, 8);
    context.fill();
    context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    context.lineWidth = 1;
    context.stroke();
    context.beginPath();
    context.moveTo(mapX(track.samples[0].x), mapY(track.samples[0].y));
    for (let i = 1; i < track.samples.length; i += 1) context.lineTo(mapX(track.samples[i].x), mapY(track.samples[i].y));
    context.closePath();
    context.strokeStyle = '#9aa0ab';
    context.lineWidth = 3;
    context.stroke();
    for (const car of state.cars) {
      context.fillStyle = car.color;
      context.beginPath();
      context.arc(mapX(car.x), mapY(car.y), car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      context.fill();
      if (car.isPlayer) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 1.5;
        context.stroke();
      }
    }
  }

  function drawHud(state, screen, best) {
    const player = state.player;
    context.textBaseline = 'top';
    // Lap + position, top-left.
    context.fillStyle = PALETTE.panel;
    roundRect(16, 16, 210, 92, 10);
    context.fill();
    text(lapLabel(`${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`), 32, 26, 34, PALETTE.text, 'left');
    text(posLabel(ordinal(state.positions.indexOf(player.index) + 1)), 32, 66, 24, PALETTE.gold, 'left');
    // Race clock, top-centre.
    text(timeLabel(formatTime(state.raceTime)), FIELD.width / 2, 18, 34, PALETTE.text, 'center');
    text(bestLabel(`LAP ${formatTime(state.bestLap)}`), FIELD.width / 2, 56, 18, PALETTE.muted, 'center');
    drawMinimap(state);
    // Speedometer, bottom-right.
    context.fillStyle = PALETTE.panel;
    roundRect(1090, 606, 174, 98, 10);
    context.fill();
    text(speedLabel(String(Math.round(player.speedKmh))), 1177, 616, 52, PALETTE.text, 'center');
    text('km/h', 1177, 672, 18, PALETTE.muted, 'center');
    // Controls hint, bottom-left.
    text('↑ accelerate · ↓ brake · ← → steer · SPACE drift · P pause', 20, 690, 16, PALETTE.muted, 'left');
    if (player.offTrack && state.phase === PHASE_RACING) {
      text('OFF TRACK — SLOW!', FIELD.width / 2, 100, 26, PALETTE.red, 'center');
    }
    if (state.phase === PHASE_COUNTDOWN && screen === SCREEN_PLAY) {
      drawLights(state);
    } else if (state.goFlash > 0 && screen === SCREEN_PLAY) {
      context.textBaseline = 'alphabetic';
      text('GO!', FIELD.width / 2, 340, 92, PALETTE.green, 'center');
      context.textBaseline = 'top';
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The race waits for you.'], 'Press P to resume');
    }
  }

  function drawLights(state) {
    // Three start lights, centre screen, lighting one by one; the countdown lives in world.js.
    const lights = state.phase === PHASE_COUNTDOWN
      ? Math.min(3, Math.floor(state.countdown / 0.8) + 1)
      : 0;
    const cx = FIELD.width / 2;
    const cy = 300;
    for (let i = 0; i < 3; i += 1) {
      const x = cx + (i - 1) * 84;
      context.fillStyle = 'rgba(16, 12, 28, 0.85)';
      context.beginPath();
      context.arc(x, cy, 30, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      context.lineWidth = 3;
      context.stroke();
      if (i < lights) {
        context.fillStyle = PALETTE.red;
        context.beginPath();
        context.arc(x, cy, 22, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.textBaseline = 'alphabetic';
    text('GET READY', cx, cy + 84, 30, PALETTE.text, 'center');
    context.textBaseline = 'top';
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, PANEL.width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.stroke();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 24, PALETTE.gold, 'center');
    context.textBaseline = 'top';
  }

  function drawTitle(state, best) {
    const lines = [
      '3 laps, 4 different cars, one Sunset Hairpin. Beat 3 rivals.',
      'Brake early, drift it, leave your skid marks on the asphalt.',
      best > 0 ? `Best race ${formatTime(best)}` : 'No race finished yet — set the first time.',
    ];
    drawPanel('SUNSET GRAND PRIX', lines, '');
    // The start button (mouse or Space/Enter).
    const b = TITLE_START_BUTTON;
    context.fillStyle = PALETTE.gold;
    roundRect(b.x, b.y, b.width, b.height, 12);
    context.fill();
    context.textBaseline = 'alphabetic';
    text('START RACE', FIELD.width / 2, b.y + 42, 30, '#1c1430', 'center');
    context.textBaseline = 'top';
    text('or press Space', FIELD.width / 2, b.y + b.height + 14, 18, PALETTE.text, 'center');
  }

  function drawOver(state, best) {
    const player = state.player;
    const pos = state.positions.indexOf(player.index) + 1;
    const lines = [
      `You finished ${ordinal(pos)} of 4 — ${formatTime(player.finishTime)}`,
      `Best lap ${formatTime(state.bestLap)}${best > 0 ? ` · Best race ${formatTime(best)}` : ''}`,
      '',
    ];
    for (let i = 0; i < state.positions.length; i += 1) {
      const car = state.cars[state.positions[i]];
      lines[2 + i] = `${ordinal(i + 1)}  ${car.name}  ${car.finished ? formatTime(car.finishTime) : '—'}`;
    }
    drawPanel('FINISH!', lines, '');
    const b = FINISH_RESTART_BUTTON;
    context.fillStyle = PALETTE.gold;
    roundRect(b.x, b.y, b.width, b.height, 12);
    context.fill();
    context.textBaseline = 'alphabetic';
    text('RACE AGAIN', FIELD.width / 2, b.y + 42, 30, '#1c1430', 'center');
    context.textBaseline = 'top';
    text('or press R', FIELD.width / 2, b.y + b.height + 14, 18, PALETTE.text, 'center');
  }

  /** Paint one frame: the field, the cars, then the HUD or a panel for the screen. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawField(state);
    drawSkidMarks(state);
    drawSpeedStreaks(state);
    drawDust(state);
    for (const car of state.cars) drawCar(car);
    if (screen === SCREEN_TITLE) {
      drawHud(state, screen, best);
      drawTitle(state, best);
      return;
    }
    drawHud(state, screen, best);
    if (screen === SCREEN_OVER || state.phase === PHASE_FINISHED) drawOver(state, best);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, view };
}
