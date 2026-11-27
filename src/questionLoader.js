// Remote question bank: manifest + category loading, validation, IndexedDB cache, offline fallback.
import { CONFIG } from './config.js';

export class LoaderError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.name = 'LoaderError';
    this.code = code; // NO_DATA | BAD_MANIFEST | NOT_ENOUGH | UNKNOWN_CATEGORY
    Object.assign(this, extra);
  }
}

// ---------- IndexedDB (with in-memory fallback if IDB is unavailable) ----------
const memoryCache = new Map();
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(CONFIG.IDB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(CONFIG.IDB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbPromise;
}

async function cacheGet(key) {
  const db = await openDb();
  if (!db) return memoryCache.get(key) ?? null;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(CONFIG.IDB_STORE).objectStore(CONFIG.IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

async function cachePut(key, value) {
  const db = await openDb();
  if (!db) { memoryCache.set(key, value); return; }
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(CONFIG.IDB_STORE, 'readwrite');
      tx.objectStore(CONFIG.IDB_STORE).put(value, key);
      tx.oncomplete = resolve;
      tx.onerror = resolve;
      tx.onabort = resolve;
    } catch { resolve(); }
  });
}

// ---------- fetching ----------
async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function isAllowedUrl(u) {
  try {
    const url = new URL(u);
    if (url.protocol === 'https:') return true;
    // plain http is accepted only for local development servers
    return url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  } catch { return false; }
}

// ---------- validation ----------
export function validateManifest(obj, baseUrl = CONFIG.MANIFEST_URL) {
  if (!obj || typeof obj !== 'object' || typeof obj.version !== 'string' ||
      !obj.categories || typeof obj.categories !== 'object' || Array.isArray(obj.categories)) {
    throw new LoaderError('BAD_MANIFEST', 'Manifest has an unsupported structure.');
  }
  const categories = {};
  for (const [name, url] of Object.entries(obj.categories)) {
    if (typeof url !== 'string' || !name.trim()) { console.warn(`[uplift] manifest: skipping category "${name}" (bad URL)`); continue; }
    let abs;
    try { abs = new URL(url, baseUrl).href; } catch { console.warn(`[uplift] manifest: skipping "${name}" (unparseable URL)`); continue; }
    if (!isAllowedUrl(abs)) { console.warn(`[uplift] manifest: skipping "${name}" (URL must be HTTPS)`); continue; }
    categories[name.trim()] = abs;
  }
  if (!Object.keys(categories).length) throw new LoaderError('BAD_MANIFEST', 'Manifest lists no usable categories.');
  return { version: obj.version, categories };
}

/** Returns only valid questions; invalid ones are dropped with a developer warning. */
export function validateQuestions(arr, fallbackCategory = '') {
  if (!Array.isArray(arr)) {
    console.warn(`[uplift] "${fallbackCategory}": JSON root is not an array - ignored`);
    return [];
  }
  const out = [];
  const problems = [];
  arr.forEach((q, i) => {
    if (!q || typeof q !== 'object') return problems.push(`#${i}: not an object`);
    if (typeof q.question !== 'string' || !q.question.trim()) return problems.push(`#${i}: empty question text`);
    if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) return problems.push(`#${i}: answer is not a finite JSON number`);
    if (q.answer <= 0) return problems.push(`#${i}: answer must be > 0 in V1.0 (percentage scoring)`);
    out.push({
      question: q.question.trim(),
      answer: q.answer,
      unit: typeof q.unit === 'string' ? q.unit : '',
      category: typeof q.category === 'string' && q.category ? q.category : fallbackCategory,
      // optional short name, used by "sort it" questions
      label: typeof q.label === 'string' && q.label.trim() ? q.label.trim() : '',
    });
  });
  if (problems.length) console.warn(`[uplift] "${fallbackCategory}": discarded ${problems.length} invalid question(s):\n  ` + problems.join('\n  '));
  return out;
}

// ---------- manifest ----------
let manifest = null; // { version, categories, source }

export function getLoadedManifest() { return manifest; }

