// Run with: npm test   (plain Node, no browser needed)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calcAccuracy, calcScore, evaluateGuess, parseGuess, summarizeRound } from '../src/scoring.js';
import { pointsToMeters, altitudeFromScores, formatAltitude, achievementFor, zoneFor, MAX_ROUND_ALTITUDE } from '../src/altitude.js';
import { validateQuestions, validateManifest, pickRandom } from '../src/questionLoader.js';

let n = 0;
const test = (name, fn) => {
  fn();
  n++;
  console.log('  ✓', name);
};

// ---- scoring table from the spec
test('score table (100/95/90/85/80/50/20/0)', () => {
  const table = { 100: 100, 95: 100, 90: 100, 85: 94, 80: 89, 50: 56, 20: 22, 0: 0 };
  for (const [acc, score] of Object.entries(table)) assert.equal(calcScore(Number(acc)), score, `acc ${acc}`);
});
test('accuracy formula + example (40,000 vs 40,075)', () => {
  const r = evaluateGuess(40000, 40075);
  assert.equal(r.score, 100);
  assert.equal(r.difference, 75);
  assert.equal(r.accuracy.toFixed(2), '99.81');
});
test('accuracy never negative, NaN or Infinity', () => {
  assert.equal(calcAccuracy(1e12, 5), 0);
  assert.equal(calcAccuracy(0, 5), 0);
  assert.equal(calcAccuracy(NaN, 5), 0);
  assert.equal(calcAccuracy(5, 0), 0);
  assert.equal(calcAccuracy(0, 0), 100);
  assert.ok(Number.isFinite(calcAccuracy(Infinity, 3)));
});
test('score is capped at 100 and floored at 0 for random inputs', () => {
  for (let i = 0; i < 5000; i++) {
    const a = Math.random() * 1e6 + 0.001;
    const g = Math.random() * 3e6;
    const s = evaluateGuess(g, a).score;
    assert.ok(s >= 0 && s <= 100 && Number.isInteger(s));
  }
  assert.equal(evaluateGuess(8848.86, 8848.86).score, 100);
  assert.equal(evaluateGuess(90, 100).score, 100); // exactly 90% accuracy
  assert.equal(evaluateGuess(110, 100).score, 100);
});

// ---- input parsing
test('parseGuess accepts ints, decimals, thousands separators', () => {
  assert.deepEqual(parseGuess('42'), { ok: true, value: 42 });
  assert.deepEqual(parseGuess('3.14'), { ok: true, value: 3.14 });
  assert.deepEqual(parseGuess('40,075'), { ok: true, value: 40075 });
  assert.deepEqual(parseGuess('1,234,567.89'), { ok: true, value: 1234567.89 });
  assert.deepEqual(parseGuess('.5'), { ok: true, value: 0.5 });
  assert.deepEqual(parseGuess('7.'), { ok: true, value: 7 });
});
test('parseGuess rejects empty / invalid', () => {
  for (const bad of ['', '   ', '.', '-', '-5', 'abc', '1.2.3', '1e5', null, undefined]) assert.equal(parseGuess(bad).ok, false, String(bad));
});

// ---- altitude
test('altitude = cumulative score × 200 m', () => {
  assert.equal(pointsToMeters(50), 10000);
  assert.equal(pointsToMeters(100), 20000);
  assert.equal(altitudeFromScores([100, 0, 45, 90]), 235 * 200);
  assert.equal(altitudeFromScores([0, 0, 0]), 0);
  assert.equal(MAX_ROUND_ALTITUDE, 140000);
  assert.equal(altitudeFromScores(Array(7).fill(100)), 140000);
});
test('altitude formatting', () => {
  assert.equal(formatAltitude(18000), '18,000 m');
  assert.equal(formatAltitude(0), '0 m');
  assert.equal(formatAltitude(104200), '104.2 km');
  assert.equal(formatAltitude(140000), '140.0 km');
});
test('zones and achievements', () => {
  assert.equal(zoneFor(0).id, 'earth');
  assert.equal(zoneFor(9999).id, 'earth');
  assert.equal(zoneFor(10000).id, 'sky');
  assert.equal(zoneFor(60000).id, 'upper');
  assert.equal(zoneFor(90000).id, 'edge');
  assert.equal(zoneFor(100000).id, 'space');
  assert.equal(achievementFor(0), 'Ground Explorer');
  assert.equal(achievementFor(15000), 'Cloud Traveler');
  assert.equal(achievementFor(45000), 'Sky Voyager');
  assert.equal(achievementFor(80000), 'Atmosphere Breaker');
  assert.equal(achievementFor(110000), 'Space Explorer');
  assert.equal(achievementFor(140000), 'Beyond Earth');
});

