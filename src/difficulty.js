// ============================================================
//  Difficulty + ship-energy rules
//  - mult:      multiplies the points of every answer (altitude = points x 200 m)
//  - seconds:   time per question
//  - failBelow: an answer with accuracy under this % drains ship energy
//  - drain:     multiplier on the energy cost
//  - weights:   how often each question type appears (undefined = game default)
//  Normal keeps the original balance: max 700 points = 140 km.
// ============================================================
export const MAX_ENERGY = 100;

export const DIFFICULTIES = [
  { id: 'easy', name: 'EASY', mult: 0.75, seconds: 30, failBelow: 60, drain: 0.75,
    weights: { estimate: 0.3, choice: 0.35, hl: 0.25, order: 0.1 },
    blurb: '30 s per question. Gentle energy loss. Points ×0.75 (max 105 km).' },
  { id: 'normal', name: 'NORMAL', mult: 1, seconds: 25, failBelow: 70, drain: 1,
    weights: undefined,
    blurb: '25 s per question. Points ×1 (max 140 km).' },
  { id: 'hard', name: 'HARD', mult: 1.5, seconds: 20, failBelow: 80, drain: 1.4,
    weights: { estimate: 0.55, choice: 0.1, hl: 0.1, order: 0.25 },
    blurb: '20 s per question. Harsh energy loss, more estimates and sorting. Points ×1.5 (max 210 km).' },
];

export function getDifficulty(id) {
  return DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[1];
}

/** Points actually banked for an answer scored 0-100. */
export function pointsFor(score, diff) {
  return Math.round(score * diff.mult);
}

/** Energy lost for an answer with the given accuracy (0-100). 0 when accuracy >= failBelow. */
export function energyDrain(accuracy, diff) {
  if (accuracy >= diff.failBelow) return 0;
  const shortfall = 1 - Math.max(0, accuracy) / diff.failBelow; // 0 (just missed) .. 1 (totally wrong)
  return Math.round(diff.drain * (15 + 20 * shortfall));
}
