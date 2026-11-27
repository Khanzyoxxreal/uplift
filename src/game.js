// Round flow: question state, timer, answer locking, result + ascent progression.
import { CONFIG } from './config.js';
import { parseNumberInput, formatNumber } from './scoring.js';
import { altitudeFromScore, cumulativeAltitude, formatAltitude, formatGain, zoneForAltitude, titleForAltitude, ZONES } from './altitude.js';
import { recordGame, loadStats } from './storage.js';
import { getDifficulty, pointsFor, energyDrain, MAX_ENERGY } from './difficulty.js';
import { evaluateQuestion, describeResult, verdictFor, TYPE_LABEL } from './questionTypes.js';
import { newlyUnlocked } from './maps.js';
import { sfx } from './audio.js';
import { h, staticHtml, clear, placeShip } from './dom.js';

const RING_C = 2 * Math.PI * 22;
const BIG_C = 2 * Math.PI * 54;
const pad2 = (n) => String(n).padStart(2, '0');
const localeComma = (() => { try { return (1.1).toLocaleString().charAt(1) === ','; } catch { return false; } })();

/** Live number formatting inside the answer box: '.' decimal, ',' grouping (added automatically). */
export function bindNumericInput(input) {
  input.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertText' && e.data === ',') {
      e.preventDefault();
      if (localeComma && !input.value.includes('.')) { // decimal-comma keyboards: treat the comma key as the decimal point
        input.setRangeText('.', input.selectionStart, input.selectionEnd, 'end');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  });
  input.addEventListener('input', () => {
    const raw = input.value;
    const caret = input.selectionStart ?? raw.length;
    let sig = 0;
    for (let i = 0; i < caret; i++) if (/[0-9.]/.test(raw[i])) sig++;
    let clean = raw.replace(/[^0-9.]/g, '');
    const dot = clean.indexOf('.');
    if (dot !== -1) clean = clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, '');
    let [intPart, frac] = clean.split('.');
    intPart = intPart.replace(/^0+(?=\d)/, '').slice(0, 15);
    if (frac !== undefined) frac = frac.slice(0, 8);
    const out = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac !== undefined ? `.${frac}` : '');
    input.value = out;
    let pos = 0, count = 0;
    while (pos < out.length && count < sig) { if (/[0-9.]/.test(out[pos])) count++; pos++; }
    try { input.setSelectionRange(pos, pos); } catch { /* ignore */ }
  });
}

function accuracyLabel(acc, guess, answer) {
  if (guess === answer) return '100.00';
  return (Math.floor(acc * 100 + 1e-9) / 100).toFixed(2);
}

function verdict(r) {
  if (!r.answered) return { icon: '✖', text: "TIME'S UP — NO ESTIMATE LOCKED IN", cls: 'bad' };
  if (r.score >= 100) return r.guess === r.answer ? { icon: '★', text: 'EXACT HIT — FULL THRUST!', cls: 'good' } : { icon: '✔', text: 'WITHIN THE 90% ZONE — FULL THRUST!', cls: 'good' };
  if (r.score >= 70) return { icon: '▲', text: 'STRONG BURN', cls: 'good' };
  if (r.score >= 40) return { icon: '▲', text: 'DECENT LIFT', cls: 'mid' };
  if (r.score > 0) return { icon: '▽', text: 'WEAK THRUST', cls: 'mid' };
  return { icon: '✖', text: 'NO LIFT — WAY OFF', cls: 'bad' };
}

