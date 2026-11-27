// Run with: npm test
import assert from 'node:assert/strict';
import { calcAccuracy, calcScore, evaluate, parseNumberInput, formatNumber } from '../src/scoring.js';
import { altitudeFromScore, cumulativeAltitude, formatAltitude, zoneForAltitude, titleForAltitude } from '../src/altitude.js';
import { validateManifest, validateQuestions, selectQuestions, LoaderError } from '../src/questionLoader.js';
import fs from 'node:fs';
import { makeChoice, makeHL, makeOrder, buildRound, evaluateQuestion } from '../src/questionTypes.js';
import { MAPS, newlyUnlocked, isUnlocked } from '../src/maps.js';
import { DIFFICULTIES, getDifficulty, pointsFor, energyDrain, MAX_ENERGY } from '../src/difficulty.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('  ok -', name); };

t('score table from the spec', () => {
  for (const [acc, score] of [[100, 100], [95, 100], [90, 100], [85, 94], [80, 89], [50, 56], [20, 22], [0, 0]]) assert.equal(calcScore(acc), score, `accuracy ${acc}`);
});
t('accuracy formula', () => {
  assert.equal(calcAccuracy(100, 100), 100);
  assert.ok(Math.abs(calcAccuracy(40000, 40075) - 99.8128) < 0.001);
  assert.equal(calcAccuracy(300, 100), 0); // never negative
  assert.equal(calcAccuracy(0, 100), 0);
});
t('score never exceeds 100 / never below 0, no NaN', () => {
  for (let g = 0; g <= 500; g += 0.5) { const s = evaluate(g, 100).score; assert.ok(s >= 0 && s <= 100 && Number.isInteger(s)); }
  assert.equal(calcAccuracy(5, 0), 0); assert.equal(calcAccuracy(0, 0), 100);
  assert.equal(calcScore(NaN), 0); assert.equal(calcAccuracy(NaN, 5), 0); assert.equal(calcAccuracy(Infinity, 5), 0);
});
t('exactly 90% accuracy earns 100', () => { assert.equal(evaluate(90, 100).score, 100); assert.equal(evaluate(110, 100).score, 100); assert.equal(evaluate(89, 100).score, 99); });
t('difference is clean of float noise', () => { assert.equal(evaluate(0.3, 0.1).difference, 0.2); });
t('altitude = score x 200 m, cumulative', () => {
  assert.equal(altitudeFromScore(100), 20000); assert.equal(altitudeFromScore(50), 10000); assert.equal(altitudeFromScore(0), 0);
  assert.equal(cumulativeAltitude([100, 0, 50, 90]), (100 + 0 + 50 + 90) * 200);
  assert.equal(cumulativeAltitude(Array(7).fill(100)), 140000);
});
t('altitude formatting, zones and titles', () => {
  assert.equal(formatAltitude(18000), '18,000 m'); assert.equal(formatAltitude(112400), '112.4 km');
  assert.equal(zoneForAltitude(9999).id, 'earth'); assert.equal(zoneForAltitude(10000).id, 'sky'); assert.equal(zoneForAltitude(50000).id, 'upper');
  assert.equal(zoneForAltitude(85000).id, 'edge'); assert.equal(zoneForAltitude(100000).id, 'space');
  assert.equal(titleForAltitude(0), 'Ground Explorer'); assert.equal(titleForAltitude(30000), 'Cloud Traveler' === titleForAltitude(30000) ? 'Cloud Traveler' : '');
  assert.equal(titleForAltitude(60000), 'Sky Voyager'); assert.equal(titleForAltitude(90000), 'Atmosphere Breaker');
  assert.equal(titleForAltitude(110000), 'Space Explorer'); assert.equal(titleForAltitude(140000), 'Beyond Earth');
});
t('number parsing', () => {
  assert.equal(parseNumberInput('1,234.5'), 1234.5); assert.equal(parseNumberInput('40,000'), 40000); assert.equal(parseNumberInput('.5'), 0.5);
  assert.equal(parseNumberInput('0'), 0); assert.equal(parseNumberInput('8848.86'), 8848.86);
  for (const bad of ['', ' ', '.', 'abc', '1.2.3', '--1', '1e5', '12a']) assert.equal(parseNumberInput(bad), null, JSON.stringify(bad));
  assert.equal(formatNumber(149597870.7), '149,597,870.7');
});
t('question validation drops bad records but keeps good ones', () => {
  const warn = console.warn; console.warn = () => {};
  const out = validateQuestions([
    { question: 'ok?', answer: 5, unit: 'm', category: 'A' },
    { question: '', answer: 5 }, { question: 'str answer', answer: '5' }, { question: 'nan', answer: NaN }, { question: 'zero', answer: 0 },
    { question: 'neg', answer: -3 }, null, 'x', { question: 'defaults', answer: 2 }, { question: 'inf', answer: null },
  ], 'Fallback');
  console.warn = warn;
  assert.equal(out.length, 2); assert.equal(out[1].unit, ''); assert.equal(out[1].category, 'Fallback');
  assert.deepEqual(validateQuestions('nope', 'X'), []);
});
t('manifest validation', () => {
  const m = validateManifest({ version: '1', categories: { A: 'https://x.test/a.json', B: 'questions/b.json', C: 'ftp://no', D: 5 } }, 'https://cdn.test/repo/manifest.json');
  assert.deepEqual(Object.keys(m.categories), ['A', 'B']); assert.equal(m.categories.B, 'https://cdn.test/repo/questions/b.json');
  assert.throws(() => validateManifest({ version: 1, categories: {} }), LoaderError); assert.throws(() => validateManifest(null), LoaderError);
  assert.throws(() => validateManifest({ version: '1', categories: { A: 'http://evil.test/a.json' } }), LoaderError);
});
t('selection: 7 unique, never duplicates, errors when too few', () => {
  const pool = Array.from({ length: 12 }, (_, i) => ({ question: `Q${i}`, answer: i + 1, unit: '', category: 'X' }));
  pool.push({ question: 'q3', answer: 9, unit: '', category: 'X' }); // duplicate text (case-insensitive)
  for (let k = 0; k < 200; k++) { const s = selectQuestions(pool, 7); assert.equal(s.length, 7); assert.equal(new Set(s.map((q) => q.question.toLowerCase())).size, 7); }
  assert.throws(() => selectQuestions(pool.slice(0, 5), 7), (e) => e.code === 'NOT_ENOUGH' && e.available === 5);
});
t('bundled question bank is valid: 50+ questions, 4 fields, answers > 0', () => {
  const dir = new URL('../../uplift-question-bank/', import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', dir)));
  let total = 0; const seen = new Set();
  for (const name of Object.keys(manifest.categories)) {
    const qs = JSON.parse(fs.readFileSync(new URL(`questions/${name.toLowerCase()}.json`, dir)));
    assert.ok(qs.length >= 7, `${name} has >= 7`);
    for (const q of qs) { assert.deepEqual(Object.keys(q).filter((k) => k !== 'label').sort(), ['answer', 'category', 'question', 'unit']); assert.equal(q.category, name); assert.ok(typeof q.answer === 'number' && q.answer > 0); assert.ok(!seen.has(q.question), 'dup ' + q.question); seen.add(q.question); }
    total += qs.length;
  }
  assert.ok(total >= 50, `total ${total}`); console.log('     questions in bank:', total);
});

const bank = (() => {
  const dir = new URL('../../uplift-question-bank/', import.meta.url);
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', dir)));
  const byCat = {};
  for (const name of Object.keys(manifest.categories)) byCat[name] = JSON.parse(fs.readFileSync(new URL(`questions/${name.toLowerCase()}.json`, dir)));
  return byCat;
})();
const allQ = Object.values(bank).flat();

t('multiple choice: 4 distinct positive options, exactly one correct', () => {
  for (const q of allQ) for (let k = 0; k < 40; k++) {
    const c = makeChoice({ ...q, type: 'estimate' });
    assert.equal(c.options.length, 4); assert.equal(new Set(c.options).size, 4, q.question + ' ' + c.options);
    assert.ok(c.options.every((v) => v > 0 && Number.isFinite(v)));
    assert.ok(Math.abs(c.options[c.correctIndex] - q.answer) / q.answer < 0.01, `correct option close to answer: ${c.options[c.correctIndex]} vs ${q.answer}`);
  }
  assert.equal(evaluateQuestion({ type: 'choice', correctIndex: 2 }, 2).score, 100);
  assert.equal(evaluateQuestion({ type: 'choice', correctIndex: 2 }, 1).score, 0);
});
t('higher/lower: pivot differs from the answer, scoring is right', () => {
  for (const q of allQ) for (let k = 0; k < 40; k++) { const m = makeHL(q); assert.ok(m.pivot > 0 && m.pivot !== q.answer && Math.abs(m.pivot - q.answer) / q.answer >= 0.09); }
  const q = { type: 'hl', answer: 100, pivot: 60 };
  assert.equal(evaluateQuestion(q, 'higher').score, 100); assert.equal(evaluateQuestion(q, 'lower').score, 0);
});
t('sort question scoring by correct pairs', () => {
  const q = { type: 'order', items: [{ value: 1 }, { value: 2 }, { value: 3 }, { value: 4 }] };
  assert.equal(evaluateQuestion(q, [0, 1, 2, 3]).score, 100);
  assert.equal(evaluateQuestion(q, [3, 2, 1, 0]).score, 0);
  assert.equal(evaluateQuestion(q, [0, 1, 3, 2]).score, 83); assert.equal(evaluateQuestion(q, [1, 0, 3, 2]).score, 67);
  assert.equal(evaluateQuestion(q, null).score, 0); assert.equal(evaluateQuestion(q, null).answered, false);
});
t('estimate type still follows the original accuracy scoring', () => {
  assert.equal(evaluateQuestion({ type: 'estimate', answer: 100 }, 85).score, 94);
});
t('buildRound: 7 slots, no repeated source question, <=2 sort questions, items clearly different', () => {
  const pools = { ...bank, Mixed: allQ }; const seenTypes = new Set();
  for (const [name, pool] of Object.entries(pools)) for (let k = 0; k < 300; k++) {
    const round = buildRound(pool, 7);
    assert.equal(round.length, 7, name);
    const srcs = [];
    for (const q of round) {
      seenTypes.add(q.type);
      if (q.type === 'order') { assert.equal(q.items.length, 4); assert.equal(new Set(q.start).size, 4); assert.ok(!q.start.every((v, i) => v === i)); q.items.forEach((it, i) => { srcs.push(it.src.question); if (i) assert.ok(it.value / q.items[i - 1].value >= 1.12); }); }
      else srcs.push(q.question);
    }
    assert.equal(new Set(srcs.map((x) => x.toLowerCase())).size, srcs.length, `duplicates in ${name}`);
    assert.ok(round.filter((q) => q.type === 'order').length <= 2);
  }
  assert.deepEqual([...seenTypes].sort(), ['choice', 'estimate', 'hl', 'order']);
});
t('buildRound: forced types and small pools', () => {
  const only = buildRound(bank.Geography, 7, { weights: { estimate: 0, choice: 1, hl: 0, order: 0 } }); assert.ok(only.every((q) => q.type === 'choice'));
  const small = allQ.filter((q) => q.category === 'Random').slice(0, 7); // 7 questions: sorting impossible -> falls back, never throws
  for (let k = 0; k < 100; k++) assert.equal(buildRound(small, 7, { weights: { estimate: 0, choice: 0, hl: 0, order: 1 } }).length, 7);
  assert.throws(() => buildRound(small.slice(0, 5), 7), (e) => e.code === 'NOT_ENOUGH');
});
t('worlds unlock by best altitude; 4 perfect answers = 80 km opens the Moon', () => {
  assert.equal(isUnlocked(MAPS[0], 0), true); assert.equal(isUnlocked(MAPS[1], 79800), false); assert.equal(isUnlocked(MAPS[1], cumulativeAltitude([100, 100, 100, 100])), true);
  assert.deepEqual(newlyUnlocked(60000, 105000).map((m) => m.id), ['moon', 'mars']); assert.deepEqual(newlyUnlocked(90000, 95000), []);
  assert.equal(zoneForAltitude(120000, 'moon').name, 'DEEP SPACE'); assert.equal(zoneForAltitude(120000, 'earth').name, 'OUTER SPACE'); assert.equal(zoneForAltitude(5000, 'mars').name, 'SURFACE');
});
t('difficulty: normal keeps 700 pts = 140 km; easy x0.75, hard x1.5', () => {
  const N = getDifficulty('normal'), E = getDifficulty('easy'), H = getDifficulty('hard');
  assert.equal(getDifficulty('nope').id, 'normal');
  assert.equal(cumulativeAltitude(Array(7).fill(100).map((x) => pointsFor(x, N))), 140000);
  assert.equal(cumulativeAltitude(Array(7).fill(100).map((x) => pointsFor(x, E))), 105000);
  assert.equal(cumulativeAltitude(Array(7).fill(100).map((x) => pointsFor(x, H))), 210000);
  assert.equal(pointsFor(0, H), 0);
});
t('energy: no drain at or above the accuracy limit, bigger drain for worse answers', () => {
  const N = getDifficulty('normal');
  assert.equal(energyDrain(100, N), 0); assert.equal(energyDrain(70, N), 0); assert.equal(energyDrain(69.9, N) > 0, true);
  assert.equal(energyDrain(0, N), 35); assert.equal(energyDrain(35, N), 25);
  assert.equal(energyDrain(0, getDifficulty('easy')) < energyDrain(0, N), true);
  assert.equal(energyDrain(0, getDifficulty('hard')) > energyDrain(0, N), true);
  assert.equal(energyDrain(79, getDifficulty('hard')) > 0, true); // hard limit is 80%
  assert.equal(energyDrain(65, getDifficulty('easy')), 0);        // easy limit is 60%
  // normal: three totally-wrong answers empty the tank; two do not
  assert.equal(MAX_ENERGY - 2 * energyDrain(0, N) > 0, true); assert.equal(MAX_ENERGY - 3 * energyDrain(0, N) <= 0, true);
  // sort question: 4/6 pairs = 67% costs energy on normal, 5/6 = 83% does not
  assert.equal(energyDrain(67, N) > 0, true); assert.equal(energyDrain(83, N), 0);
  DIFFICULTIES.forEach((d) => assert.ok(d.seconds > 0 && d.failBelow > 0 && d.mult > 0));
});
console.log(`\n${n} test groups passed`);