// ---- question validation
test('validateQuestions drops bad records, keeps good ones', () => {
  const warn = console.warn;
  console.warn = () => {};
  const { valid, rejected } = validateQuestions(
    [
      { question: 'OK?', answer: 5, unit: 'm', category: 'X' },
      { question: '', answer: 5 },
      { question: 'String answer', answer: '5' },
      { question: 'NaN', answer: NaN },
      { question: 'Zero', answer: 0 },
      { question: 'Negative', answer: -3 },
      { question: 'ok?', answer: 6 }, // duplicate (case-insensitive)
      { question: 'No unit', answer: 2 },
      null,
    ],
    'Fallback',
  );
  console.warn = warn;
  assert.equal(valid.length, 2);
  assert.equal(rejected.length, 7);
  assert.equal(valid[1].unit, '');
  assert.equal(valid[1].category, 'Fallback');
});
test('validateManifest resolves relative + absolute URLs', () => {
  const m = validateManifest(
    { version: '2', categories: { A: 'questions/a.json', B: 'https://example.com/b.json' } },
    'https://cdn.example.com/bank/manifest.json',
  );
  assert.equal(m.categories.A, 'https://cdn.example.com/bank/questions/a.json');
  assert.equal(m.categories.B, 'https://example.com/b.json');
  assert.throws(() => validateManifest({ categories: {} }, 'https://x.y/'));
  assert.throws(() => validateManifest(null, 'https://x.y/'));
});
test('pickRandom returns 7 unique items', () => {
  const pool = Array.from({ length: 30 }, (_, i) => ({ question: 'q' + i }));
  for (let i = 0; i < 200; i++) {
    const p = pickRandom(pool, 7);
    assert.equal(new Set(p.map((q) => q.question)).size, 7);
  }
});

// ---- the shipped sample bank
test('sample question bank is valid (>= 50 questions, positive numeric answers)', () => {
  const dir = new URL('../../uplift-question-bank/', import.meta.url);
  if (!fs.existsSync(dir)) return console.log('    (sibling bank not found, skipped)');
  const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', dir), 'utf8'));
  let total = 0;
  for (const [cat, file] of Object.entries(manifest.categories)) {
    const raw = JSON.parse(fs.readFileSync(new URL(file, dir), 'utf8'));
    const { valid, rejected } = validateQuestions(raw, cat, cat);
    assert.equal(rejected.length, 0, `${cat} has invalid records`);
    assert.ok(raw.every((q) => Object.keys(q).sort().join() === 'answer,category,question,unit'), `${cat}: extra fields`);
    total += valid.length;
  }
  assert.ok(total >= 50, `only ${total}`);
});

// ---- round summary
test('summarizeRound matches per-question results', () => {
  const mk = (score, answered = true, guess = 1, answer = 2) => ({ score, answered, accuracy: answered ? score * 0.9 : 0, guess, answer });
  const results = [mk(100), mk(50), mk(0, false, null), mk(80), mk(100, true, 5, 5), mk(20), mk(70)];
  const s = summarizeRound(results);
  assert.equal(s.totalScore, 420);
  assert.equal(s.answered, 6);
  assert.equal(s.unanswered, 1);
  assert.equal(s.perfect, 1);
  assert.equal(s.best.score, 100);
  assert.equal(s.worst.score, 0);
  assert.ok(s.totalScore <= 700);
});

console.log(`\n${n} test groups passed`);
