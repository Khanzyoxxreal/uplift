// Menu, category selection, settings, statistics, how-to, error and final-results screens.
import { CONFIG, CATEGORY_ORDER, MIXED } from './config.js';
import { h, clear, placeShip } from './dom.js';
import { loadManifest, getLoadedManifest, loadPool, checkForUpdates, getCacheInfo, LoaderError } from './questionLoader.js';
import { buildRound } from './questionTypes.js';
import { MAPS, getMap, isUnlocked } from './maps.js';
import { loadStats, averageScore, resetStats } from './storage.js';
import { formatAltitude, titleForAltitude, zoneForAltitude } from './altitude.js';
import { formatNumber } from './scoring.js';
import { DIFFICULTIES, getDifficulty } from './difficulty.js';
import { t } from './i18n.js';
import { sfx } from './audio.js';

const wideLayout = () => window.innerWidth / window.innerHeight > 1.05 && window.innerWidth >= 700;

function panel(title, ...kids) {
  return h('div', { class: 'panel-wrap' }, h('section', { class: 'panel', 'aria-labelledby': 'panel-title' }, h('h2', { id: 'panel-title', class: 'panel-title' }, title), ...kids));
}
function mount(ctx, node, { ship = true } = {}) {
  clear(ctx.root); ctx.root.append(node);
  if (ship) {
    const el = node.querySelector('.panel') || node;
    const lay = () => placeShip(ctx.scene, el);
    requestAnimationFrame(lay);
    window.addEventListener('resize', lay);
    return () => window.removeEventListener('resize', lay);
  }
  return () => {};
}
const backBtn = (ctx, to = 'menu') => h('button', { class: 'btn btn-ghost back', type: 'button', onclick: () => ctx.nav[to]() }, `◀ ${t('back')}`);

// ================= MAIN MENU =================
export function menuScreen(ctx) {
  const { scene } = ctx;
  scene.setMode('menu'); scene.setTheme('earth'); scene.setAltitude(0);
  const top = h('div', { class: 'menu-top' },
    h('h1', { class: 'logo', 'aria-label': 'UPLIFT' }, ...'UPLIFT'.split('').map((c, i) => h('span', { style: `--i:${i}` }, c))),
    h('p', { class: 'tagline' }, t('tagline')));
  const bottom = h('div', { class: 'menu-bottom' },
    h('button', { class: 'btn btn-play', type: 'button', onclick: () => ctx.nav.maps() }, `▶ ${t('play')}`),
    h('div', { class: 'menu-row' },
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.nav.stats() }, t('stats')),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.nav.settings() }, t('settings')),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.nav.howto() }, t('howto'))));
  const col = h('div', { class: 'menu-col' }, top, bottom);
  const node = h('div', { class: 'menu' }, col);
  clear(ctx.root); ctx.root.append(node);
  const lay = () => { if (wideLayout()) placeShip(scene, col); else placeShip(scene, bottom, top); };
  requestAnimationFrame(lay); setTimeout(lay, 80);
  window.addEventListener('resize', lay);
  return () => window.removeEventListener('resize', lay);
}

