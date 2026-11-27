// ============================================================
//  UPLIFT configuration
//  GitHub username already set to "Khanzyoxxreal". Change it here if the repo moves.
//  after you create the public "uplift-question-bank" repository.
// ============================================================

// The ONE place the question-bank manifest URL is configured.
// (For local testing you may instead set VITE_MANIFEST_URL in .env.local.)
const DEFAULT_MANIFEST_URL =
  'https://cdn.jsdelivr.net/gh/Khanzyoxxreal/uplift-question-bank@main/manifest.json';

export const CONFIG = Object.freeze({
  MANIFEST_URL: import.meta.env?.VITE_MANIFEST_URL || DEFAULT_MANIFEST_URL,

  // Game rules (V1.0)
  QUESTIONS_PER_ROUND: 7,
  SECONDS_PER_QUESTION: 25,
  METERS_PER_POINT: 200,
  FULL_SCORE_ACCURACY: 90, // accuracy >= 90% earns 100 points
  MAX_SCORE_PER_QUESTION: 100,

  // Networking
  FETCH_TIMEOUT_MS: 8000,

  // Storage keys / DB names
  LS_STATS_KEY: 'uplift.stats.v1',
  LS_SETTINGS_KEY: 'uplift.settings.v1',
  IDB_NAME: 'uplift-question-cache',
  IDB_STORE: 'cache',
  HISTORY_LIMIT: 20,
});

export const CATEGORY_ORDER = ['Geography', 'Science', 'Astronomy', 'Sports', 'World', 'Random'];
export const MIXED = '__MIXED__';
