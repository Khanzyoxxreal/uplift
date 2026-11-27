// Non-gameplay screens: menu, category select, settings, statistics, how-to-play, errors, final results.
import { t } from './i18n.js';
import { APP_VERSION, QUESTIONS_PER_ROUND, MANIFEST_IS_PLACEHOLDER, TIMER_SECONDS } from './config.js';
import { mount, onActions, esc, $, sig, toast } from './ui.js';
import { getSettings, updateSettings, loadStats, averageScore, resetStats } from './storage.js';
import { formatAltitude, achievementFor, MAX_ROUND_ALTITUDE } from './altitude.js';
import { formatNumber, formatAccuracy } from './scoring.js';
import { loadManifest, getManifestInfo, checkForUpdates } from './questionLoader.js';

// Shared dependencies are injected once from main.js.
let deps = null;
export const initScreens = (d) => {
  deps = d;
};
const click = () => deps.audio.click();
function panelMode() {
  deps.scene.setMode('panel');
  deps.scene.setAltitude(0);
}

// ============================================================== MENU
export function showMenu() {
  deps.scene.setMode('menu');
  deps.scene.setAltitude(0);
  mount(
    `
    <section class="menu">
      <div class="logo">
        <h1 class="logo-text pixel">UPLIFT</h1>
        <p class="tagline pixel">${t('tagline')}</p>
      </div>
      <nav class="menu-actions" aria-label="Main menu">
        <button class="btn primary huge" data-action="play" id="play" autofocus>${t('play')}</button>
        <div class="menu-row">
          <button class="btn" data-action="stats">${t('statistics')}</button>
          <button class="btn" data-action="settings">${t('settings')}</button>
          <button class="btn" data-action="howto">${t('howToPlay')}</button>
        </div>
      </nav>
      <p class="menu-foot">v${APP_VERSION}</p>
    </section>`,
    'screen-menu',
  );
  onActions({
    play: () => (click(), showCategories()),
    stats: () => (click(), showStats()),
    settings: () => (click(), showSettings()),
    howto: () => (click(), showHowTo()),
  });
}

// ============================================================== CATEGORY SELECT
export async function showCategories({ message = '' } = {}) {
  panelMode();
  mount(`<section class="panel-screen"><h2 class="pixel h2">${t('chooseCategory')}</h2><p class="muted center">${t('loadingQuestions')}</p></section>`, 'screen-categories');
  let info;
  try {
    info = await loadManifest();
  } catch (err) {
    return showError({ onRetry: () => showCategories({ message }), onBack: showMenu, placeholder: MANIFEST_IS_PLACEHOLDER });
  }
  const cats = info.categories;
  mount(
    `
    <section class="panel-screen">
      <h2 class="pixel h2">${t('chooseCategory')}</h2>
      ${message ? `<p class="notice warn" role="alert">⚠ ${esc(message)}</p>` : ''}
      ${info.source === 'cache' ? `<p class="notice" role="status">⚡ ${t('offlineNotice')}</p>` : ''}
      <div class="cat-grid">
        ${cats.map((c) => `<button class="btn cat" data-action="cat" data-name="${esc(c)}">${esc(c)}</button>`).join('')}
        <button class="btn cat mixed" data-action="mixed"><span>${t('mixedMode')}</span><small>${t('mixedHint')}</small></button>
      </div>
      <div class="row-actions">
        <button class="btn ghost" data-action="update" id="update">${t('checkUpdates')}</button>
        <button class="btn ghost" data-action="back">${t('back')}</button>
      </div>
      <p class="muted center small" id="update-status" role="status">Question bank v${esc(info.version)}${info.downloadedAt ? ` · ${new Date(info.downloadedAt).toLocaleString()}` : ''}</p>
    </section>`,
    'screen-categories',
  );
  onActions({
    cat: (btn) => (click(), deps.startGame({ name: btn.dataset.name })),
    mixed: () => (click(), deps.startGame({ mixed: true })),
    back: () => (click(), showMenu()),
    update: () => runUpdateCheck($('#update'), $('#update-status')),
  });
}

async function runUpdateCheck(btn, statusEl) {
  click();
  btn.disabled = true;
  statusEl.textContent = t('checking');
  const r = await checkForUpdates();
  btn.disabled = false;
  const msgs = {
    updated: r.changed ? `Updated to question bank v${r.version}.` : `Up to date (v${r.version}).`,
    offline: `${t('offlineNotice')} (v${r.version})`,
    busy: 'Updates are paused while a round is in progress.',
    error: t('errorBody'),
  };
  statusEl.textContent = msgs[r.status] || '';
  if (r.status === 'updated' && r.failed) statusEl.textContent += ` (${r.failed} categor${r.failed > 1 ? 'ies' : 'y'} could not be refreshed.)`;
}

// ============================================================== LOADING + ERROR
export function showLoading() {
  panelMode();
  mount(`<section class="panel-screen"><p class="loading pixel">${t('loadingQuestions')}</p></section>`, 'screen-loading');
}

