// Sound only: every effect is a small WebAudio synth (oscillator sweeps and filtered
// noise), so the game ships no audio files and makes no network request. The context is
// created lazily on the first user gesture; until then every call is a silent no-op. The
// engine is one sawtooth oscillator whose pitch follows the player's speed.
let context = null;
let master = null;
let engineOsc = null;
let engineGain = null;
let engineFilter = null;
let muted = false;

export function ensureAudio() {
  if (context !== null) {
    if (context.state === 'suspended') context.resume().catch(() => {});
    return;
  }
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = 0.14;
    master.connect(context.destination);
    engineOsc = context.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;
    engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
  } catch {
    context = null;
  }
}

export function toggleMute() {
  muted = !muted;
  if (master !== null) master.gain.value = muted ? 0 : 0.14;
  return muted;
}

/** The engine hum: pitch and loudness follow speed (0..1), a little rasp while drifting. */
export function setEngine(speedNorm, drifting, racing) {
  if (context === null || engineOsc === null || engineGain === null || muted) return;
  try {
    const target = racing ? 0.05 + speedNorm * 0.11 : 0;
    engineGain.gain.setTargetAtTime(target, context.currentTime, 0.08);
    engineOsc.frequency.setTargetAtTime(55 + speedNorm * 165 + (drifting ? 18 : 0), context.currentTime, 0.08);
    engineFilter.frequency.setTargetAtTime(380 + speedNorm * 900, context.currentTime, 0.1);
  } catch {
    // Audio is decoration: a failure here must never break the game.
  }
}

function tone(freqFrom, freqTo, duration, type, volume, when) {
  if (context === null || master === null || muted) return;
  try {
    const start = context.currentTime + (when || 0);
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqFrom), start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + duration);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  } catch {
    // Audio is decoration: a failure here must never break the game.
  }
}

function noise(duration, volume, cutoff, when) {
  if (context === null || master === null || muted) return;
  try {
    const start = context.currentTime + (when || 0);
    const length = Math.max(1, Math.floor(context.sampleRate * duration));
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  } catch {
    // Audio is decoration: a failure here must never break the game.
  }
}

/** One countdown light: a short low beep; the GO beep is higher and longer. */
export function playCountBeep() {
  tone(440, 440, 0.12, 'square', 0.5);
}

export function playGoBeep() {
  tone(880, 880, 0.35, 'square', 0.55);
  tone(1320, 1320, 0.3, 'sine', 0.4, 0.02);
}

/** A lap: a rising two-note chime. */
export function playLap() {
  tone(660, 660, 0.1, 'triangle', 0.55);
  tone(990, 990, 0.18, 'triangle', 0.55, 0.1);
}

/** The finish: a short four-note fanfare. */
export function playFinish() {
  tone(523, 523, 0.14, 'triangle', 0.6);
  tone(659, 659, 0.14, 'triangle', 0.6, 0.14);
  tone(784, 784, 0.14, 'triangle', 0.6, 0.28);
  tone(1047, 1047, 0.4, 'triangle', 0.6, 0.42);
}

/** Two cars touching: a dull thud. */
export function playBump() {
  noise(0.12, 0.5, 500);
  tone(140, 70, 0.12, 'sine', 0.6);
}
