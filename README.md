# UPLIFT — Guess the number. Reach the stars.

Single-player numerical-estimation game. Type an estimate, get 0–100 points by accuracy, and your pixel-art spacecraft automatically climbs from Earth into outer space (1 point = 200 m, 7 questions = up to 140 km).

Stack: HTML5 · CSS3 · vanilla JS (ES modules) · Vite · LocalStorage (stats/settings) · IndexedDB (question cache). No backend, no accounts, no framework. All art and sound are generated in code (original, no licensed assets).

## 1. Run it locally (Windows / macOS / Linux)

Requires Node.js 18+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build -> dist/
npm run preview    # serve the production build
npm test           # unit tests (scoring, altitude, parsing, validation, bank files)
```

## 2. Create the public question-bank repository

The questions live in a **separate** repo (`uplift-question-bank/`, shipped next to this project). The game never bundles them.

1. On GitHub create a **public** repository named `uplift-question-bank`.
2. Upload the contents of the `uplift-question-bank/` folder (`manifest.json` and `questions/*.json`) to the `main` branch.
3. Open `manifest.json` and replace every `Khanzyoxxreal` with your GitHub username. Commit.
4. Check in a browser that this opens (it may take a minute the first time):
   `https://cdn.jsdelivr.net/gh/YOUR_Khanzyoxxreal/uplift-question-bank@main/manifest.json`

## 3. Point the game at your repository

Edit **one place**: `src/config.js` → `DEFAULT_MANIFEST_URL` — replace `Khanzyoxxreal`.

(For local testing you can instead create `.env.local` with `VITE_MANIFEST_URL=http://localhost:8081/manifest.json`; see `.env.example`.) Manifest URLs may be absolute `https://` URLs or relative to the manifest. Plain `http://` is accepted only for `localhost`.

## 4. Editing questions (no rebuild needed)

Each question has exactly four fields:

```json
{ "question": "What is the height of Mount Everest?", "answer": 8848.86, "unit": "meters", "category": "Geography" }
```

- `answer` must be a JSON **number > 0** (percentage scoring). Invalid records are discarded with a console warning; the game keeps working.
- Vietnamese/Unicode text is fine.
- A category needs **at least 7 valid, unique questions** to be playable.
- To add a category, add a file and list it in `manifest.json`.
- **Bump `version` in `manifest.json` whenever you change questions.** Players re-download a category only when the manifest version differs from their cached copy (or when they press "Check for question updates"). jsDelivr may cache `@main` for up to ~12 h; use a tag/commit (`@v1.0.1`) or purge via `https://purge.jsdelivr.net/gh/USER/uplift-question-bank@main/manifest.json` for instant updates.

## 5. How data loading works

- Startup / category screen: fetch `manifest.json` (validated; cached in IndexedDB with its version + timestamp).
- Choosing a category loads only that category once (Mixed Mode loads all), validates it, caches it, and picks 7 unique questions locally — no network request per question.
- Offline / network failure → last good cached copy is used. No cache and no network → error screen with **Retry**.
- A running round works on its own copy of the 7 questions, so updates never change a game in progress.
- The app shell is a normal static site (hashed assets, HTTP-cacheable). A service worker/PWA was deliberately **not** added in V1.0; the offline guarantee covers question data once the app has loaded.

## 6. Rules implemented

- Accuracy = `max(0, (1 − |guess − answer| / |answer|) × 100)`; Score = `min(100, round(accuracy / 90 × 100))` → ≥ 90% accuracy = 100 points.
- Altitude = Σ scores × 200 m (always recomputed from the score list; no bonuses). Zero score = zero altitude.
- Zones: Earth 0–10 km · Sky 10–50 · Upper atmosphere 50–85 · Space edge 85–100 · Outer space 100+.
- Titles by final altitude: Ground Explorer (<10 km), Cloud Traveler (10–50), Sky Voyager (50–85), Atmosphere Breaker (85–100), Space Explorer (100–120), Beyond Earth (120+).
- Booster count/intensity follow the score (up to all 7 nozzles at ≥ 90 points).
- Input: `.` is the decimal separator; thousands commas are inserted for you. (On keyboards whose decimal key is a comma, that key inserts the decimal point.)
- Timer 25 s: a valid typed value is auto-submitted at zero, otherwise the question is unanswered (0 points).

## 7. Project layout

```
src/main.js            bootstrap + navigation          src/questionLoader.js  manifest, fetch, validation, IndexedDB, selection
src/config.js          THE manifest URL + constants    src/scoring.js         accuracy / score / number parsing
src/game.js            round flow, timer, locking      src/altitude.js        score→altitude, zones, titles
src/animations.js      pixel scene, boosters, parallax src/storage.js         LocalStorage stats & settings
src/ui.js              menu/categories/settings/stats  src/audio.js           synthesized SFX + music (Web Audio)
src/styles/*.css       styling                         tests/unit.test.mjs    unit tests
```

Settings: sound, music, volume, animation quality (Low/Medium/High), reduced motion (defaults to your OS preference), update check, reset stats. Language strings are centralised in `src/i18n.js` for future localisation.

## 8. Known limitations

- Audio is synthesized (simple tones/noise) rather than recorded.
- Only English UI strings exist; question text can be any language.

---

## V1.1 — Worlds & question types

### Worlds (maps)
After pressing **PLAY** you choose a world. Worlds unlock from your **best altitude in a single flight** (stored in LocalStorage, permanent):

| World | Unlock altitude | Equivalent |
|---|---|---|
| Earth | always open | — |
| The Moon | 80 km | 4 perfect answers (4 × 100 pts × 200 m) |
| Mars | 100 km | 5 perfect answers |
| Europa | 120 km | 6 perfect answers |

Edit `src/maps.js` (`requiredM`, in metres) to change thresholds or add worlds; a new world also needs a theme in `THEMES` in `src/animations.js`.
Worlds are cosmetic: the scoring and the 200 m/point rule are identical everywhere.

### Question types
Each round slot picks a type at random (weights in `DEFAULT_WEIGHTS`, `src/questionTypes.js`). All types are generated from the same numeric question bank and are converted to 0–100 points, so a round is still max 700 points = 140 km.

| Type | How it works | Score |
|---|---|---|
| Estimate | type a number | accuracy formula (unchanged) |
| Multiple choice | pick 1 of 4 values | 100 if correct, else 0 |
| Higher / lower | is the answer higher or lower than a reference value? | 100 if correct, else 0 |
| Sort it | order 4 items from smallest to largest | correct pairs / 6 × 100 |

Sort questions need the optional `label` field on bank questions (short item name). They only use items that share a unit with adjacent values at least 1.12× apart; at most 2 per round. If a pool is too small to build one, the slot silently becomes an Estimate question.

### Dev option
`?types=choice,hl,order,estimate` in the URL forces which types can appear (for testing).

---

## V1.2 — Ship energy & difficulty

### Ship energy
Every flight starts with **100% energy**. An answer whose accuracy is **below the difficulty's limit** drains energy — the worse the answer, the bigger the loss:

`drain = round(drainFactor × (15 + 20 × (1 − accuracy / limit)))`

On Normal (limit 70%) a totally wrong answer costs 35%, a near miss ≈ 15%. At **0% energy the engines shut down and the flight ends early** (altitude already reached is kept). Accuracy per type: estimate = the accuracy %, multiple choice / higher-lower = 100 or 0, sort = correct pairs ÷ 6 (4/6 = 67% drains on Normal, 5/6 = 83% does not). A timed-out question counts as 0%.

### Difficulty
Chosen on the "Choose your mission" screen and remembered in LocalStorage. Rules live in `src/difficulty.js`:

| Level | Time / question | Energy limit | Energy drain | Points | Max altitude | Question mix |
|---|---|---|---|---|---|---|
| Easy | 30 s | 60% | ×0.75 | ×0.75 | 105 km | more multiple-choice / higher-lower |
| Normal | 25 s | 70% | ×1 | ×1 | 140 km | default |
| Hard | 20 s | 80% | ×1.4 | ×1.5 | 210 km | more estimates and sorting |

Points are rounded per answer, and altitude is still `points × 200 m`. World unlocks use the real altitude reached, so **Europa (120 km) cannot be unlocked on Easy**.
The history table now includes a LEVEL column; new history entries store `difficulty`.
