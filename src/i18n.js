// Language-ready structure. Add a new dictionary (e.g. `vi`) and it becomes selectable.
const DICTS = {
  en: {
    play: 'PLAY', stats: 'STATISTICS', settings: 'SETTINGS', howto: 'HOW TO PLAY', back: 'BACK',
    tagline: 'GUESS THE NUMBER. REACH THE STARS.',
    ok: 'OK', next: 'NEXT QUESTION', seeResults: 'SEE RESULTS',
  },
};
let current = 'en';
export function setLanguage(lang) { if (DICTS[lang]) current = lang; }
export function availableLanguages() { return Object.keys(DICTS); }
export function t(key) { return DICTS[current]?.[key] ?? DICTS.en[key] ?? key; }
