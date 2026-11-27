// Pixel-art scene: altitude-driven environment, spacecraft, boosters, particles.
// Everything is drawn procedurally on a LOW-RESOLUTION canvas that is scaled up with
// image-rendering: pixelated, so all art is original and stays crisp at any window size.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const rgbLerp = (A, B, t) => [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)];
const rgbStr = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
function keyframe(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (x <= table[i][0]) { const [x0, y0] = table[i - 1]; const [x1, y1] = table[i]; return lerp(y0, y1, (x - x0) / (x1 - x0)); }
  }
  return table[table.length - 1][1];
}

// ---------- palette & keyframes (altitude in km) ----------
const SKY = [
  { km: 0, top: hex('#2b7fd6'), bot: hex('#a9ddff') },
  { km: 10, top: hex('#1f63c4'), bot: hex('#6fb4ee') },
  { km: 50, top: hex('#0c2f78'), bot: hex('#2a63b5') },
  { km: 85, top: hex('#050f33'), bot: hex('#0c2a70') },
  { km: 100, top: hex('#02040f'), bot: hex('#050b24') },
  { km: 140, top: hex('#010207'), bot: hex('#02040c') },
];
function skyAt(table, km) {
  if (km <= table[0].km) return table[0];
  for (let i = 1; i < table.length; i++) {
    if (km <= table[i].km) {
      const a = table[i - 1], b = table[i], t = (km - a.km) / (b.km - a.km);
      return { top: rgbLerp(a.top, b.top, t), bot: rgbLerp(a.bot, b.bot, t) };
    }
  }
  return table[table.length - 1];
}
const flatSky = (top, bot) => [{ km: 0, top: hex(top), bot: hex(bot) }, { km: 140, top: hex(top), bot: hex(bot) }];

// ---------- world themes ----------
const THEMES = {
  earth: {
    sky: SKY, starFrom: 32, starSpan: 62, clouds: true, trees: true,
    ground: { base: '#3f9a4a', top: '#62c25a', band: '#2f7a3a', deep: '#6a4a2e' },
    mtn: { far: '#35589a', farTop: '#5b80c0', hill: '#2f7d4b', hillTop: '#48a35c' },
    tex: { grad: ['#2a74d0', '#123a86'], lands: ['#3f9a4a', '#2f7f3f', '#6fb35a', '#c9b56a'], cloudAlpha: 0.55, blobs: 12 },
    rim: [150, 225, 255], bottomFill: '#123a86', backdrop: null, hide: [],
  },
  moon: {
    sky: flatSky('#000000', '#04050c'), starFrom: -70, starSpan: 60, clouds: false, trees: false,
    ground: { base: '#8a8d99', top: '#b9bcc8', band: '#6f7280', deep: '#4d505e' },
    mtn: { far: '#3f4252', farTop: '#5a5d70', hill: '#5f6272', hillTop: '#7b7e90' },
    tex: { grad: ['#9a9dab', '#5b5e6e'], lands: ['#7d808f', '#b3b6c4', '#4d505e'], cloudAlpha: 0, blobs: 18 },
    rim: null, bottomFill: '#5b5e6e', backdrop: 'earthdisc', hide: ['moon'],
  },
  mars: {
    sky: [
      { km: 0, top: hex('#8e4a32'), bot: hex('#e9a46f') }, { km: 25, top: hex('#6b3426'), bot: hex('#b9684a') },
      { km: 60, top: hex('#1d1020'), bot: hex('#3c1d25') }, { km: 100, top: hex('#02030a'), bot: hex('#07050c') },
      { km: 140, top: hex('#010207'), bot: hex('#03030a') },
    ],
    starFrom: 30, starSpan: 60, clouds: false, trees: false,
    ground: { base: '#b5502e', top: '#d97a4a', band: '#8f3d22', deep: '#5e2a1a' },
    mtn: { far: '#7a3f35', farTop: '#a2584a', hill: '#9b4a2c', hillTop: '#c06a3e' },
    tex: { grad: ['#c1633a', '#7c3320'], lands: ['#9c4526', '#d9854f', '#6f2c1a'], cloudAlpha: 0, blobs: 16 },
    rim: [255, 175, 120], bottomFill: '#7c3320', backdrop: null, hide: [],
  },
  europa: {
    sky: flatSky('#01020a', '#0a1230'), starFrom: -70, starSpan: 60, clouds: false, trees: false,
    ground: { base: '#cfe3f2', top: '#ffffff', band: '#a9c8de', deep: '#7d9db8' },
    mtn: { far: '#7e9cbc', farTop: '#a9c4de', hill: '#a8c6dc', hillTop: '#d6e9f6' },
    tex: { grad: ['#d8ebf7', '#9fc0d8'], lands: ['#8a6f5e', '#b99a85', '#c9d8e6'], cloudAlpha: 0, blobs: 22 },
    rim: [170, 220, 255], bottomFill: '#9fc0d8', backdrop: 'jupiter', hide: ['gas'],
  },
};
const LIMB_H = [[0, 0.02], [6, 0.05], [14, 0.17], [50, 0.14], [85, 0.17], [100, 0.2], [140, 0.25]]; // fraction of H
const LIMB_R = [[0, 12], [14, 9], [50, 4], [85, 2], [100, 1.4], [140, 1.0]]; // multiples of W

