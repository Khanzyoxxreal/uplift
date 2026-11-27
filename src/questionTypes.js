// Question types, round building and per-type scoring.
//  estimate : type a number            -> score from accuracy (see scoring.js)
//  choice   : pick 1 of 4 numbers      -> 100 if correct, else 0
//  hl       : higher or lower than X   -> 100 if correct, else 0
//  order    : sort 4 items low -> high -> score = share of the 6 item pairs in the right order (6/6=100, 5/6=83 ... 0/6=0)
// Every type yields 0-100 points, so altitude stays 200 m per point and a round is still max 700 points / 140 km.
import { LoaderError } from './questionLoader.js';
import { evaluate, formatNumber } from './scoring.js';

export const TYPE_LABEL = { estimate: 'ESTIMATE', choice: 'MULTIPLE CHOICE', hl: 'HIGHER OR LOWER', order: 'SORT IT' };
export const DEFAULT_WEIGHTS = { estimate: 0.5, choice: 0.2, hl: 0.15, order: 0.15 };
const MAX_ORDER_PER_ROUND = 2;
const ORDER_ITEMS = 4;

const norm = (q) => q.question.trim().toLowerCase();
function shuffle(a, rng = Math.random) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];

function sigDigits(x) {
  const s = Math.abs(x).toPrecision(15).replace(/\.?0+$/, '').replace('.', '').replace(/^0+/, '');
  return Math.max(1, s.length);
}
export function roundSig(x, sig) {
  if (x === 0) return 0;
  const d = Math.ceil(Math.log10(Math.abs(x)));
  const p = Math.pow(10, sig - d);
  return Math.round(x * p) / p;
}
const smallInt = (a) => Number.isInteger(a) && a <= 30;

// ---------- builders ----------
export function makeChoice(q, rng = Math.random) {
  const a = q.answer;
  let correct = a;
  const wrongs = [];
  if (smallInt(a)) {
    const cands = shuffle([-5, -3, -2, -1, 1, 2, 3, 5, 8].map((d) => a + d).filter((v) => v > 0), rng);
    for (const v of cands) if (wrongs.length < 3 && !wrongs.includes(v)) wrongs.push(v);
  } else {
    const sig = Math.min(4, Math.max(2, sigDigits(a)));
    correct = roundSig(a, sig);
    for (const f of shuffle([0.5, 0.7, 0.85, 1.2, 1.4, 2], rng)) {
      const v = roundSig(a * f, sig);
      const far = (x, y) => Math.abs(x - y) / Math.max(x, y) >= 0.07;
      if (wrongs.length < 3 && v > 0 && far(v, correct) && wrongs.every((w) => far(w, v))) wrongs.push(v);
    }
  }
  const options = shuffle([correct, ...wrongs], rng);
  return { ...q, type: 'choice', options, correctIndex: options.indexOf(correct) };
}

export function makeHL(q, rng = Math.random) {
  const a = q.answer;
  let pivot;
  if (smallInt(a)) {
    const k = Math.max(1, Math.round(a * 0.3));
    pivot = rng() < 0.5 && a - k > 0 ? a - k : a + k;
  } else {
    pivot = roundSig(a * pick([0.5, 0.65, 0.75, 1.3, 1.5, 1.8], rng), 2);
    if (Math.abs(pivot - a) / a < 0.1) pivot = roundSig(a * 1.5, 2);
  }
  return { ...q, type: 'hl', pivot };
}

/** Try to build a sort question from labelled questions that share a unit. Returns null if impossible. */
export function makeOrder(candidates, rng = Math.random) {
  const groups = new Map();
  for (const q of candidates) {
    if (!q.label || !q.unit) continue;
    const key = q.unit.trim().toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(q);
  }
  const usable = [...groups.values()].filter((g) => g.length >= ORDER_ITEMS);
  if (!usable.length) return null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const g = pick(usable, rng);
    const items = shuffle(g.slice(), rng).slice(0, ORDER_ITEMS).sort((x, y) => x.answer - y.answer);
    if (items.every((it, i) => i === 0 || it.answer / items[i - 1].answer >= 1.12)) { // clearly different values: no unfair near-ties
      let start;
      do { start = shuffle([0, 1, 2, 3], rng); } while (start.every((v, i) => v === i));
      return {
        type: 'order', question: `Sort these from smallest to largest (${items[0].unit}):`, unit: items[0].unit,
        category: items[0].category, items: items.map((it) => ({ label: it.label, value: it.answer, src: it })), start,
      };
    }
  }
  return null;
}

function rollTypes(n, weights, rng) {
  const w = { ...DEFAULT_WEIGHTS, ...weights };
  const keys = Object.keys(w).filter((k) => w[k] > 0);
  const total = keys.reduce((s, k) => s + w[k], 0);
  let orders = 0;
  return Array.from({ length: n }, () => {
    let r = rng() * total, t = keys[0];
    for (const k of keys) { if ((r -= w[k]) < 0) { t = k; break; } }
    if (t === 'order') { if (orders >= MAX_ORDER_PER_ROUND) return 'estimate'; orders++; }
    return t;
  });
}

/**
 * Build one round: `n` slots with randomly mixed types. Source questions never repeat inside a round.
 * Throws NOT_ENOUGH when the pool has fewer than `n` unique questions.
 */