// ================= WORLD (MAP) SELECTION =================
export function mapsScreen(ctx) {
  const best = loadStats().highAltitude;
  const cards = MAPS.map((m) => {
    const open = isUnlocked(m, best);
    const pct = Math.min(100, Math.round((best / Math.max(1, m.requiredM)) * 100));
    const body = [
      h('span', { class: 'map-name' }, (open ? '' : '✖ ') + m.name),
      h('span', { class: 'map-blurb' }, m.blurb),
      open
        ? h('span', { class: 'map-status ok' }, m.requiredM === 0 ? 'ALWAYS OPEN' : '✔ UNLOCKED')
        : h('span', { class: 'map-status' }, `LOCKED — REACH ${formatAltitude(m.requiredM)}`, h('span', { class: 'map-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${pct}%` })), h('small', {}, `Your best: ${formatAltitude(best)}`)),
    ];
    const attrs = { class: `map-card map-${m.id}${open ? '' : ' locked'}`, type: 'button', 'aria-disabled': String(!open) };
    const b = h('button', attrs, body);
    if (open) b.addEventListener('click', () => { ctx.mapId = m.id; ctx.scene.setTheme(m.id); ctx.nav.categories(); });
    else b.addEventListener('click', () => ctx.toast(`Reach ${formatAltitude(m.requiredM)} in a single flight to unlock ${m.name}.`));
    return b;
  });
  const node = panel('CHOOSE YOUR WORLD', h('div', { class: 'map-grid' }, cards),
    h('p', { class: 'tiny' }, 'Fly higher to unlock new worlds. Reach the altitude shown in a single flight — it stays unlocked forever.'), backBtn(ctx));
  return mount(ctx, node);
}

// ================= CATEGORY SELECTION =================
/** Dev/testing helper: ?types=choice,hl forces the listed question types. */
function debugWeights() {
  try {
    const p = new URLSearchParams(window.location.search).get('types');
    if (!p) return undefined;
    const w = { estimate: 0, choice: 0, hl: 0, order: 0 };
    p.split(',').forEach((x) => { if (x in w) w[x] = 1; });
    return Object.values(w).some((v) => v > 0) ? w : undefined;
  } catch { return undefined; }
}

export async function launchRound(ctx, names, label) {
  const pool = await loadPool(names);
  // random mix of question types; throws NOT_ENOUGH if fewer than 7 unique valid questions
  const diff = getDifficulty(ctx.settings.difficulty);
  const questions = buildRound(pool.questions, CONFIG.QUESTIONS_PER_ROUND, { weights: debugWeights() || diff.weights });
  const mapId = ctx.mapId || 'earth';
  ctx.lastSelection = { names, label };
  if (pool.failed.length) ctx.toast(`Could not load: ${pool.failed.join(', ')}. Playing with the other categories.`);
  else if (pool.usedCache) ctx.toast('Offline — using previously downloaded questions.');
  ctx.nav.play({ questions, label, mapId, difficulty: diff.id });
}

export function categoriesScreen(ctx) {
  let alive = true;
  const body = h('div', { class: 'cat-body' });
  const node = panel('CHOOSE YOUR MISSION', body, backBtn(ctx, 'maps'));
  const cleanupShip = mount(ctx, node);
  ctx.scene.setMode('menu');

  const note = h('div', { class: 'note', role: 'status', 'aria-live': 'polite' }, '');

  async function show() {
    clear(body); body.append(h('p', { class: 'muted' }, 'Contacting the question bank…'));
    let manifest;
    try { manifest = getLoadedManifest()?.source === 'network' ? getLoadedManifest() : await loadManifest(); }
    catch (err) { if (alive) renderError(err); return; }
    if (alive) renderGrid(manifest);
  }

  function renderError(err) {
    clear(body);
    body.append(
      h('div', { class: 'error-box' },
        h('p', { class: 'err-title' }, '✖ Question data could not be loaded'),
        h('p', {}, 'UPLIFT downloads its questions from the online question bank, and no previously downloaded copy is stored on this device yet. Check your internet connection and try again.'),
        h('p', { class: 'tiny' }, `Question bank: ${CONFIG.MANIFEST_URL}`),
        h('button', { class: 'btn btn-ok', type: 'button', onclick: () => show() }, '↻ RETRY')));
  }

  function renderGrid(manifest) {
    const names = Object.keys(manifest.categories);
    names.sort((a, b) => { const ia = CATEGORY_ORDER.indexOf(a), ib = CATEGORY_ORDER.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b); });
    clear(body);
    const pick = async (selection, label, btn) => {
      note.textContent = ''; note.className = 'note';
      body.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      btn.classList.add('loading'); note.textContent = 'Loading questions…';
      try { await launchRound(ctx, selection, label); }
      catch (err) {
        if (!alive) return;
        body.querySelectorAll('button').forEach((b) => { b.disabled = false; });
        btn.classList.remove('loading');
        note.className = 'note warn';
        if (err instanceof LoaderError && err.code === 'NOT_ENOUGH') note.textContent = `${label} only has ${err.available} valid question${err.available === 1 ? '' : 's'} right now — ${err.needed} are needed. Please choose another category or Mixed Mode.`;
        else note.textContent = `Could not load questions for ${label}. ${err?.message || ''}`;
      }
    };
    const grid = h('div', { class: 'cat-grid' },
      names.map((n) => { const b = h('button', { class: 'btn cat-btn', type: 'button' }, n.toUpperCase()); b.addEventListener('click', () => pick([n], n, b)); return b; }));
    const mixed = h('button', { class: 'btn btn-play mixed', type: 'button' }, '✦ MIXED MODE');
    mixed.addEventListener('click', () => pick(names, 'Mixed', mixed));
    const info = h('p', { class: 'tiny status' }, `Question bank v${manifest.version} · ${manifest.source === 'network' ? 'online' : 'offline (cached copy)'}`);
    const upd = h('button', { class: 'btn btn-ghost small', type: 'button' }, '↻ Check for question updates');
    upd.addEventListener('click', async () => {
      upd.disabled = true; note.className = 'note'; note.textContent = 'Checking for updates…';
      const r = await checkForUpdates();
      if (!alive) return;
      upd.disabled = false;
      note.textContent = r.offline ? r.message : r.ok ? (r.changed ? `Updated to version ${r.version}.` : `Already up to date (version ${r.version}).`) : `Updated, but ${r.failures.join(', ')} could not be downloaded.`;
      if (!r.offline) { const m = getLoadedManifest(); if (m) renderGrid(m); note.textContent = r.ok ? (r.changed ? `Updated to version ${r.version}.` : `Already up to date (version ${r.version}).`) : `Some categories failed: ${r.failures.join(', ')}.`; }
    });
    const diffInfo = h('p', { class: 'tiny diff-info' }, getDifficulty(ctx.settings.difficulty).blurb);
    const diffBtns = DIFFICULTIES.map((d) => {
      const b = h('button', { class: 'btn diff-btn' + (ctx.settings.difficulty === d.id ? ' on' : ''), type: 'button', 'aria-pressed': String(ctx.settings.difficulty === d.id) }, h('b', {}, d.name), h('small', {}, `×${d.mult}`));
      b.addEventListener('click', () => {
        ctx.saveSettings({ difficulty: d.id }); sfx.click();
        diffBtns.forEach((x, i) => { const on = DIFFICULTIES[i].id === d.id; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
        diffInfo.textContent = d.blurb;
      });
      return b;
    });
    const diffBox = h('div', { class: 'diff-box' }, h('span', { class: 'lbl' }, 'DIFFICULTY'), h('div', { class: 'diff-row' }, diffBtns), diffInfo);
    body.append(diffBox, grid, mixed, h('div', { class: 'cat-foot' }, info, upd), note);
  }
  show();
  return () => { alive = false; cleanupShip(); };
}

// ================= SETTINGS =================
export function settingsScreen(ctx) {
  const s = ctx.settings;
  const toggle = (label, key, hint) => {
    const input = h('input', { type: 'checkbox', role: 'switch', id: `set-${key}` });
    input.checked = !!s[key];
    input.addEventListener('change', () => { ctx.saveSettings({ [key]: input.checked }); sfx.click(); });
    return h('label', { class: 'set-row', for: `set-${key}` }, h('span', { class: 'set-label' }, label, hint ? h('small', {}, hint) : null), h('span', { class: 'switch' }, input, h('i', {})));
  };
  const vol = h('input', { type: 'range', min: '0', max: '100', step: '1', id: 'set-volume', 'aria-label': 'Master volume' });
  vol.value = String(Math.round(s.volume * 100));
  const volOut = h('output', { for: 'set-volume' }, `${vol.value}%`);
  vol.addEventListener('input', () => { volOut.textContent = `${vol.value}%`; ctx.saveSettings({ volume: Number(vol.value) / 100 }); });
  vol.addEventListener('change', () => sfx.click());
  const quality = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Animation quality' },
    ['low', 'medium', 'high'].map((q) => {
      const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(s.quality === q), class: s.quality === q ? 'on' : '' }, q.toUpperCase());
      b.addEventListener('click', () => { ctx.saveSettings({ quality: q }); quality.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); });
      return b;
    }));
  const status = h('p', { class: 'tiny', role: 'status', 'aria-live': 'polite' }, 'Questions are downloaded from the online question bank and cached on this device.');
  const upd = h('button', { class: 'btn btn-ghost small', type: 'button' }, '↻ Check for question updates');
  upd.addEventListener('click', async () => {
    upd.disabled = true; status.textContent = 'Checking for updates…';
    const r = await checkForUpdates(); upd.disabled = false;
    status.textContent = r.offline ? r.message : r.ok ? (r.changed ? `Updated to version ${r.version}.` : `Already up to date (version ${r.version}).`) : `Some categories failed: ${r.failures.join(', ')}.`;
  });
  getCacheInfo().then((i) => { if (i && status.isConnected) status.textContent = `Cached question bank: version ${i.version}, downloaded ${new Date(i.downloadedAt).toLocaleString()}.`; });
  let armed = null;
  const reset = h('button', { class: 'btn btn-ghost small danger', type: 'button' }, 'Reset statistics');
  reset.addEventListener('click', () => {
    if (armed) { clearTimeout(armed); armed = null; resetStats(); reset.textContent = 'Statistics reset'; return; }
    reset.textContent = 'Click again to confirm'; armed = setTimeout(() => { armed = null; reset.textContent = 'Reset statistics'; }, 3000);
  });
  const node = panel(t('settings'),
    h('div', { class: 'set-list' },
      toggle('Sound effects', 'sfx'), toggle('Music', 'music'),
      h('div', { class: 'set-row' }, h('span', { class: 'set-label' }, 'Master volume'), h('div', { class: 'slider-box' }, vol, volOut)),
      h('div', { class: 'set-row' }, h('span', { class: 'set-label' }, 'Animation quality', h('small', {}, 'Lower = fewer particles, stars and clouds')), quality),
      toggle('Reduced motion', 'reducedMotion', 'Shorter ascents, no shaking, flashes or star streaks'),
      h('div', { class: 'set-row stack' }, h('span', { class: 'set-label' }, 'Question bank'), upd, status, reset)),
    backBtn(ctx));
  return mount(ctx, node);
}