// ---------- spacecraft sprite ----------
const C = { white: '#eef3fb', light: '#c4d0e4', mid: '#8d9cbc', dark: '#4a5878', navy: '#1a2342', blue: '#3d7be0', blueDark: '#2753a8', cyan: '#5ee7ff', red: '#e0475b' };
const SHIP_W = 33, SHIP_H = 44, PAD = 1;
const ANCHOR_LOCAL = { x: 16 + PAD, y: 22 + PAD };
// nozzle: x (left), w (width), y (exit row) in sprite-local pixels (before PAD)
const THRUSTERS = [
  { name: 'main', x: 13, w: 7, y: 43, len: 32 },
  { name: 'boosterL', x: 6, w: 3, y: 41, len: 24 },
  { name: 'boosterR', x: 24, w: 3, y: 41, len: 24 },
  { name: 'auxL', x: 2, w: 2, y: 37, len: 12 },
  { name: 'auxR', x: 29, w: 2, y: 37, len: 12 },
  { name: 'auxLi', x: 10, w: 2, y: 41, len: 14 },
  { name: 'auxRi', x: 21, w: 2, y: 41, len: 14 },
];
const ACTIVATION_ORDER = [0, 1, 2, 5, 6, 3, 4];

function buildShipSprite() {
  const c = makeCanvas(SHIP_W + PAD * 2, SHIP_H + PAD * 2);
  const g = c.getContext('2d');
  const R = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x + PAD, y + PAD, w, h); };
  const Rm = (x, y, w, h, col) => { R(x, y, w, h, col); R(33 - x - w, y, w, h, col); };
  // core fuselage
  R(11, 8, 11, 30, C.white);
  R(12, 8, 1, 30, '#ffffff');
  R(18, 8, 2, 30, C.light);
  R(20, 8, 2, 30, C.mid);
  // nose cone
  const rows = [1, 3, 3, 5, 5, 7, 7, 9];
  rows.forEach((w, i) => {
    const x = 16 - (w >> 1);
    R(x, i, w, 1, i < 4 ? C.red : C.white);
    if (i >= 4 && w > 3) { R(x + w - 2, i, 2, 1, C.light); }
    if (i < 4 && w > 1) { R(x + w - 1, i, 1, 1, '#a82a45'); }
  });
  // window
  R(14, 14, 5, 5, C.navy); R(15, 15, 3, 3, C.cyan); R(15, 15, 1, 1, '#ffffff');
  // stripes & badge
  R(11, 22, 11, 2, C.blue); R(11, 24, 11, 1, C.blueDark);
  R(14, 27, 5, 3, C.red); R(15, 28, 3, 1, '#ffd166');
  R(11, 33, 11, 1, C.mid);
  // skirt + main nozzle bell
  R(10, 36, 13, 2, C.mid); R(10, 36, 13, 1, C.light);
  R(14, 38, 5, 2, C.dark); R(13, 40, 7, 2, C.mid); R(12, 42, 9, 1, C.dark);
  // side boosters
  Rm(5, 14, 5, 23, C.white);
  R(8, 14, 2, 23, C.light); R(9, 14, 1, 23, C.mid);
  R(26, 14, 1, 23, C.light); R(27, 14, 1, 23, C.mid);
  Rm(5, 22, 5, 2, C.blue); Rm(5, 24, 5, 1, C.blueDark);
  [[7, 11, 1], [6, 12, 3], [6, 13, 3]].forEach(([x, y, w], i) => { Rm(x, y, w, 1, i < 2 ? C.red : C.white); });
  Rm(6, 37, 3, 2, C.dark); Rm(6, 39, 3, 1, C.mid); Rm(5, 40, 5, 1, C.dark);
  // struts
  Rm(10, 20, 1, 3, C.dark); Rm(10, 32, 1, 3, C.dark);
  // auxiliary thruster pods
  Rm(2, 28, 2, 8, C.mid); Rm(2, 28, 1, 8, C.light); Rm(4, 30, 1, 2, C.dark); Rm(2, 36, 2, 1, C.dark);
  Rm(10, 38, 2, 3, C.dark);
  // auto-outline
  const w = c.width, h = c.height;
  const img = g.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(img.data);
  const alpha = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : src[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (alpha(x, y) === 0 && (alpha(x - 1, y) || alpha(x + 1, y) || alpha(x, y - 1) || alpha(x, y + 1))) {
      const i = (y * w + x) * 4; img.data[i] = 22; img.data[i + 1] = 28; img.data[i + 2] = 58; img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------- space object sprites ----------
function discSprite(r, { base, shade, hi, bands, craters, ring, ringCol, seed = 1 }) {
  const extra = ring ? Math.round(r * 0.7) : 0;
  const w = (r + extra) * 2 + 1, h = r * 2 + 1 + (ring ? Math.round(extra * 0.9) : 0);
  const c = makeCanvas(w, h); const g = c.getContext('2d');
  const cx = r + extra, cy = h >> 1;
  const rand = rng(seed);
  const plotRing = (front) => {
    for (let a = 0; a < Math.PI * 2; a += 0.012) {
      const s = Math.sin(a); if ((s >= 0) !== front) continue;
      for (let k = 0; k < 3; k++) {
        const rr = (r + extra * (0.35 + k * 0.3));
        g.fillStyle = k === 1 ? ringCol[1] : ringCol[0];
        g.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + s * rr * 0.28), 1, 1);
      }
    }
  };
  if (ring) plotRing(false);
  const cr = (craters || 0) ? Array.from({ length: craters }, () => ({ x: (rand() - 0.5) * r * 1.3, y: (rand() - 0.5) * r * 1.3, s: 1 + Math.floor(rand() * 2) })) : [];
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (dx * dx + dy * dy > r * r) continue;
    const light = (-dx * 0.55 - dy * 0.65) / r;
    let col = light > 0.5 ? hi : light > -0.15 ? base : shade;
    if (bands && Math.floor((dy + r) / 3) % 2 === 0 && light > -0.55) col = light > 0.5 ? base : shade;
    g.fillStyle = col; g.fillRect(cx + dx, cy + dy, 1, 1);
  }
  g.fillStyle = shade;
  cr.forEach((k) => g.fillRect(Math.round(cx + k.x), Math.round(cy + k.y), k.s + 1, k.s));
  if (ring) plotRing(true);
  return c;
}
function asteroidSprite(r, seed) {
  const c = makeCanvas(r * 2 + 3, r * 2 + 3); const g = c.getContext('2d'); const rand = rng(seed);
  for (let i = 0; i < r * 5; i++) {
    const a = rand() * 6.28, d = rand() * r;
    g.fillStyle = rand() > 0.5 ? '#8c7f78' : '#5d5450';
    g.fillRect(Math.round(r + 1 + Math.cos(a) * d), Math.round(r + 1 + Math.sin(a) * d), 2, 2);
  }
  g.fillStyle = '#b6a89f'; g.fillRect(r, r, 1, 1);
  return c;
}
function nebulaSprite(w, h, seed) {
  const c = makeCanvas(w, h); const g = c.getContext('2d'); const rand = rng(seed);
  const cols = ['#7a3fd1', '#c04fb0', '#4a6bd8'];
  for (let i = 0; i < 420; i++) {
    const a = rand() * 6.28, d = Math.pow(rand(), 0.7);
    const x = w / 2 + Math.cos(a) * d * (w / 2 - 3), y = h / 2 + Math.sin(a) * d * (h / 2 - 3);
    g.globalAlpha = 0.05 + rand() * 0.12; g.fillStyle = cols[Math.floor(rand() * cols.length)];
    const s = 2 + Math.floor(rand() * 5);
    g.fillRect(Math.round(x), Math.round(y), s, s);
  }
  return c;
}
function galaxySprite(size, seed) {
  const c = makeCanvas(size, size); const g = c.getContext('2d'); const rand = rng(seed);
  for (let i = 0; i < 260; i++) {
    const arm = i % 2, t = rand() * 3.2, a = t * 2 + arm * Math.PI, d = t * (size / 7);
    const x = size / 2 + Math.cos(a) * d + (rand() - 0.5) * 2, y = size / 2 + Math.sin(a) * d * 0.55 + (rand() - 0.5) * 2;
    g.globalAlpha = 0.35 + rand() * 0.55; g.fillStyle = rand() > 0.6 ? '#ffe9b8' : rand() > 0.5 ? '#b9a8ff' : '#9fd0ff';
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  g.globalAlpha = 1; g.fillStyle = '#fff6d8'; g.fillRect(size / 2 - 1, size / 2 - 1, 3, 2);
  return c;
}

const SPACE_OBJECTS = [
  { km: 101, x: 0.84, t: 'sat' },
  { km: 106, x: 0.12, t: 'moon' },
  { km: 111, x: 0.9, t: 'asteroid', v: 0 },
  { km: 114, x: 0.55, t: 'nebula' },
  { km: 118, x: 0.07, t: 'sat' },
  { km: 123, x: 0.86, t: 'ringed' },
  { km: 127, x: 0.16, t: 'asteroid', v: 1 },
  { km: 131, x: 0.62, t: 'galaxy' },
  { km: 136, x: 0.1, t: 'gas' },
  { km: 141, x: 0.88, t: 'asteroid', v: 2 },
  { km: 146, x: 0.3, t: 'sat' },
];
const CONSTELLATIONS = [
  { x: 0.1, y: 0.15, pts: [[0, 0], [10, 3], [20, 1], [28, 8], [36, 20], [26, 24], [30, 34]] },
  { x: 0.7, y: 0.5, pts: [[0, 10], [8, 0], [18, 4], [24, 14], [14, 20]] },
  { x: 0.4, y: 0.8, pts: [[0, 0], [12, 6], [24, 0], [30, 12], [12, 18]] },
];

const QUALITY = {
  low: { stars: 70, particles: 0.35, clouds: 12, fps: 30 },
  medium: { stars: 120, particles: 0.7, clouds: 18, fps: 60 },
  high: { stars: 190, particles: 1, clouds: 24, fps: 60 },
};

export class Scene {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.settings = { quality: 'high', reducedMotion: false };
    this.alt = 0; this.vel = 0;
    this.mode = 'menu';
    this.anchorSpec = { fx: 0.5, fy: 0.5 };
    this.shipScale = 1;
    this.thr = THRUSTERS.map(() => ({ p: 0, target: 0 }));
    this.particles = [];
    this.flash = 0; this.shake = { x: 0, y: 0 }; this.lift = 0;
    this.asc = null;
    this.time = 0; this.running = false; this.lastTs = 0; this.acc = 0;
    this.onAltitude = null;
    this.spriteShip = buildShipSprite();
    this.objSprites = this.buildObjectSprites();
    this.px = 3; this.W = 320; this.H = 180;
    this.theme = THEMES.earth; this.themeId = 'earth';
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    document.addEventListener('visibilitychange', () => { this.lastTs = 0; });
  }

  buildObjectSprites() {
    return {
      moon: discSprite(13, { base: '#b9bcc6', shade: '#6f7384', hi: '#e4e6ee', craters: 5, seed: 4 }),
      ringed: discSprite(11, { base: '#d9a867', shade: '#8f6a3c', hi: '#f1cf99', ring: true, ringCol: ['#e8d3a4', '#b79a6a'], bands: true, seed: 9 }),
      gas: discSprite(22, { base: '#5f8fe0', shade: '#2d4f9e', hi: '#9cc3ff', bands: true, seed: 12 }),
      nebula: nebulaSprite(130, 70, 21),
      galaxy: galaxySprite(34, 5),
      asteroids: [asteroidSprite(4, 1), asteroidSprite(3, 2), asteroidSprite(5, 3)],
      earthdisc: discSprite(15, { base: '#2a74d0', shade: '#123a86', hi: '#7bb6ff', craters: 0, seed: 2 }),
      jupiter: discSprite(52, { base: '#d9a867', shade: '#8f6a3c', hi: '#f1cf99', bands: true, seed: 3 }),
    };
  }

  // ----- public API -----
  setSettings(s) { Object.assign(this.settings, s); this.buildStars(); }
  setMode(m) { this.mode = m; }
  setTheme(id) { if (!THEMES[id] || id === this.themeId) return; this.themeId = id; this.theme = THEMES[id]; this.buildEarth(); }
  setAnchorFrac(fx, fy) { this.anchorSpec = { fx, fy }; this.updateAnchor(); }
  setAnchorCss(x, y) { this.anchorSpec = { x, y }; this.updateAnchor(); }
  setShipScale(n) { this.shipScale = n; }
  setAltitude(m) { this.alt = m; this.vel = 0; }
  isAscending() { return !!this.asc; }
  start() { if (this.running) return; this.running = true; this.lastTs = 0; requestAnimationFrame((t) => this.frame(t)); }
  stop() { this.running = false; }

  /** Fly from the current altitude to `toAlt` (meters). Booster power follows `score`. Resolves when finished. */
  ascend(toAlt, score) {
    if (this.asc) this.finishAscent();
    const rm = this.settings.reducedMotion;
    const level = clamp(score / 100, 0, 1);
    const dur = rm ? 0.7 : score === 0 ? 1.1 : 2 + 1.8 * level;
    return new Promise((resolve) => {
      this.asc = { t: 0, dur, from: this.alt, to: toAlt, score, level, resolve };
      if (score > 0 && !rm) this.flash = 0.55;
      this.burst(score);
    });
  }
  finishAscent() {
    const a = this.asc; if (!a) return;
    this.alt = a.to; this.vel = 0; this.asc = null; this.lift = 0; this.shake = { x: 0, y: 0 };
    this.onAltitude?.(this.alt);
    a.resolve();
  }
  activeCount(score) { return score <= 0 ? 0 : 1 + Math.floor(clamp(score / 90, 0, 1) * 6); }

  // ----- layout -----
  resize() {
    const iw = window.innerWidth, ih = window.innerHeight;
    // Mobile on-screen keyboard: the height shrinks while typing. Keep the current canvas instead of re-laying out the whole scene.
    if (this._lastIw === iw && this._lastIh && ih < this._lastIh && document.activeElement?.tagName === 'INPUT') { this.updateAnchor(); return; }
    this._lastIw = iw; this._lastIh = ih;
    const p = Math.max(2, Math.round(Math.min(ih / 180, iw / 260)));
    this.px = p;
    this.W = Math.ceil(iw / p); this.H = Math.ceil(ih / p);
    this.canvas.width = this.W; this.canvas.height = this.H;
    this.canvas.style.width = `${this.W * p}px`; this.canvas.style.height = `${this.H * p}px`;
    this.ctx.imageSmoothingEnabled = false;
    this.buildStars(); this.buildClouds(); this.buildEarth(); this.updateAnchor();
  }
  updateAnchor() {
    const s = this.anchorSpec, p = this.px;
    const cx = s.fx !== undefined ? s.fx * window.innerWidth : s.x;
    const cy = s.fy !== undefined ? s.fy * window.innerHeight : s.y;
    this.ax = Math.round(cx / p); this.ay = Math.round(cy / p);
  }
  buildStars() {
    const q = QUALITY[this.settings.quality] || QUALITY.high, r = rng(77);
    const n = Math.round(q.stars * (this.W * this.H) / (320 * 180));
    this.stars = Array.from({ length: Math.min(n, 700) }, () => ({ x: Math.floor(r() * this.W), y: r() * this.H, l: Math.floor(r() * 3), tw: r() * 6.28, c: r() > 0.8 ? '#9fd0ff' : r() > 0.9 ? '#ffe9b8' : '#ffffff' }));
  }
  buildClouds() {
    const q = QUALITY[this.settings.quality] || QUALITY.high, r = rng(31);
    this.clouds = Array.from({ length: q.clouds }, () => ({ x: r() * this.W, km: 0.3 + 45 * Math.pow(r(), 1.6), layer: Math.floor(r() * 3), w: 22 + Math.floor(r() * 36), h: 7 + Math.floor(r() * 6) }));
  }
  buildEarth() {
    const w = this.W, h = Math.ceil(this.H * 0.6), r = rng(5);
    const c = makeCanvas(w, h), g = c.getContext('2d');
    const T = this.theme.tex;
    for (let y = 0; y < h; y += 2) { g.fillStyle = rgbStr(rgbLerp(hex(T.grad[0]), hex(T.grad[1]), y / h)); g.fillRect(0, y, w, 2); }
    const lands = T.lands;
    for (let b = 0; b < T.blobs; b++) {
      const cx = r() * w, cy = r() * h, n = 40 + r() * 90, col = lands[Math.floor(r() * Math.min(3, lands.length))];
      for (let i = 0; i < n; i++) { g.fillStyle = r() > 0.85 ? lands[lands.length - 1] : col; g.fillRect(Math.round(cx + (r() - 0.5) * 46), Math.round(cy + (r() - 0.5) * 20), 2 + Math.floor(r() * 4), 2 + Math.floor(r() * 2)); }
    }
    if (T.cloudAlpha > 0) {
      g.fillStyle = `rgba(240,247,255,${T.cloudAlpha})`;
      for (let i = 0; i < 26; i++) g.fillRect(Math.round(r() * w), Math.round(r() * h), 8 + Math.floor(r() * 18), 2);
    }
    this.earthTex = c;
  }

  // ----- effects -----
  burst(score) {
    const q = QUALITY[this.settings.quality] || QUALITY.high;
    const n = Math.round((score === 0 ? 6 : 14 + score * 0.3) * q.particles * (this.settings.reducedMotion ? 0.3 : 1));
    for (let i = 0; i < n; i++) this.spawn(0, 1.6, true);
  }
  nozzlePos(k) {
    const t = THRUSTERS[k], s = this.shipScale;
    const ox = this.ax - ANCHOR_LOCAL.x * s, oy = this.ay - ANCHOR_LOCAL.y * s + this.shake.y - this.lift;
    return { x: ox + (t.x + t.w / 2 + PAD) * s + this.shake.x, y: oy + (t.y + PAD) * s };
  }
  spawn(k, speed = 1, spark = false) {
    const q = QUALITY[this.settings.quality] || QUALITY.high;
    if (this.particles.length > 320 * q.particles) return;
    const pos = this.nozzlePos(k), t = THRUSTERS[k], s = this.shipScale;
    const white = spark || Math.random() > 0.8;
    this.particles.push({
      x: pos.x + (Math.random() - 0.5) * t.w * s, y: pos.y + Math.random() * 4 * s,
      vx: (Math.random() - 0.5) * 26 * speed, vy: (40 + Math.random() * 70) * speed,
      life: 0, max: 0.35 + Math.random() * 0.55, size: spark ? 1 : 1 + Math.floor(Math.random() * 2) * s,
      c: white ? '#ffffff' : Math.random() > 0.5 ? '#5ee7ff' : '#3d7be0',
    });
  }

  // ----- loop -----
  frame(ts) {
    if (!this.running) return;
    requestAnimationFrame((t) => this.frame(t));
    if (document.hidden) { this.lastTs = 0; return; }
    if (!this.lastTs) { this.lastTs = ts; return; }
    const q = QUALITY[this.settings.quality] || QUALITY.high;
    let dt = (ts - this.lastTs) / 1000;
    if (q.fps < 60 && dt < 1 / q.fps - 0.002) return; // cap frame rate on Low
    this.lastTs = ts;
    dt = Math.min(dt, 0.05);
    this.update(dt);
    this.render();
  }

  update(dt) {
    this.time += dt;
    const rm = this.settings.reducedMotion;
    const a = this.asc;
    const idle = this.mode === 'menu' ? 0.1 : this.alt > 0 ? 0.14 : 0.06;
    const targets = THRUSTERS.map((_, k) => (k === 0 ? idle : 0));
    let prevAlt = this.alt;
    if (a) {
      a.t += dt;
      const u = clamp(a.t / a.dur, 0, 1);
      const env = u < 0.15 ? smooth(u / 0.15) : u > 0.75 ? smooth((1 - u) / 0.25) : 1;
      const count = this.activeCount(a.score);
      const base = 0.3 + 0.7 * a.level;
      if (a.score === 0) {
        const spit = (Math.sin(a.t * 38) + Math.sin(a.t * 17)) > 0.3 && a.t < 0.8;
        targets[0] = spit ? 0.5 : idle;
      } else {
        for (let i = 0; i < count; i++) targets[ACTIVATION_ORDER[i]] = base * env * (ACTIVATION_ORDER[i] === 0 ? 1.1 : 1);
      }
      if (a.score > 0) {
        const ua = clamp((u - 0.12) / 0.88, 0, 1);
        this.alt = lerp(a.from, a.to, easeInOutCubic(ua));
      }
      this.vel = dt > 0 ? (this.alt - prevAlt) / dt : 0;
      this.lift = rm ? 0 : Math.sin(clamp(u * 1.1, 0, 1) * Math.PI) * 6 * a.level;
      this.shake = rm ? { x: 0, y: 0 } : { x: Math.round((Math.random() - 0.5) * 2 * env * a.level * 1.4), y: Math.round((Math.random() - 0.5) * 2 * env * a.level * 1.4) };
      this.onAltitude?.(this.alt);
      if (u >= 1) this.finishAscent();
    } else {
      this.vel *= 0.8; this.lift = 0; this.shake = { x: 0, y: 0 };
    }
    this.flash = Math.max(0, this.flash - dt * 2.2);

    // thruster power smoothing + particle emission
    const q = QUALITY[this.settings.quality] || QUALITY.high;
    this.thr.forEach((t, k) => {
      t.target = targets[k];
      t.p += (t.target - t.p) * Math.min(1, dt * 9);
      if (t.p > 0.04) {
        const rate = t.p * (k === 0 ? 70 : k < 3 ? 40 : 18) * q.particles * (rm ? 0.3 : 1);
        t.acc = (t.acc || 0) + rate * dt;
        while (t.acc >= 1) { t.acc -= 1; this.spawn(k, 0.6 + t.p); }
      }
    });
    const drift = clamp(this.vel / 2000, 0, 6) * 60;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += (p.vy + drift) * dt;
    }
  }

  // ----- rendering -----
  render() {
    const g = this.ctx, W = this.W, H = this.H, km = this.alt / 1000;
    this.drawSky(g, W, H, km);
    this.drawStars(g, W, H, km);
    this.drawBackdrop(g, W, H, km);
    this.drawSpaceObjects(g, W, H, km);
    this.drawEarthLimb(g, W, H, km);
    this.drawClouds(g, W, H, km);
    this.drawTerrain(g, W, H, km);
    this.drawParticles(g);
    this.drawShip(g);
    if (this.flash > 0.01) { g.fillStyle = `rgba(255,255,255,${(this.flash * 0.5).toFixed(3)})`; g.fillRect(0, 0, W, H); }
  }

  drawSky(g, W, H, km) {
    const { top, bot } = skyAt(this.theme.sky, km);
    const band = 4;
    for (let y = 0; y < H; y += band) {
      g.fillStyle = rgbStr(rgbLerp(top, bot, y / H));
      g.fillRect(0, y, W, band);
    }
  }

  drawStars(g, W, H, km) {
    const vis = smooth((km - this.theme.starFrom) / this.theme.starSpan);
    if (vis <= 0.01) return;
    const rm = this.settings.reducedMotion;
    const speed = rm ? 0 : clamp(Math.abs(this.vel) / 900, 0, 16);
    for (const s of this.stars) {
      const sy = (s.y + this.alt / (900 / (1 + s.l))) % H;
      const tw = 0.65 + 0.35 * Math.sin(this.time * 2 + s.tw);
      g.globalAlpha = vis * (s.l === 0 ? 0.55 : 0.9) * (rm ? 0.85 : tw);
      g.fillStyle = s.c;
      const len = Math.round(speed * (1 + s.l * 0.6));
      if (len > 1) g.fillRect(s.x, Math.round(sy) - len, 1, len + 1); else g.fillRect(s.x, Math.round(sy), s.l === 2 ? 2 : 1, s.l === 2 ? 2 : 1);
    }
    // constellations: bright stars joined by faint lines
    if (vis > 0.5) {
      for (const k of CONSTELLATIONS) {
        const by = (k.y * H + this.alt / 700) % (H + 40) - 20, bx = k.x * W;
        g.globalAlpha = vis * 0.2; g.fillStyle = '#9fd0ff';
        for (let i = 1; i < k.pts.length; i++) {
          const [x0, y0] = k.pts[i - 1], [x1, y1] = k.pts[i], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
          for (let j = 0; j < n; j += 2) g.fillRect(Math.round(bx + lerp(x0, x1, j / n)), Math.round(by + lerp(y0, y1, j / n)), 1, 1);
        }
        g.globalAlpha = vis; g.fillStyle = '#ffffff';
        k.pts.forEach(([x, y]) => g.fillRect(Math.round(bx + x), Math.round(by + y), 2, 2));
      }
    }
    g.globalAlpha = 1;
  }

  drawSpaceObjects(g, W, H, km) {
    if (km < 70) return;
    const sp = this.objSprites;
    for (const o of SPACE_OBJECTS) {
      const y = this.ay - ((o.km - km) * 1000) / 150;
      if (y < -60 || y > H + 60) continue;
      if (this.theme.hide.includes(o.t)) continue;
      const x = Math.round(o.x * W);
      const fade = smooth((km - 70) / 25);
      g.globalAlpha = fade;
      if (o.t === 'sat') {
        g.fillStyle = '#9db0d0'; g.fillRect(x - 1, Math.round(y) - 1, 3, 3);
        g.fillStyle = '#3d7be0'; g.fillRect(x - 6, Math.round(y), 4, 2); g.fillRect(x + 3, Math.round(y), 4, 2);
        if (Math.floor(this.time * 2) % 2) { g.fillStyle = '#ff6b81'; g.fillRect(x, Math.round(y) - 2, 1, 1); }
      } else if (o.t === 'asteroid') {
        const s = sp.asteroids[o.v]; g.drawImage(s, Math.round(x - s.width / 2), Math.round(y - s.height / 2));
      } else {
        const s = sp[o.t]; g.drawImage(s, Math.round(x - s.width / 2), Math.round(y - s.height / 2));
      }
    }
    g.globalAlpha = 1;
  }

  drawBackdrop(g, W, H, km) {
    const kind = this.theme.backdrop;
    if (!kind) return;
    const sp = this.objSprites[kind];
    const x = Math.round(kind === 'jupiter' ? W * 0.8 : W * 0.82), y = Math.round((kind === 'jupiter' ? H * 0.3 : H * 0.2) + this.alt / 5000);
    g.drawImage(sp, Math.round(x - sp.width / 2), Math.round(y - sp.height / 2));
  }

  drawEarthLimb(g, W, H, km) {
    const alpha = smooth((km - 5) / 6);
    if (alpha <= 0.01) return;
    const top = H - keyframe(LIMB_H, km) * H, R = keyframe(LIMB_R, km) * W;
    const tex = this.earthTex, rimScale = km < 85 ? lerp(0.45, 1, smooth((km - 10) / 75)) : 1;
    const thin = km >= 85 && km < 100;
    for (let x = 0; x < W; x += 2) {
      const dx = x + 1 - W / 2;
      if (Math.abs(dx) >= R) continue;
      const y = Math.round(top + R - Math.sqrt(R * R - dx * dx));
      if (y >= H) continue;
      g.globalAlpha = alpha;
      const hgt = H - y, th = Math.min(hgt, tex.height);
      g.drawImage(tex, x % tex.width, 0, 2, th, x, y, 2, th);
      if (hgt > th) { g.fillStyle = this.theme.bottomFill; g.fillRect(x, y + th, 2, hgt - th); }
      // atmosphere rim + halo (airless worlds have none)
      const rim = this.theme.rim;
      if (rim) {
        const a = alpha * rimScale, [rr, rg, rb] = rim;
        g.fillStyle = `rgba(${rr},${rg},${rb},${(0.95 * a).toFixed(2)})`; g.fillRect(x, y - 1, 2, 1);
        g.fillStyle = `rgba(${rr * 0.65 | 0},${rg * 0.84 | 0},${rb},${(0.6 * a).toFixed(2)})`; g.fillRect(x, y - 2, 2, 1);
        if (!thin) { g.fillStyle = `rgba(${rr * 0.45 | 0},${rg * 0.66 | 0},${rb},${(0.3 * a).toFixed(2)})`; g.fillRect(x, y - 4, 2, 2); }
        g.fillStyle = `rgba(${rr * 0.4 | 0},${rg * 0.53 | 0},${rb * 0.94 | 0},${(0.14 * a).toFixed(2)})`; g.fillRect(x, y - (thin ? 5 : 8), 2, thin ? 1 : 4);
      } else { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x, y - 1, 2, 1); }
    }
    g.globalAlpha = 1;
  }

  drawClouds(g, W, H, km) {
    const global = clamp(1 - (km - 12) / 38, 0, 1);
    if (global <= 0.01 || !this.theme.clouds) return;
    const speeds = [0.6, 0.85, 1.15];
    for (const c of this.clouds) {
      const y = this.ay - ((c.km - km) * 1000) / (140 / speeds[c.layer]);
      if (y < -20 || y > H + 20) continue;
      const a = global * clamp(1 - (c.km - 10) / 40, 0.2, 1) * (0.55 + 0.15 * c.layer);
      g.globalAlpha = a;
      const x = Math.round(c.x), yy = Math.round(y), w = c.w, h = c.h;
      g.fillStyle = '#f4f9ff';
      g.fillRect(x + (w * 0.12 | 0), yy + (h * 0.3 | 0), (w * 0.76) | 0, (h * 0.5) | 0);
      g.fillRect(x, yy + (h * 0.5 | 0), w, (h * 0.5) | 0);
      g.fillRect(x + (w * 0.25 | 0), yy, (w * 0.4) | 0, (h * 0.5) | 0);
      g.fillStyle = '#bcd2ec'; g.fillRect(x + 1, yy + h - 2, w - 2, 2);
    }
    g.globalAlpha = 1;
  }

  drawTerrain(g, W, H, km) {
    const s = this.shipScale;
    const padTop = this.ay - ANCHOR_LOCAL.y * s + (43 + PAD) * s;
    const off = this.alt / 140; // 1 internal px per 140 m
    const groundTop = padTop + 4 + off;
    if (groundTop > H + 2 && off * 0.7 + padTop - 60 > H) return;
    const th = this.theme, GR = th.ground, MT = th.mtn;
    const ridge = (x, seed) => 0.5 + 0.3 * Math.sin(x * 0.045 + seed) + 0.2 * Math.sin(x * 0.12 + seed * 2.3) + 0.1 * Math.sin(x * 0.31 + seed * 3.1);
    // far mountains
    const aMtn = clamp(1 - (km - 2) / 9, 0, 1);
    if (aMtn > 0.01) {
      const base = padTop + 4 + off * 0.7;
      g.globalAlpha = aMtn;
      for (let x = 0; x < W; x += 2) {
        const top = Math.round((base - 14 - 34 * ridge(x, 1.3)) / 2) * 2;
        g.fillStyle = MT.far; g.fillRect(x, top, 2, H - top);
        g.fillStyle = MT.farTop; g.fillRect(x, top, 2, 2);
      }
      // hills
      const base2 = padTop + 4 + off * 0.85, aH = clamp(1 - (km - 1.5) / 7, 0, 1);
      g.globalAlpha = aH;
      for (let x = 0; x < W; x += 2) {
        const top = Math.round((base2 - 6 - 16 * ridge(x, 4.2)) / 2) * 2;
        g.fillStyle = MT.hill; g.fillRect(x, top, 2, H - top);
        g.fillStyle = MT.hillTop; g.fillRect(x, top, 2, 2);
      }
      g.globalAlpha = 1;
    }
    if (groundTop > H) return;
    // ground
    g.fillStyle = GR.base; g.fillRect(0, groundTop, W, H - groundTop);
    g.fillStyle = GR.top; g.fillRect(0, groundTop, W, 2);
    g.fillStyle = GR.band; g.fillRect(0, groundTop + 6, W, 2);
    g.fillStyle = GR.deep; g.fillRect(0, groundTop + 14, W, H);
    // trees on Earth, rocks and craters elsewhere
    const r = rng(11);
    for (let x = 4; x < W; x += 9 + Math.floor(r() * 8)) {
      if (Math.abs(x - this.ax) < 34 * s) continue;
      const y = groundTop;
      if (th.trees) {
        g.fillStyle = '#5a3b22'; g.fillRect(x + 2, y - 3, 2, 3);
        g.fillStyle = '#1f6b3a'; g.fillRect(x, y - 6, 6, 3); g.fillRect(x + 1, y - 9, 4, 3); g.fillStyle = '#2f8f4a'; g.fillRect(x + 2, y - 11, 2, 2);
      } else {
        const big = r() > 0.6;
        g.fillStyle = GR.band; g.fillRect(x, y - (big ? 5 : 3), big ? 8 : 5, big ? 5 : 3);
        g.fillStyle = GR.top; g.fillRect(x, y - (big ? 5 : 3), big ? 5 : 3, 1);
        g.fillStyle = GR.deep; g.fillRect(x + 1, y + 4 + (x % 5), 6, 2); // crater shadow in the soil
      }
    }
    // launch pad + tower
    const px = this.ax, tw = 17 * s;
    g.fillStyle = '#6b7a99'; g.fillRect(px - tw, padTop, tw * 2, 4 + off);
    g.fillStyle = '#9db0d0'; g.fillRect(px - tw, padTop, tw * 2, 1);
    g.fillStyle = '#4a5878'; g.fillRect(px - tw - 4, padTop + 2 + off, tw * 2 + 8, 3);
    const tx = px - tw - 6 * s;
    g.fillStyle = '#c4584a'; g.fillRect(tx, padTop - 40 * s + off, 3, 40 * s + 4);
    g.fillStyle = '#8d9cbc';
    for (let i = 0; i < 5; i++) g.fillRect(tx, padTop - (8 + i * 8) * s + off, 3 + 8 * s, 2);
    g.fillStyle = '#ff6b81'; if (Math.floor(this.time * 2) % 2) g.fillRect(tx, padTop - 42 * s + off, 3, 2);
  }

  drawParticles(g) {
    for (const p of this.particles) {
      const t = p.life / p.max;
      g.globalAlpha = 1 - t * t;
      g.fillStyle = p.c;
      const sz = t > 0.6 ? 1 : p.size;
      g.fillRect(Math.round(p.x), Math.round(p.y), sz, sz);
    }
    g.globalAlpha = 1;
  }

  drawShip(g) {
    const s = this.shipScale, spr = this.spriteShip;
    const bob = this.alt > 50000 && !this.asc && this.mode !== 'menu' ? Math.round(Math.sin(this.time * 1.7)) : 0;
    const ox = this.ax - ANCHOR_LOCAL.x * s + this.shake.x;
    const oy = this.ay - ANCHOR_LOCAL.y * s + this.shake.y - Math.round(this.lift) + bob * s;
    // flames (behind the sprite so nozzles stay in front)
    const tq = Math.floor(this.time * 18);
    THRUSTERS.forEach((t, k) => {
      const p = this.thr[k].p; if (p < 0.04) return;
      const jitter = 0.88 + 0.24 * rng(tq * 13 + k * 101)();
      const L = Math.max(2, Math.round((t.len * (0.18 + 0.82 * Math.min(1.1, p)) * jitter) / 2) * 2);
      const cx = ox + (t.x + PAD + t.w / 2) * s, y0 = oy + (t.y + PAD) * s;
      for (let i = 0; i < L; i += 2) {
        const f = i / L, w = Math.max(1, Math.round(t.w * (1 - 0.7 * f)));
        g.fillStyle = 'rgba(55,130,255,0.45)';
        g.fillRect(Math.round(cx - (w + 2) * s / 2), y0 + i * s, (w + 2) * s, 2 * s);
        g.fillStyle = f < 0.25 ? '#ffffff' : f < 0.5 ? '#9ff4ff' : f < 0.8 ? '#4fb8ff' : '#2a5fd8';
        g.fillRect(Math.round(cx - w * s / 2), y0 + i * s, w * s, 2 * s);
        if (f < 0.55 && w > 2) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(cx - (w - 2) * s / 2), y0 + i * s, (w - 2) * s, 2 * s); }
      }
      if (this.flash > 0.1 && !this.settings.reducedMotion) {
        g.fillStyle = `rgba(255,255,255,${Math.min(1, this.flash * 1.4).toFixed(2)})`;
        const r = Math.round((3 + 6 * this.flash) * s * (k === 0 ? 1 : 0.6));
        g.fillRect(Math.round(cx - r), Math.round(y0 - r / 2), r * 2, r);
        g.fillRect(Math.round(cx - r / 2), Math.round(y0 - r), r, r * 2);
      }
    });
    g.drawImage(spr, Math.round(ox), Math.round(oy), spr.width * s, spr.height * s);
  }
}