export function buildRound(pool, n = 7, { weights, rng = Math.random } = {}) {
  const seen = new Set();
  const unique = shuffle(pool.filter((q) => { const k = norm(q); if (seen.has(k)) return false; seen.add(k); return true; }), rng);
  if (unique.length < n) throw new LoaderError('NOT_ENOUGH', `Only ${unique.length} valid question${unique.length === 1 ? '' : 's'} available; ${n} are needed for a round.`, { available: unique.length, needed: n });
  const types = rollTypes(n, weights, rng);
  const out = new Array(n).fill(null);
  const used = new Set();
  let accepted = 0;
  types.forEach((t, i) => {
    if (t !== 'order') return;
    const need = unique.length - ORDER_ITEMS * (accepted + 1) >= n - (accepted + 1); // keep enough questions for the other slots
    const built = need ? makeOrder(unique.filter((q) => !used.has(q)), rng) : null;
    if (!built) { types[i] = 'estimate'; return; }
    built.items.forEach((it) => used.add(it.src));
    out[i] = built; accepted++;
  });
  const rest = unique.filter((q) => !used.has(q));
  let k = 0;
  types.forEach((t, i) => {
    if (t === 'order') return;
    const q = rest[k++];
    out[i] = t === 'choice' ? makeChoice(q, rng) : t === 'hl' ? makeHL(q, rng) : { ...q, type: 'estimate' };
  });
  return out;
}

// ---------- scoring ----------
/** resp: estimate -> number | choice -> option index | hl -> 'higher'|'lower' | order -> item indices in the player's low->high order. null = unanswered. */
export function evaluateQuestion(q, resp) {
  if (resp === null || resp === undefined) return { answered: false, accuracy: 0, score: 0 };
  if (q.type === 'estimate') return { answered: true, ...evaluate(resp, q.answer) };
  if (q.type === 'choice') { const ok = resp === q.correctIndex; return { answered: true, correct: ok, accuracy: ok ? 100 : 0, score: ok ? 100 : 0 }; }
  if (q.type === 'hl') { const ok = resp === (q.answer > q.pivot ? 'higher' : 'lower'); return { answered: true, correct: ok, accuracy: ok ? 100 : 0, score: ok ? 100 : 0 }; }
  if (q.type === 'order') {
    let c = 0, total = 0;
    for (let i = 0; i < resp.length; i++) for (let j = i + 1; j < resp.length; j++) { total++; if (resp[i] < resp[j]) c++; }
    const score = Math.round((c / total) * 100);
    return { answered: true, pairs: c, pairsTotal: total, accuracy: score, score };
  }
  return { answered: false, accuracy: 0, score: 0 };
}

// ---------- text for the result card ----------
const withUnit = (v, unit) => `${formatNumber(v)}${unit ? ' ' + unit : ''}`;

export function describeResult(q, resp, ev) {
  const u = q.unit;
  if (q.type === 'estimate') {
    const detail = ev.answered ? `${withUnit(resp, u)} vs ${withUnit(q.answer, u)}` : `No answer (actual ${withUnit(q.answer, u)})`;
    return { detail, rows: [] };
  }
  if (q.type === 'choice') {
    const mine = ev.answered ? withUnit(q.options[resp], u) : 'No answer';
    return { detail: ev.answered ? `Chose ${mine} · answer ${withUnit(q.answer, u)}` : `No answer (actual ${withUnit(q.answer, u)})`,
      rows: [['YOUR CHOICE', mine], ['ACTUAL ANSWER', withUnit(q.answer, u), 'actual'], ['RESULT', ev.correct ? '✔ Correct' : '✖ Wrong']] };
  }
  if (q.type === 'hl') {
    const mine = ev.answered ? resp.toUpperCase() : 'No answer';
    return { detail: ev.answered ? `${mine} than ${withUnit(q.pivot, u)} · answer ${withUnit(q.answer, u)}` : `No answer (actual ${withUnit(q.answer, u)})`,
      rows: [['REFERENCE VALUE', withUnit(q.pivot, u)], ['YOUR PICK', mine], ['ACTUAL ANSWER', withUnit(q.answer, u), 'actual'], ['RESULT', ev.correct ? '✔ Correct' : '✖ Wrong']] };
  }
  const rows = q.items.map((it, i) => [`${i + 1}. ${it.label}`.toUpperCase(), withUnit(it.value, u), i === 0 ? 'actual' : '']);
  rows.push(['PAIRS IN ORDER', ev.answered ? `${ev.pairs} / ${ev.pairsTotal}` : '—']);
  return { detail: ev.answered ? `${ev.pairs}/${ev.pairsTotal} pairs in the right order` : 'No answer', rows };
}

export function verdictFor(q, r) {
  if (!r.answered) return { icon: '✖', text: "TIME'S UP — NOTHING LOCKED IN", cls: 'bad' };
  if (q.type === 'choice' || q.type === 'hl') return r.correct ? { icon: '✔', text: 'CORRECT — FULL THRUST!', cls: 'good' } : { icon: '✖', text: 'WRONG — NO LIFT', cls: 'bad' };
  if (q.type === 'order') {
    if (r.score >= 100) return { icon: '★', text: 'PERFECT ORDER — FULL THRUST!', cls: 'good' };
    return { icon: r.score > 0 ? '▲' : '✖', text: r.score > 0 ? `${r.pairs} OF ${r.pairsTotal} PAIRS IN ORDER` : 'ORDER COMPLETELY REVERSED', cls: r.score >= 50 ? 'mid' : 'bad' };
  }
  return null; // estimate: game.js keeps its accuracy-based verdicts
}