// ================= STATISTICS =================
export function statsScreen(ctx) {
  const s = loadStats();
  const tile = (label, value) => h('div', { class: 'tile' }, h('b', {}, value), h('span', {}, label));
  const hist = s.history.length
    ? h('table', { class: 'hist' }, h('thead', {}, h('tr', {}, ['DATE', 'WORLD', 'LEVEL', 'CATEGORY', 'SCORE', 'ALTITUDE'].map((c) => h('th', {}, c)))),
      h('tbody', {}, s.history.map((g) => h('tr', {}, h('td', {}, new Date(g.date).toLocaleDateString()), h('td', {}, g.map ? getMap(g.map).name : 'EARTH'), h('td', {}, getDifficulty(g.difficulty).name), h('td', {}, g.category || '—'), h('td', {}, formatNumber(g.score, 0)), h('td', {}, formatAltitude(g.altitude))))))
    : h('p', { class: 'muted' }, 'No games yet — play a round to start your flight log!');
  const node = panel(t('stats'),
    h('div', { class: 'tiles' },
      tile('GAMES PLAYED', formatNumber(s.gamesPlayed, 0)), tile('HIGHEST SCORE', formatNumber(s.highScore, 0)),
      tile('HIGHEST ALTITUDE', formatAltitude(s.highAltitude)), tile('AVERAGE SCORE', formatNumber(averageScore(s), 1)),
      tile('BEST AVG ACCURACY', `${s.bestAverageAccuracy.toFixed(1)}%`), tile('QUESTIONS ANSWERED', formatNumber(s.totalQuestionsAnswered, 0)),
      tile('PERFECT (100-PT) GUESSES', formatNumber(s.perfectPredictions, 0))),
    h('h3', { class: 'sub' }, 'RECENT GAMES'), h('div', { class: 'hist-wrap' }, hist), backBtn(ctx));
  return mount(ctx, node);
}

