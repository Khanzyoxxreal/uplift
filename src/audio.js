// All sound is synthesised with the Web Audio API - no audio files, no licensing concerns.
let ctx = null;
let master = null;
let sfxGain = null;
let musicGain = null;
let settings = { sfx: true, music: true, volume: 0.7 };
let musicTimer = null;
let musicStep = 0;
let ambience = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    master = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain = ctx.createGain();
    sfxGain.connect(master);
    musicGain.connect(master);
    master.connect(ctx.destination);
    applyVolumes();
  } catch { ctx = null; }
  return ctx;
}

function applyVolumes() {
  if (!ctx) return;
  master.gain.value = settings.volume;
  sfxGain.gain.value = settings.sfx ? 1 : 0;
  musicGain.gain.value = settings.music ? 0.35 : 0;
}

/** Call from the first user gesture (browser autoplay rules). */
export function unlock() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
  if (c) syncMusic();
}

export function configure(s) {
  settings = { ...settings, ...s };
  applyVolumes();
  syncMusic();
}

function tone({ freq = 440, end = null, dur = 0.15, type = 'square', vol = 0.15, delay = 0, bus = null }) {
  const c = ensure();
  if (!c || !settings.sfx) return;
  const t0 = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (end) osc.frequency.exponentialRampToValueAtTime(end, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(bus || sfxGain);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise({ dur = 0.5, from = 800, to = 200, vol = 0.2, delay = 0 }) {
  const c = ensure();
  if (!c || !settings.sfx) return;
  const t0 = c.currentTime + delay;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(from, t0);
  filt.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.12, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filt).connect(g).connect(sfxGain);
  src.start(t0);
}

export const sfx = {
  click() { tone({ freq: 620, end: 880, dur: 0.07, vol: 0.09 }); },
  submit() { tone({ freq: 420, dur: 0.08, vol: 0.1 }); tone({ freq: 640, dur: 0.1, vol: 0.1, delay: 0.07 }); },
  tick() { tone({ freq: 900, dur: 0.04, vol: 0.05, type: 'triangle' }); },
  error() { tone({ freq: 180, end: 120, dur: 0.18, vol: 0.12, type: 'sawtooth' }); },
  result(score) {
    if (score >= 100) { [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.16, vol: 0.11, delay: i * 0.08 })); }
    else if (score >= 50) { [440, 554, 659].forEach((f, i) => tone({ freq: f, dur: 0.14, vol: 0.1, delay: i * 0.08 })); }
    else if (score > 0) { tone({ freq: 330, dur: 0.18, vol: 0.1 }); tone({ freq: 294, dur: 0.22, vol: 0.1, delay: 0.14 }); }
    else { tone({ freq: 200, end: 110, dur: 0.35, vol: 0.12, type: 'sawtooth' }); }
  },
  ignition(level = 1) {
    noise({ dur: 0.35, from: 1800, to: 300, vol: 0.12 + 0.12 * level });
    tone({ freq: 90, end: 60, dur: 0.3, vol: 0.1, type: 'sawtooth' });
  },
  thrust(level = 1, duration = 2) {
    noise({ dur: duration, from: 500 + 900 * level, to: 140, vol: 0.08 + 0.16 * level, delay: 0.1 });
    tone({ freq: 70 + 40 * level, end: 150 + 150 * level, dur: duration * 0.8, vol: 0.05 + 0.05 * level, type: 'sawtooth', delay: 0.1 });
  },
  final() { [392, 523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, dur: 0.28, vol: 0.1, delay: i * 0.13, type: 'triangle' })); },
};

// ---------- gentle generative music ----------
const NOTES = [220, 261.63, 329.63, 392, 329.63, 261.63, 293.66, 349.23, 440, 349.23, 293.66, 261.63];

function musicTick() {
  const c = ctx;
  if (!c || !settings.music) return;
  const f = NOTES[musicStep % NOTES.length];
  const t0 = c.currentTime;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = 'triangle';
  osc.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.05);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.6);
  osc.connect(g).connect(musicGain);
  osc.start(t0);
  osc.stop(t0 + 1.7);
  if (musicStep % 4 === 0) {
    const pad = c.createOscillator();
    const pg = c.createGain();
    pad.type = 'sine';
    pad.frequency.value = f / 2;
    pg.gain.setValueAtTime(0.0001, t0);
    pg.gain.exponentialRampToValueAtTime(0.25, t0 + 0.6);
    pg.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.4);
    pad.connect(pg).connect(musicGain);
    pad.start(t0);
    pad.stop(t0 + 3.5);
  }
  musicStep++;
}

function syncMusic() {
  if (!ctx) return;
  const want = settings.music && !document.hidden;
  if (want && !musicTimer) musicTimer = setInterval(musicTick, 900);
  if (!want && musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  // quiet space ambience (low filtered noise loop) lives with the music switch
  if (want && !ambience) {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 160;
    const g = ctx.createGain(); g.gain.value = 0.06;
    src.connect(f).connect(g).connect(musicGain);
    src.start();
    ambience = src;
  }
  if (!want && ambience) { try { ambience.stop(); } catch { /* ignore */ } ambience = null; }
}

document.addEventListener('visibilitychange', syncMusic);