export function showError({ title = t('errorTitle'), body = t('errorBody'), onRetry, onBack, placeholder = false }) {
  panelMode();
  mount(
    `
    <section class="panel-screen">
      <h2 class="pixel h2 bad-text">${esc(title)}</h2>
      <p class="center">${esc(body)}</p>
      ${placeholder ? `<p class="notice warn">⚠ ${t('placeholderWarning')}</p>` : ''}
      <div class="row-actions">
        ${onRetry ? `<button class="btn primary" data-action="retry">${t('retry')}</button>` : ''}
        <button class="btn ghost" data-action="back">${t('back')}</button>
      </div>
    </section>`,
    'screen-error',
  );
  onActions({ retry: () => (click(), onRetry?.()), back: () => (click(), onBack?.()) });
}

// ============================================================== HOW TO PLAY
export function showHowTo() {
  panelMode();
  mount(
    `
    <section class="panel-screen">
      <h2 class="pixel h2">${t('howToPlay')}</h2>
      <ol class="howto">
        <li>Each round has <b>${QUESTIONS_PER_ROUND} questions</b> whose answers are numbers. You get <b>${TIMER_SECONDS} seconds</b> for each.</li>
        <li>Type your best estimate and press <b>OK</b> or <b>Enter</b>. Once locked, it cannot be changed.</li>
        <li>Your score (0–100) depends on how close you are: <b>90% accuracy or better earns the full 100 points</b>.</li>
        <li>Every point lifts the spacecraft <b>200 metres</b>. Seven perfect answers reach <b>140 km</b> — deep into outer space.</li>
        <li>If time runs out with no valid number, the question scores 0 and the ship doesn't climb.</li>
      </ol>
      <table class="table small">
        <thead><tr><th>Accuracy</th><th>100%</th><th>90%</th><th>80%</th><th>50%</th><th>20%</th><th>0%</th></tr></thead>
        <tbody><tr><th>Score</th><td>100</td><td>100</td><td>89</td><td>56</td><td>22</td><td>0</td></tr></tbody>
      </table>
      <div class="row-actions"><button class="btn primary" data-action="back">${t('back')}</button></div>
    </section>`,
    'screen-howto',
  );
  onActions({ back: () => (click(), showMenu()) });
}

// ============================================================== SETTINGS
export function showSettings() {
  panelMode();
  const s = getSettings();
  const info = getManifestInfo();
  mount(
    `
    <section class="panel-screen">
      <h2 class="pixel h2">${t('settings')}</h2>
      <div class="settings">
        <label class="row"><span>${t('sfx')}</span><input type="checkbox" class="switch" id="s-sfx" ${s.sfx ? 'checked' : ''}></label>
        <label class="row"><span>${t('music')}</span><input type="checkbox" class="switch" id="s-music" ${s.music ? 'checked' : ''}></label>
        <label class="row"><span>${t('volume')}</span><input type="range" id="s-volume" min="0" max="100" value="${Math.round(s.volume * 100)}"></label>
        <label class="row"><span>${t('quality')}</span>
          <select id="s-quality">${['low', 'medium', 'high'].map((q) => `<option value="${q}" ${s.quality === q ? 'selected' : ''}>${t(q)}</option>`).join('')}</select></label>
        <label class="row"><span>${t('reducedMotion')}</span><input type="checkbox" class="switch" id="s-reduced" ${s.reducedMotion ? 'checked' : ''}></label>
        <div class="row stack"><button class="btn ghost" data-action="update" id="update">${t('checkUpdates')}</button>
          <span class="muted small" id="update-status" role="status">${info ? `v${esc(info.version)}` : ''}</span></div>
      </div>
      <div class="row-actions"><button class="btn primary" data-action="back">${t('back')}</button></div>
    </section>`,
    'screen-settings',
  );
  const on = (id, ev, fn) => $(id).addEventListener(ev, fn, { signal: sig() });
  on('#s-sfx', 'change', (e) => (updateSettings({ sfx: e.target.checked }), deps.audio.click()));
  on('#s-music', 'change', (e) => updateSettings({ music: e.target.checked }));
  on('#s-volume', 'input', (e) => updateSettings({ volume: Number(e.target.value) / 100 }));
  on('#s-volume', 'change', () => deps.audio.click());
  on('#s-quality', 'change', (e) => updateSettings({ quality: e.target.value }));
  on('#s-reduced', 'change', (e) => updateSettings({ reducedMotion: e.target.checked }));
  onActions({
    back: () => (click(), showMenu()),
    update: () => runUpdateCheck($('#update'), $('#update-status')),
  });
}