// ================= HOW TO PLAY =================
export function howtoScreen(ctx) {
  const node = panel(t('howto'),
    h('ol', { class: 'howto' },
      h('li', {}, h('b', {}, 'Read the question. '), 'Questions come in four random types: estimate, multiple choice, higher/lower and sort. The time limit depends on difficulty (Normal: 25 seconds).'),
      h('li', {}, h('b', {}, 'Type your best estimate '), 'and press OK or Enter. Use a dot (.) for decimals — thousands commas are added for you. Once locked, it cannot be changed.'),
      h('li', {}, h('b', {}, 'Accuracy decides your points. '), 'Accuracy = 1 − |guess − answer| ÷ answer. 90% accuracy or better earns the full 100 points; below that, points scale down proportionally.'),
      h('li', {}, h('b', {}, 'Points power your spacecraft. '), '1 point = 200 m of altitude. Better guesses light more boosters and fly higher — automatically.'),
      h('li', {}, h('b', {}, 'Watch your ship energy. '), 'An answer below the accuracy limit (Normal: 70%) drains energy — the worse the answer, the bigger the loss. At 0% the engines shut down and the flight ends early.'),
      h('li', {}, h('b', {}, 'Pick a difficulty. '), 'Easy ×0.75, Normal ×1, Hard ×1.5 on every answer\'s points.'),
      h('li', {}, h('b', {}, 'Seven questions per flight. '), 'Normal: max 700 points = 140 km. Cross 100 km to reach outer space!')),
    h('table', { class: 'hist ex' }, h('thead', {}, h('tr', {}, ['ACCURACY', 'POINTS', 'ALTITUDE'].map((c) => h('th', {}, c)))),
      h('tbody', {}, [[100, 100], [90, 100], [80, 89], [50, 56], [20, 22], [0, 0]].map(([a, p]) => h('tr', {}, h('td', {}, `${a}%`), h('td', {}, String(p)), h('td', {}, `+${formatNumber(p * CONFIG.METERS_PER_POINT, 0)} m`))))),
    backBtn(ctx));
  return mount(ctx, node);
}