/** Network first, cache fallback. Throws NO_DATA if neither is available. */
export async function loadManifest() {
  try {
    const m = validateManifest(await fetchJson(CONFIG.MANIFEST_URL));
    await cachePut('manifest', { ...m, downloadedAt: Date.now() });
    manifest = { ...m, source: 'network' };
    return manifest;
  } catch (err) {
    console.warn('[uplift] manifest fetch failed, trying cache:', err?.message || err);
    const cached = await cacheGet('manifest');
    if (cached) {
      try {
        const m = validateManifest(cached, CONFIG.MANIFEST_URL);
        manifest = { ...m, source: 'cache' };
        return manifest;
      } catch { /* fall through */ }
    }
    throw new LoaderError('NO_DATA', 'Question data could not be loaded. Check your internet connection and try again.');
  }
}

// ---------- categories ----------
async function downloadCategory(name, url, version) {
  const questions = validateQuestions(await fetchJson(url), name);
  const entry = { questions, manifestVersion: version, downloadedAt: Date.now() };
  // Only cache data that is actually usable, so a broken upload can't wipe the last good copy.
  if (questions.length) await cachePut(`cat:${name}`, entry);
  else throw new Error(`"${name}" contained no valid questions`);
  return entry;
}

/** Load one category. Uses the cache when it matches the current manifest version; network otherwise. */
export async function loadCategory(name, { force = false } = {}) {
  if (!manifest) await loadManifest();
  const url = manifest.categories[name];
  if (!url) throw new LoaderError('UNKNOWN_CATEGORY', `Category "${name}" is not in the question bank manifest.`);
  const cached = await cacheGet(`cat:${name}`);
  if (!force && cached && manifest.source === 'cache') return { ...cached, source: 'cache' };
  if (!force && cached && cached.manifestVersion === manifest.version) return { ...cached, source: 'cache' };
  try {
    return { ...(await downloadCategory(name, url, manifest.version)), source: 'network' };
  } catch (err) {
    console.warn(`[uplift] category "${name}" fetch failed:`, err?.message || err);
    if (cached) return { ...cached, source: 'cache' };
    throw new LoaderError('NO_DATA', `Question data for "${name}" could not be loaded.`);
  }
}

/** Load and merge several categories (Mixed Mode). Failures of single categories are tolerated. */
export async function loadPool(names) {
  const results = await Promise.allSettled(names.map((n) => loadCategory(n)));
  const seen = new Set();
  const questions = [];
  const failed = [];
  const sources = new Set();
  results.forEach((r, i) => {
    if (r.status !== 'fulfilled') { failed.push(names[i]); return; }
    sources.add(r.value.source);
    for (const q of r.value.questions) {
      const key = q.question.trim().toLowerCase();
      if (!seen.has(key)) { seen.add(key); questions.push(q); }
    }
  });
  if (!questions.length) throw new LoaderError('NO_DATA', 'Question data could not be loaded.');
  return { questions, failed, usedCache: sources.has('cache') && !sources.has('network') };
}

/** Pick `n` unique questions (Fisher-Yates). Throws NOT_ENOUGH if the pool is too small. */
export function selectQuestions(pool, n = CONFIG.QUESTIONS_PER_ROUND) {
  const seen = new Set();
  const unique = [];
  for (const q of pool) {
    const key = q.question.trim().toLowerCase();
    if (!seen.has(key)) { seen.add(key); unique.push(q); }
  }
  if (unique.length < n) {
    throw new LoaderError('NOT_ENOUGH', `Only ${unique.length} valid question${unique.length === 1 ? '' : 's'} available; ${n} are needed for a round.`, { available: unique.length, needed: n });
  }
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  return unique.slice(0, n);
}

/** Re-download the manifest and every category. Never touches a round that is already running (its questions are copied at start). */
export async function checkForUpdates() {
  let before = manifest?.version ?? (await cacheGet('manifest'))?.version ?? null;
  let m;
  try { m = await loadManifest(); } catch (e) { return { ok: false, offline: true, message: 'Could not reach the question bank. Cached questions are still available.' }; }
  let refreshed = 0;
  const failures = [];
  await Promise.all(Object.entries(m.categories).map(async ([name, url]) => {
    try { await downloadCategory(name, url, m.version); refreshed++; } catch (e) { failures.push(name); }
  }));
  return { ok: failures.length === 0, offline: false, version: m.version, previous: before, refreshed, failures, changed: before !== m.version };
}

export async function getCacheInfo() {
  const m = await cacheGet('manifest');
  return m ? { version: m.version, downloadedAt: m.downloadedAt } : null;
}
