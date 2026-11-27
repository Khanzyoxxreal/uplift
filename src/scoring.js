import { CONFIG } from './config.js';

/**
 * Accuracy in percent (0..100).
 * Accuracy = max(0, (1 - |guess - answer| / |answer|) * 100)
 * V1 question banks only contain answers > 0; a zero answer is handled safely
 * (exact match = 100, otherwise 0) so we never return NaN/Infinity.
 */
export function calcAccuracy(guess, answer) {
  if (!Number.isFinite(guess) || !Number.isFinite(answer)) return 0;
  if (answer === 0) return guess === 0 ? 100 : 0;
  const acc = (1 - Math.abs(guess - answer) / Math.abs(answer)) * 100;
  return Math.max(0, Math.min(100, acc));
}

/** Score = min(100, round(accuracy / 90 * 100)) */
export function calcScore(accuracy) {
  if (!Number.isFinite(accuracy) || accuracy <= 0) return 0;
  const raw = Math.round((accuracy / CONFIG.FULL_SCORE_ACCURACY) * 100);
  return Math.max(0, Math.min(CONFIG.MAX_SCORE_PER_QUESTION, raw));
}

/** Absolute difference, cleaned of floating-point noise (0.1+0.2 style). */
export function calcDifference(guess, answer) {
  return Number(Math.abs(guess - answer).toPrecision(12));
}

/** Full evaluation of one answered question. */
export function evaluate(guess, answer) {
  const accuracy = calcAccuracy(guess, answer);
  return { accuracy, score: calcScore(accuracy), difference: calcDifference(guess, answer) };
}

/** Parse the text of the answer box. '.' is the decimal separator; ',' and spaces are grouping and ignored. */
export function parseNumberInput(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.replace(/[,\s_]/g, '');
  if (!/^\d+(\.\d+)?$|^\d*\.\d+$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Locale-independent readable number (en-US grouping, '.' decimal). */
export function formatNumber(n, maxDecimals = 6) {
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: maxDecimals }).format(n);
}