function countUp(el, to, ms, fmt, reduced) {
  if (reduced || ms <= 0) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const tick = (now) => {
    if (!el.isConnected) return;
    const u = Math.min(1, (now - t0) / ms);
    el.textContent = fmt(to * (1 - Math.pow(1 - u, 3)));
    if (u < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function startGame({ root, scene, questions, label, settings, nav, mapId = 'earth', difficulty = 'normal' }) {
  const diff = getDifficulty(difficulty);
  const SECS = diff.seconds;
  const Q = questions.slice(0, CONFIG.QUESTIONS_PER_ROUND).map((q) => ({ ...q })); // (typed questions built by questionTypes.buildRound) // frozen copy: later updates never alter this round
  const total = Q.length;
  const st = { idx: 0, phase: 'answer', locked: false, scores: [], points: [], energy: MAX_ENERGY, results: [], deadline: 0, timer: null, lastSecond: -1, destroyed: false, lastDisplayedAlt: -1 };
  const reduced = () => settings.reducedMotion;

  // ---------- DOM ----------
  const el = {};
  const roundEl = h('b', { class: 'v' }, `01 / ${pad2(total)}`);
  const timerNum = h('span', { class: 'timer-num' }, String(SECS));
  const timerRing = staticHtml(`<svg viewBox="0 0 52 52" aria-hidden="true"><circle class="ring-bg" cx="26" cy="26" r="22"/><circle class="ring-fg" cx="26" cy="26" r="22" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg>`);
  const timerBox = h('div', { class: 'hud-timer', role: 'timer', 'aria-label': 'Time remaining' }, timerRing, timerNum);
  const scoreEl = h('b', { class: 'v' }, '0');
  const quitBtn = h('button', { class: 'quit', type: 'button' }, '✕ QUIT');
  const energyFill = h('i', { class: 'energy-fill' });
  const energyPct = h('b', {}, '100%');
  const energyBox = h('div', { class: 'energy', role: 'meter', 'aria-label': 'Ship energy', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '100' },
    h('span', { class: 'lbl' }, '⚡ ENERGY'), h('span', { class: 'energy-bar' }, energyFill), energyPct);
  const hud = h('header', { class: 'hud' },
    h('div', { class: 'hud-left' }, quitBtn, h('div', { class: 'hud-round' }, h('span', { class: 'lbl' }, 'ROUND'), roundEl)),
    timerBox,
    h('div', { class: 'hud-score' }, h('span', { class: 'lbl' }, 'SCORE'), scoreEl, energyBox));
  const segs = Array.from({ length: total }, (_, i) => h('i', { class: 'seg' + (i === 0 ? ' now' : ''), 'aria-hidden': 'true' }));
  const progress = h('div', { class: 'progress', role: 'img', 'aria-label': 'Round progress' }, segs);

  const altVal = h('b', { class: 'alt-val' }, '0 m');
  const gainVal = h('b', { class: 'gain-val' }, '—');
  const zoneVal = h('span', { class: 'zone' }, zoneForAltitude(0, mapId).name);
  const fill = h('div', { class: 'track-fill' });
  const marker = h('div', { class: 'track-marker' });
  const ticks = [10, 50, 85, 100].map((km) => h('div', { class: 'tick', style: `bottom:${(km / 140) * 100}%` }, h('span', {}, `${km}`)));
  const track = h('div', { class: 'track', 'aria-hidden': 'true' }, fill, ticks, marker);
  const altPanel = h('aside', { class: 'alt', 'aria-label': 'Altitude' },
    h('div', { class: 'alt-read' }, h('span', { class: 'lbl' }, 'ALTITUDE'), altVal, zoneVal, h('span', { class: 'lbl gain-lbl' }, 'LATEST GAIN'), gainVal), track);

  const catEl = h('div', { class: 'cat' }, '');
  const questionEl = h('h2', { class: 'question' }, '');
  const answerArea = h('div', { class: 'answer-area' });
  const resultArea = h('div', { class: 'result-area hidden', 'aria-live': 'polite' });
  const card = h('div', { class: 'q-card' }, catEl, questionEl, answerArea, resultArea);
  const col = h('main', { class: 'q-col' }, card);
  let ui = null; // handle for the current question's answer widgets

  const view = h('div', { class: 'game' }, hud, progress, altPanel, col);
  clear(root); root.append(view);

  // ---------- helpers ----------
  const layout = () => { if (!st.destroyed) placeShip(scene, col, getComputedStyle(altPanel).position === 'fixed' ? progress : altPanel); };
  const setScore = () => { scoreEl.textContent = formatNumber(st.points.reduce((a, b) => a + b, 0), 0); };
  function setEnergy() {
    const e = Math.max(0, Math.round(st.energy));
    energyFill.style.width = `${e}%`;
    energyPct.textContent = `${e}%`;
    energyBox.setAttribute('aria-valuenow', String(e));
    energyBox.classList.toggle('mid', e <= 60 && e > 30);
    energyBox.classList.toggle('low', e <= 30);
  }
  function updateAltHud(alt) {
    const m = Math.round(alt);
    if (m !== st.lastDisplayedAlt) {
      st.lastDisplayedAlt = m;
      altVal.textContent = formatAltitude(m);
      zoneVal.textContent = zoneForAltitude(m, mapId).name;
      const pct = Math.min(100, (m / 140000) * 100);
      fill.style.height = `${pct}%`; marker.style.bottom = `${pct}%`;
    }
  }
  scene.onAltitude = updateAltHud;

  function setSegments() {
    segs.forEach((s, i) => {
      s.className = 'seg' + (i < st.results.length ? (st.results[i].score >= 100 ? ' done full' : st.results[i].score > 0 ? ' done' : ' done zero') : i === st.idx ? ' now' : '');
    });
  }

  // ---------- timer ----------
  function stopTimer() { clearInterval(st.timer); st.timer = null; }
  function startTimer() {
    stopTimer();
    st.deadline = performance.now() + SECS * 1000;
    st.lastSecond = -1;
    const tick = () => {
      if (st.destroyed || st.phase !== 'answer') return;
      const left = Math.max(0, st.deadline - performance.now());
      const secs = Math.ceil(left / 1000);
      timerRing.querySelector('.ring-fg').setAttribute('stroke-dashoffset', String(RING_C * (1 - left / (SECS * 1000))));
      if (secs !== st.lastSecond) {
        st.lastSecond = secs;
        timerNum.textContent = String(secs);
        timerBox.classList.toggle('low', secs <= 5);
        if (secs <= 5 && secs > 0) sfx.tick();
      }
      if (left <= 0) submit('timeout');
    };
    tick();
    st.timer = setInterval(tick, 100);
  }

  // ---------- question ----------
  // ---------- answer widgets: one builder per question type ----------
  const unitText = (q, v) => `${formatNumber(v)}${q.unit ? ' ' + q.unit : ''}`;

  function buildEstimateUI(q) {
    const input = h('input', { class: 'answer-input', id: 'answer', type: 'text', inputmode: 'decimal', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder: '0', maxlength: '26', 'aria-label': 'Your numerical estimate' });
    const unitEl = h('span', { class: 'unit' + (q.unit ? '' : ' hidden') }, q.unit);
    const msg = h('div', { class: 'msg', role: 'alert', 'aria-live': 'polite' }, '');
    const okBtn = h('button', { class: 'btn btn-ok', type: 'button' }, 'OK');
    bindNumericInput(input);
    okBtn.addEventListener('click', () => submit('user'));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) submit('user'); } });
    input.addEventListener('input', () => {
      input.classList.remove('invalid'); msg.textContent = '';
      const n = input.value.length;
      input.classList.toggle('l2', n > 9 && n <= 13); input.classList.toggle('l3', n > 13);
    });
    return {
      node: h('div', {}, h('div', { class: 'answer-wrap' }, input, unitEl), msg, okBtn),
      focus: () => input.focus({ preventScroll: true }),
      read: () => parseNumberInput(input.value),
      validate: (resp) => {
        if (resp !== null) return true;
        msg.textContent = input.value.trim() ? 'That is not a valid number. Use digits and a "." for decimals.' : 'Type a number first, then press OK.';
        input.classList.add('invalid');
        return false;
      },
      lock: () => { input.readOnly = true; input.classList.add('locked'); input.classList.remove('invalid'); okBtn.disabled = true; input.blur(); },
    };
  }

  function buildChoiceUI(q) {
    const btns = q.options.map((v, i) => {
      const b = h('button', { class: 'btn opt', type: 'button', 'aria-label': `Option ${i + 1}: ${unitText(q, v)}` }, h('span', { class: 'k', 'aria-hidden': 'true' }, String(i + 1)), h('span', { class: 'v' }, unitText(q, v)));
      b.addEventListener('click', () => submit('pick', i));
      return b;
    });
    return {
      node: h('div', {}, h('p', { class: 'hint' }, 'Pick the correct value (or press 1–4)'), h('div', { class: 'opts' }, btns)),
      focus: () => btns[0].focus({ preventScroll: true }),
      read: () => null, validate: () => true,
      lock: () => btns.forEach((b) => { b.disabled = true; }),
      key: (e) => { if (/^[1-4]$/.test(e.key)) { submit('pick', Number(e.key) - 1); return true; } return false; },
    };
  }

  function buildHLUI(q) {
    const hi = h('button', { class: 'btn opt hl up', type: 'button' }, '▲ HIGHER');
    const lo = h('button', { class: 'btn opt hl down', type: 'button' }, '▼ LOWER');
    hi.addEventListener('click', () => submit('pick', 'higher'));
    lo.addEventListener('click', () => submit('pick', 'lower'));
    return {
      node: h('div', {},
        h('div', { class: 'pivot' }, h('span', { class: 'lbl' }, 'THE REAL VALUE IS … THAN'), h('b', {}, unitText(q, q.pivot))),
        h('div', { class: 'opts two' }, hi, lo), h('p', { class: 'hint' }, 'Press ↑ / H for higher, ↓ / L for lower')),
      focus: () => hi.focus({ preventScroll: true }),
      read: () => null, validate: () => true,
      lock: () => { hi.disabled = true; lo.disabled = true; },
      key: (e) => {
        if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'h') { submit('pick', 'higher'); return true; }
        if (e.key === 'ArrowDown' || e.key.toLowerCase() === 'l') { submit('pick', 'lower'); return true; }
        return false;
      },
    };
  }

  function buildOrderUI(q) {
    const order = q.start.slice();
    let touched = false, locked = false;
    const list = h('ol', { class: 'order-list' });
    const render = (focusPos, focusDir) => {
      clear(list);
      order.forEach((idx, pos) => {
        const up = h('button', { class: 'mv-btn', type: 'button', 'aria-label': `Move ${q.items[idx].label} up`, 'data-dir': 'up' }, '▲');
        const dn = h('button', { class: 'mv-btn', type: 'button', 'aria-label': `Move ${q.items[idx].label} down`, 'data-dir': 'down' }, '▼');
        up.disabled = locked || pos === 0; dn.disabled = locked || pos === order.length - 1;
        up.addEventListener('click', () => move(pos, -1)); dn.addEventListener('click', () => move(pos, 1));
        list.append(h('li', { class: 'order-row' }, h('span', { class: 'pos', 'aria-hidden': 'true' }, String(pos + 1)), h('span', { class: 'lab' }, q.items[idx].label), h('span', { class: 'mv' }, up, dn)));
      });
      if (focusPos !== undefined) {
        const btn = list.children[focusPos]?.querySelector(`[data-dir="${focusDir}"]`);
        (btn && !btn.disabled ? btn : list.children[focusPos]?.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
      }
    };
    const move = (pos, d) => {
      if (locked || pos + d < 0 || pos + d >= order.length) return;
      [order[pos], order[pos + d]] = [order[pos + d], order[pos]]; touched = true; sfx.tick();
      render(pos + d, d < 0 ? 'up' : 'down');
    };
    render();
    const okBtn = h('button', { class: 'btn btn-ok', type: 'button' }, 'LOCK IN ORDER');
    okBtn.addEventListener('click', () => submit('user'));
    return {
      node: h('div', {}, h('p', { class: 'hint' }, 'Smallest at the top → largest at the bottom'), list, okBtn),
      focus: () => list.querySelector('button:not(:disabled)')?.focus({ preventScroll: true }),
      read: (explicit) => (explicit || touched ? order.slice() : null), validate: () => true,
      lock: () => { locked = true; render(); okBtn.disabled = true; },
    };
  }

  const UI_BUILDERS = { estimate: buildEstimateUI, choice: buildChoiceUI, hl: buildHLUI, order: buildOrderUI };

  // ---------- question ----------
  function showQuestion() {
    const q = Q[st.idx];
    st.phase = 'answer'; st.locked = false;
    roundEl.textContent = `${pad2(st.idx + 1)} / ${pad2(total)}`;
    catEl.textContent = `${(q.category || label || '').toUpperCase()}  ·  ${TYPE_LABEL[q.type]}`;
    questionEl.textContent = q.question;
    ui = (UI_BUILDERS[q.type] || buildEstimateUI)(q);
    clear(answerArea); answerArea.append(ui.node);
    answerArea.classList.remove('hidden'); resultArea.classList.add('hidden'); clear(resultArea);
    card.classList.remove('is-result');
    timerBox.classList.remove('low');
    setSegments();
    requestAnimationFrame(layout);
    startTimer();
    setTimeout(() => { if (st.phase === 'answer' && !st.destroyed) ui.focus(); }, 30);
  }

  /** source: 'user' (OK button / Enter), 'pick' (choice / higher-lower button), 'timeout'. */
  function submit(source, picked) {
    if (st.locked || st.phase !== 'answer' || st.destroyed) return;
    const q = Q[st.idx];
    const resp = source === 'pick' ? picked : ui.read(source === 'user');
    if (source === 'user' && !ui.validate(resp)) { sfx.error(); ui.focus(); return; }
    // ---- lock immediately: no second submit, no editing ----
    st.locked = true; st.phase = 'result';
    stopTimer(); ui.lock();
    const ev = evaluateQuestion(q, resp);
    const desc = describeResult(q, resp, ev);
    const result = {
      type: q.type, question: q.question, unit: q.unit, category: q.category, answered: ev.answered,
      answer: q.answer ?? null, guess: q.type === 'estimate' && ev.answered ? resp : null,
      accuracy: ev.accuracy, score: ev.score, difference: ev.difference ?? null,
      correct: ev.correct, pairs: ev.pairs, pairsTotal: ev.pairsTotal, detail: desc.detail,
    };
    result.points = pointsFor(result.score, diff);
    result.drain = energyDrain(result.accuracy, diff);
    st.results.push(result); st.scores.push(result.score); st.points.push(result.points);
    st.energy = Math.max(0, st.energy - result.drain);
    setScore(); setSegments(); setEnergy();
    if (result.drain > 0) { energyBox.classList.remove('hit'); void energyBox.offsetWidth; energyBox.classList.add('hit'); }
    if (ev.answered) sfx.submit();
    showResult(result, q, desc);
  }

  function row(label, value, cls = '') { return h('div', { class: 'row ' + cls }, h('dt', {}, label), h('dd', {}, value)); }

  function showResult(r, q, desc) {
    const v = verdictFor(q, r) || verdict(r), u = r.unit ? ` ${r.unit}` : '';
    const isEst = q.type === 'estimate';
    const accText = isEst ? (r.answered ? accuracyLabel(r.accuracy, r.guess, r.answer) : '0.00') : String(r.score);
    const ring = staticHtml(`<svg class="big-ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="ring-bg" cx="60" cy="60" r="54"/><circle class="ring-fg ${v.cls}" cx="60" cy="60" r="54" stroke-dasharray="${BIG_C}" stroke-dashoffset="${BIG_C}" transform="rotate(-90 60 60)"/></svg>`);
    const accNum = h('b', {}, isEst ? '0.00%' : '0%');
    const scoreNum = h('b', {}, '0');
    const gain = altitudeFromScore(r.points);
    const out = st.energy <= 0;
    const next = h('button', { class: 'btn btn-next hidden', type: 'button', onclick: () => goNext() }, (st.idx === total - 1 || out) ? 'SEE RESULTS' : 'NEXT QUESTION');
    const energyLine = r.drain > 0
      ? h('div', { class: 'energy-line' + (out ? ' out' : '') }, out ? `⚡ ENERGY DEPLETED — ENGINES OFF (accuracy under ${diff.failBelow}%)` : `⚡ −${r.drain}% ENERGY — accuracy under ${diff.failBelow}% · ${Math.round(st.energy)}% left`)
      : null;
    if (r.drain > 0) sfx.error();
    const gainLine = h('div', { class: 'ascent-line' }, r.points > 0 ? `IGNITING BOOSTERS… +${formatAltitude(gain)}` : 'NOT ENOUGH POWER TO LIFT OFF');
    el.next = next; el.gainLine = gainLine;
    const rows = isEst
      ? [row('YOUR GUESS', r.answered ? `${formatNumber(r.guess)}${u}` : 'No answer'),
        row('ACTUAL ANSWER', `${formatNumber(r.answer)}${u}`, 'actual'),
        row('DIFFERENCE', r.answered ? `${formatNumber(r.difference)}${u}` : '—'),
        row('ACCURACY', r.answered ? `≈ ${accText}%` : '0.00%')]
      : desc.rows.map(([l, val, cls]) => row(l, val, cls || ''));
    clear(resultArea);
    resultArea.append(
      h('div', { class: `verdict ${v.cls}` }, h('span', { class: 'ic', 'aria-hidden': 'true' }, v.icon), h('span', {}, v.text)),
      h('div', { class: 'result-grid' },
        h('div', { class: 'ring-box' }, ring, h('div', { class: 'ring-label' }, h('small', {}, isEst ? 'ACCURACY' : 'SCORE'), accNum)),
        h('dl', { class: 'rows' }, rows,
          h('div', { class: 'row score-row' }, h('dt', {}, 'SCORE'), h('dd', {}, scoreNum, h('span', { class: 'of' }, ' / 100'))),
          ...(diff.mult !== 1 ? [h('div', { class: 'row' }, h('dt', {}, `${diff.name} ×${diff.mult}`), h('dd', {}, `${r.points} PTS`))] : []))),
      ...(energyLine ? [energyLine] : []), gainLine, next);
    answerArea.classList.add('hidden'); resultArea.classList.remove('hidden'); card.classList.add('is-result');
    requestAnimationFrame(layout);
    const fg = ring.querySelector('.ring-fg');
    const pct = Math.min(100, r.accuracy);
    requestAnimationFrame(() => requestAnimationFrame(() => { fg.style.strokeDashoffset = String(BIG_C * (1 - pct / 100)); }));
    countUp(accNum, isEst ? Number(accText) : r.score, 900, (n) => (isEst ? `${n.toFixed(2)}%` : `${Math.round(n)}%`), reduced());
    countUp(scoreNum, r.score, 800, (n) => String(Math.round(n)), reduced());
    sfx.result(r.score);
    setTimeout(() => ascend(r), reduced() ? 500 : 1300);
  }

  async function ascend(r) {
    if (st.destroyed) return;
    st.phase = 'ascending';
    const target = cumulativeAltitude(st.points); // altitude is always derived from the banked points
    const lvl = r.score / 100;
    if (r.points > 0) { sfx.ignition(lvl); sfx.thrust(lvl, 2 + 1.8 * lvl); } else sfx.ignition(0.1);
    await scene.ascend(target, r.score);
    if (st.destroyed) return;
    updateAltHud(target);
    gainVal.textContent = formatGain(altitudeFromScore(r.points));
    el.gainLine.textContent = r.points > 0 ? `ALTITUDE +${formatAltitude(altitudeFromScore(r.points))}  →  ${formatAltitude(target)}` : `ALTITUDE UNCHANGED  ·  ${formatAltitude(target)}`;
    st.phase = 'waiting';
    el.next.classList.remove('hidden');
    el.next.focus({ preventScroll: true });
  }

  function goNext() {
    if (st.phase !== 'waiting' || st.destroyed) return;
    sfx.click();
    if (st.idx >= total - 1 || st.energy <= 0) return finish();
    st.idx += 1;
    showQuestion();
  }

  function finish() {
    st.phase = 'done';
    const results = st.results, played = results.length;
    const totalScore = st.points.reduce((a, b) => a + b, 0);
    const altitude = cumulativeAltitude(st.points);
    const answeredN = results.filter((r) => r.answered).length;
    const energyOut = st.energy <= 0 && played < total;
    const avgAcc = results.reduce((a, r) => a + r.accuracy, 0) / Math.max(1, played); // unanswered count as 0%; choice/higher-lower count as 100% or 0%
    let hi = 0, lo = 0;
    results.forEach((r, i) => { if (r.score > results[hi].score) hi = i; if (r.score < results[lo].score) lo = i; });
    const summary = {
      score: totalScore, maxScore: Math.round(total * CONFIG.MAX_SCORE_PER_QUESTION * diff.mult), altitude, difficulty: diff.id, energyLeft: Math.round(st.energy), energyOut, played, title: titleForAltitude(altitude),
      answered: answeredN, unanswered: played - answeredN, averageAccuracy: avgAcc,
      perfect: results.filter((r) => r.score >= 100).length, highest: { index: hi, ...results[hi] }, lowest: { index: lo, ...results[lo] },
      results, label, mapId,
    };
    const prevBest = loadStats().highAltitude;
    summary.unlocked = newlyUnlocked(prevBest, altitude);
    recordGame({ score: totalScore, altitude, answered: answeredN, perfect: summary.perfect, averageAccuracy: avgAcc, category: label, map: mapId, difficulty: diff.id, date: Date.now() });
    sfx.final();
    nav.results(summary);
  }

  // ---------- events ----------
  const onKey = (e) => {
    if (e.repeat) return;
    if (st.phase === 'answer' && ui?.key && !e.ctrlKey && !e.metaKey && !e.altKey && ui.key(e)) { e.preventDefault(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && st.phase === 'waiting' && document.activeElement !== quitBtn) { e.preventDefault(); goNext(); }
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => layout();
  window.addEventListener('resize', onResize);
  let quitArmed = null;
  quitBtn.addEventListener('click', () => {
    if (quitArmed) { clearTimeout(quitArmed); nav.menu(); return; }
    quitBtn.textContent = 'SURE? QUIT'; quitBtn.classList.add('armed');
    quitArmed = setTimeout(() => { quitArmed = null; quitBtn.textContent = '✕ QUIT'; quitBtn.classList.remove('armed'); }, 3000);
  });

  // ---------- go ----------
  setEnergy(); scene.setTheme(mapId); scene.setMode('play'); scene.setAltitude(0); updateAltHud(0); st.lastDisplayedAlt = 0;
  showQuestion();
  setTimeout(layout, 60);

  return {
    destroy() {
      st.destroyed = true; stopTimer();
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      if (quitArmed) clearTimeout(quitArmed);
      scene.onAltitude = null;
      if (scene.isAscending()) scene.finishAscent();
    },
    // exposed for automated tests
    _state: st,
  };
}