// ================= FINAL RESULTS =================
export function resultsScreen(ctx, summary) {
  const { scene } = ctx;
  scene.setMode('result'); scene.setAltitude(summary.altitude);
  const zone = zoneForAltitude(summary.altitude, summary.mapId).name;
  const worldName = getMap(summary.mapId).name;
  const stat = (label, value) => h('div', { class: 'tile small' }, h('b', {}, value), h('span', {}, label));
  const short = (r) => `${r.question.length > 60 ? r.question.slice(0, 57) + '…' : r.question}`;
  const mark = (r) => `Q${r.index + 1}: ${short(r)} — ${r.score}/100`;
  const rows = summary.results.map((r, i) => h('li', { class: 'br-row' },
    h('span', { class: 'br-n' }, String(i + 1)),
    h('span', { class: 'br-q' }, short(r), h('small', {}, r.detail || '')),
    h('span', { class: 'br-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${r.score}%` })),
    h('span', { class: 'br-s' }, String(r.score))));
  const node = panel('FLIGHT COMPLETE',
    h('div', { class: 'achieve' }, h('span', { class: 'lbl' }, 'ACHIEVEMENT'), h('b', { class: 'title' }, summary.title || titleForAltitude(summary.altitude)), h('span', { class: 'zone' }, `${worldName} · ${zone} · ${getDifficulty(summary.difficulty).name}`)),
    ...(summary.energyOut ? [h('div', { class: 'energy-out', role: 'status' }, '⚡ ENERGY DEPLETED — ', h('b', {}, `engines shut down after question ${summary.played} of ${CONFIG.QUESTIONS_PER_ROUND}.`), h('small', {}, ' Keep accuracy up to save energy.'))] : []),
    ...(summary.unlocked?.length ? [h('div', { class: 'unlock', role: 'status' }, '★ NEW WORLD UNLOCKED: ', h('b', {}, summary.unlocked.map((m) => m.name).join(', ')), h('small', {}, ' — choose it from the PLAY screen.'))] : []),
    h('div', { class: 'big-stats' }, h('div', {}, h('span', { class: 'lbl' }, 'FINAL ALTITUDE'), h('b', {}, formatAltitude(summary.altitude))), h('div', {}, h('span', { class: 'lbl' }, 'TOTAL SCORE'), h('b', {}, `${formatNumber(summary.score, 0)} / ${summary.maxScore}`))),
    h('div', { class: 'tiles three' },
      stat('VALID ANSWERS', String(summary.answered)), stat('UNANSWERED', String(summary.unanswered)), stat('AVG ACCURACY', `${summary.averageAccuracy.toFixed(1)}%`)),
    h('p', { class: 'tiny' }, 'Average accuracy counts timed-out questions as 0%.'),
    h('p', { class: 'hl' }, h('span', { class: 'good-t' }, '▲ BEST  '), mark(summary.highest)),
    h('p', { class: 'hl' }, h('span', { class: 'low-t' }, '▽ WEAKEST  '), mark(summary.lowest)),
    h('ol', { class: 'breakdown' }, rows),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn btn-play', type: 'button', onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true;
        try { await launchRound(ctx, ctx.lastSelection.names, ctx.lastSelection.label); } catch (err) { b.disabled = false; ctx.toast(err?.message || 'Could not start a new round.'); ctx.nav.categories(); }
      } }, '▶ PLAY AGAIN'),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.nav.menu() }, 'RETURN TO MENU'),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => ctx.nav.stats() }, 'VIEW STATISTICS')));
  node.querySelector('.panel').classList.add('results');
  return mount(ctx, node);
}