// ============================================================== STATISTICS
export function showStats() {
  panelMode();
  const s = loadStats();
  const cell = (label, value) => `<div class="stat"><span class="stat-v pixel">${value}</span><span class="stat-l">${label}</span></div>`;
  const rows = s.history
    .map(
      (h) => `<tr><td>${h.date ? new Date(h.date).toLocaleDateString() : '—'}</td><td>${esc(h.category || '—')}</td><td>${h.score}</td><td>${formatAltitude(h.altitude)}</td><td>${h.avgAccuracy == null ? '—' : formatAccuracy(h.avgAccuracy)}</td></tr>`,
    )
    .join('');
  mount(
    `
    <section class="panel-screen wide">
      <h2 class="pixel h2">${t('statistics')}</h2>
      <div class="stat-grid">
        ${cell(t('gamesPlayed'), s.gamesPlayed)}
        ${cell(t('highScore'), `${s.highScore}<small> / 700</small>`)}
        ${cell(t('highAltitude'), formatAltitude(s.highAltitude))}
        ${cell(t('averageScore'), s.gamesPlayed ? averageScore(s).toFixed(1) : '—')}
        ${cell(t('bestAccuracy'), s.gamesPlayed ? formatAccuracy(s.bestAvgAccuracy) : '—')}
        ${cell(t('totalAnswered'), formatNumber(s.totalAnswered))}
        ${cell(t('perfect'), s.perfectPredictions)}
      </div>
      <h3 class="pixel h3">${t('recentGames')}</h3>
      ${
        rows
          ? `<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Category</th><th>Score</th><th>Altitude</th><th>Accuracy</th></tr></thead><tbody>${rows}</tbody></table></div>`
          : `<p class="muted center">${t('noGames')}</p>`
      }
      <div class="row-actions">
        <button class="btn primary" data-action="back">${t('back')}</button>
        <button class="btn ghost" data-action="reset">${t('resetStats')}</button>
      </div>
    </section>`,
    'screen-stats',
  );
  onActions({
    back: () => (click(), showMenu()),
    reset: () => {
      if (window.confirm(t('resetConfirm'))) {
        resetStats();
        showStats();
      }
    },
  });
}

// ============================================================== FINAL RESULTS
export function showFinalResults({ summary, altitude, label, selection, records }) {
  deps.scene.setMode('results');
  deps.scene.setAltitude(altitude);
  deps.audio.final();
  const title = achievementFor(altitude);
  const q = (r) => `<span class="q-ref">${esc(r.question)}</span> <b>${r.score}</b>/100`;
  const rows = summary.results
    .map(
      (r, i) =>
        `<tr><td>${i + 1}</td><td class="qcell">${esc(r.question)}</td><td>${r.answered ? formatNumber(r.guess) : '—'}</td><td>${formatNumber(r.answer)}${r.unit ? ' ' + esc(r.unit) : ''}</td><td>${r.score}</td></tr>`,
    )
    .join('');
  mount(
    `
    <section class="final">
      <p class="pixel eyebrow">${t('missionComplete')}</p>
      <h2 class="final-title pixel">${esc(title.toUpperCase())}</h2>
      ${records.newHighScore ? `<p class="badge">★ ${t('newHighScore')}</p>` : ''}
      ${records.newHighAltitude ? `<p class="badge">▲ ${t('newHighAltitude')}</p>` : ''}
      <div class="big-stats">
        <div><span class="lbl">${t('totalScore')}</span><span class="big pixel">${summary.totalScore}<small> / ${QUESTIONS_PER_ROUND * 100}</small></span></div>
        <div><span class="lbl">${t('finalAltitude')}</span><span class="big pixel">${formatAltitude(altitude)}</span></div>
      </div>
      <dl class="facts compact">
        <div><dt>${t('validAnswers')}</dt><dd>${summary.answered}</dd></div>
        <div><dt>${t('unanswered')}</dt><dd>${summary.unanswered}</dd></div>
        <div><dt>${t('avgAccuracy')}</dt><dd>${summary.avgAccuracy == null ? '—' : formatAccuracy(summary.avgAccuracy)}</dd></div>
        <div><dt>${t('highest')}</dt><dd class="clip">${q(summary.best)}</dd></div>
        <div><dt>${t('lowest')}</dt><dd class="clip">${q(summary.worst)}</dd></div>
      </dl>
      <details class="breakdown"><summary>${t('breakdown')}</summary>
        <div class="table-wrap"><table class="table small"><thead><tr><th>#</th><th>Question</th><th>Guess</th><th>Answer</th><th>Pts</th></tr></thead><tbody>${rows}</tbody></table></div>
      </details>
      <div class="row-actions">
        <button class="btn primary big" data-action="again" id="again">${t('playAgain')}</button>
        <button class="btn" data-action="menu">${t('returnMenu')}</button>
        <button class="btn" data-action="stats">${t('viewStats')}</button>
      </div>
    </section>`,
    'screen-final',
  );
  $('#again')?.focus();
  onActions({
    again: () => (click(), deps.startGame(selection)),
    menu: () => (click(), showMenu()),
    stats: () => (click(), showStats()),
  });
}

export { toast };
export const MAX_ALT = MAX_ROUND_ALTITUDE;
