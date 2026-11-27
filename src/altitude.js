import { CONFIG } from './config.js';
import { formatNumber } from './scoring.js';

/** 1 point = 200 m. No bonuses, no multipliers. */
export function altitudeFromScore(score) {
  return score * CONFIG.METERS_PER_POINT;
}

/** Altitude is ALWAYS derived from the list of scores, never tracked separately. */
export function cumulativeAltitude(scores) {
  return scores.reduce((sum, s) => sum + altitudeFromScore(s), 0);
}

/** Meters below the Karman line (100 km), kilometers from there up. */
export function formatAltitude(meters) {
  const m = Math.round(meters);
  if (m < 100000) return `${formatNumber(m, 0)} m`;
  return `${formatNumber(m / 1000, 1)} km`;
}

export function formatGain(meters) {
  return `+${formatAltitude(meters)}`;
}

export const ZONES = [
  { id: 'earth', name: 'EARTH', fromKm: 0, toKm: 10 },
  { id: 'sky', name: 'SKY', fromKm: 10, toKm: 50 },
  { id: 'upper', name: 'UPPER ATMOSPHERE', fromKm: 50, toKm: 85 },
  { id: 'edge', name: 'SPACE EDGE', fromKm: 85, toKm: 100 },
  { id: 'space', name: 'OUTER SPACE', fromKm: 100, toKm: Infinity },
];

// Zone labels for worlds without an Earth-like atmosphere.
const OTHER_NAMES = ['SURFACE', 'LOW ALTITUDE', 'HIGH ALTITUDE', 'ORBIT', 'DEEP SPACE'];

export function zoneForAltitude(meters, mapId = 'earth') {
  const km = meters / 1000;
  const i = Math.max(0, ZONES.findIndex((z) => km >= z.fromKm && km < z.toKm));
  const zone = ZONES[km >= 100 ? ZONES.length - 1 : i];
  return mapId === 'earth' ? zone : { ...zone, name: OTHER_NAMES[ZONES.indexOf(zone)] };
}

/** Titles tuned for the 0-140 km V1 range. Thresholds in km. */
export const TITLES = [
  { minKm: 120, title: 'Beyond Earth' },
  { minKm: 100, title: 'Space Explorer' },
  { minKm: 85, title: 'Atmosphere Breaker' },
  { minKm: 50, title: 'Sky Voyager' },
  { minKm: 10, title: 'Cloud Traveler' },
  { minKm: 0, title: 'Ground Explorer' },
];

export function titleForAltitude(meters) {
  const km = meters / 1000;
  return TITLES.find((t) => km >= t.minKm).title;
}
