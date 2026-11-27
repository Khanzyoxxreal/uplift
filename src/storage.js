import { CONFIG } from './config.js';

const DEFAULT_SETTINGS = Object.freeze({
  sfx: true,
  music: true,
  volume: 0.7,
  quality: 'high', // low | medium | high
  reducedMotion: false,
  language: 'en',
  difficulty: 'normal', // easy | normal | hard
});

const DEFAULT_STATS = Object.freeze({
  gamesPlayed: 0,
  highScore: 0,
  highAltitude: 0,
  totalScore: 0, // sum of all game scores -> average score
  bestAverageAccuracy: 0,
  totalQuestionsAnswered: 0,
  perfectPredictions: 0, // 100-point answers
  history: [],
});

function safeGet(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function safeSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

export function loadSettings() {
  const raw = safeGet(CONFIG.LS_SETTINGS_KEY);
  const s = { ...DEFAULT_SETTINGS };
  if (raw && typeof raw === 'object') {
    if (typeof raw.sfx === 'boolean') s.sfx = raw.sfx;
    if (typeof raw.music === 'boolean') s.music = raw.music;
    if (Number.isFinite(raw.volume)) s.volume = Math.min(1, Math.max(0, raw.volume));
    if (['low', 'medium', 'high'].includes(raw.quality)) s.quality = raw.quality;
    if (typeof raw.reducedMotion === 'boolean') s.reducedMotion = raw.reducedMotion;
    if (typeof raw.language === 'string') s.language = raw.language;
    if (['easy', 'normal', 'hard'].includes(raw.difficulty)) s.difficulty = raw.difficulty;
  } else if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
    s.reducedMotion = true; // first run: follow the OS preference
  }
  return s;
}
export function saveSettings(settings) { return safeSet(CONFIG.LS_SETTINGS_KEY, settings); }

export function loadStats() {
  const raw = safeGet(CONFIG.LS_STATS_KEY);
  const s = { ...DEFAULT_STATS, history: [] };
  if (raw && typeof raw === 'object') {
    s.gamesPlayed = Math.max(0, Math.floor(num(raw.gamesPlayed)));
    s.highScore = num(raw.highScore);
    s.highAltitude = num(raw.highAltitude);
    s.totalScore = num(raw.totalScore);
    s.bestAverageAccuracy = num(raw.bestAverageAccuracy);
    s.totalQuestionsAnswered = Math.max(0, Math.floor(num(raw.totalQuestionsAnswered)));
    s.perfectPredictions = Math.max(0, Math.floor(num(raw.perfectPredictions)));
    if (Array.isArray(raw.history)) {
      s.history = raw.history
        .filter((h) => h && Number.isFinite(h.score) && Number.isFinite(h.altitude))
        .slice(0, CONFIG.HISTORY_LIMIT);
    }
  }
  return s;
}

export function averageScore(stats) {
  return stats.gamesPlayed ? stats.totalScore / stats.gamesPlayed : 0;
}

/** Record a finished game. `game` = { score, altitude, answered, perfect, averageAccuracy, category, date } */
export function recordGame(game) {
  const s = loadStats();
  s.gamesPlayed += 1;
  s.totalScore += game.score;
  s.highScore = Math.max(s.highScore, game.score);
  s.highAltitude = Math.max(s.highAltitude, game.altitude);
  s.bestAverageAccuracy = Math.max(s.bestAverageAccuracy, game.averageAccuracy);
  s.totalQuestionsAnswered += game.answered;
  s.perfectPredictions += game.perfect;
  s.history = [game, ...s.history].slice(0, CONFIG.HISTORY_LIMIT);
  safeSet(CONFIG.LS_STATS_KEY, s);
  return s;
}

export function resetStats() {
  try { localStorage.removeItem(CONFIG.LS_STATS_KEY); } catch { /* ignore */ }
}
