import '@fontsource/press-start-2p/400.css';
import './styles/main.css';
import './styles/menu.css';
import './styles/gameplay.css';
import './styles/results.css';
import './styles/responsive.css';

import { Scene } from './animations.js';
import { loadSettings, saveSettings } from './storage.js';
import { loadManifest } from './questionLoader.js';
import * as audio from './audio.js';
import { menuScreen, mapsScreen, categoriesScreen, settingsScreen, statsScreen, howtoScreen, resultsScreen } from './ui.js';
import { startGame } from './game.js';
import { h } from './dom.js';
import { setLanguage } from './i18n.js';

const root = document.getElementById('app');
const scene = new Scene(document.getElementById('scene'));
const settings = loadSettings();
setLanguage(settings.language);

function applySettings() {
  document.body.classList.toggle('reduced-motion', settings.reducedMotion);
  scene.setSettings({ quality: settings.quality, reducedMotion: settings.reducedMotion });
  audio.configure({ sfx: settings.sfx, music: settings.music, volume: settings.volume });
}

let cleanup = null;
let game = null;

const ctx = {
  root, scene, settings, lastSelection: null, mapId: 'earth',
  saveSettings(patch) { Object.assign(settings, patch); saveSettings(settings); applySettings(); },
  toast(text) {
    const el = h('div', { class: 'toast', role: 'status' }, text);
    document.body.append(el);
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 4800);
  },
  nav: {},
};

function show(fn, ...args) {
  if (game) { game.destroy(); game = null; }
  if (typeof cleanup === 'function') cleanup();
  cleanup = fn(ctx, ...args) || null;
  window.scrollTo(0, 0);
}
ctx.nav = {
  menu: () => show(menuScreen),
  maps: () => show(mapsScreen),
  categories: () => show(categoriesScreen),
  settings: () => show(settingsScreen),
  stats: () => show(statsScreen),
  howto: () => show(howtoScreen),
  results: (summary) => show(resultsScreen, summary),
  play: ({ questions, label, mapId, difficulty }) => {
    if (game) game.destroy();
    if (typeof cleanup === 'function') cleanup();
    cleanup = null;
    game = startGame({ root, scene, questions, label, settings, nav: ctx.nav, mapId, difficulty: difficulty || settings.difficulty });
  },
};

applySettings();
scene.start();
ctx.nav.menu();

// Browser autoplay rules: audio may only start after a user gesture.
const unlock = () => audio.unlock();
window.addEventListener('pointerdown', unlock, { passive: true });
window.addEventListener('keydown', unlock);

// Button click sound (delegated)
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button.btn, .cat-btn');
  if (b && !b.classList.contains('btn-next') && !b.classList.contains('btn-ok')) audio.sfx.click();
});

// Check the remote manifest once at startup (non-blocking). Failures are handled when the player opens the category screen.
loadManifest().catch(() => {});
