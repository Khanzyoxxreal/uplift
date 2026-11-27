// Playable worlds. A world unlocks once the player's best altitude ever reaches `requiredM`.
// >>> Change the unlock thresholds here (meters). 80,000 m = four 100-point answers. <<<
export const MAPS = [
  { id: 'earth', name: 'EARTH', blurb: 'Home planet. Blue skies, clouds, and the way up.', requiredM: 0 },
  { id: 'moon', name: 'THE MOON', blurb: 'No air. Black sky from the very first meter.', requiredM: 80000 },
  { id: 'mars', name: 'MARS', blurb: 'Red dust and a thin, rusty sky.', requiredM: 100000 },
  { id: 'europa', name: 'EUROPA', blurb: 'Icy moon of Jupiter. A giant planet fills the sky.', requiredM: 120000 },
];

export const getMap = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
export const isUnlocked = (map, bestAltitude) => bestAltitude >= map.requiredM;

/** Worlds whose requirement was crossed by this game (previous best < required <= new best). */
export function newlyUnlocked(prevBest, newBest) {
  return MAPS.filter((m) => m.requiredM > 0 && prevBest < m.requiredM && newBest >= m.requiredM);
}
