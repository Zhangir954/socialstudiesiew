# Testing (Phase E)

Last full run: 15 December 2026, against the Firebase Emulator Suite (Realtime Database + Auth), project `demo-cold-war`, on one Mac. Every suite passed.

| Suite | Command | Result |
|---|---|---|
| Game rules engine (unit tests) | `npm test` | 48 / 48 pass |
| Database security rules | `npm run test:rules` (or `test:rules:running` when the emulators are already up) | 20 / 20 pass |
| Live smoke test (7 devices, every screen) | `npm run smoke:live` | 50 / 50 pass |
| Full game, 1 Host + 3 terminals + 14 players | `npm run test:full` | 34 / 34 pass |
| Full game through a 180 ms round-trip delay | `npm run proxy` then `npm run test:full:slow` | 34 / 34 pass |
| Failure cases (spec list) | `npm run test:failures` | 40 / 40 pass |
| Screenshots of every screen, phone and projector | `npm run build`, `npx vite preview --port 4173`, `node scripts/screenshots.mjs` | 43 / 43, no console errors |

## How to run the live tests

Two terminal windows:

```bash
npm run emulators
```

```bash
npm run dev:emu -- --port 5174
```

Then run any of `npm run smoke:live`, `npm run test:full`, `npm run test:failures`. Add `--headed` after the script name (for example `node scripts/full-game.mjs --headed`) to watch the browsers.

The tests read the database as the emulator's "owner" to check what was written. That works only on the emulator, never on the real project.

## 1. Full game with a whole class (`scripts/full-game.mjs`)

The spec says "17 browser contexts (1 Host, 3 command terminals, 14 players)". 1 + 3 + 14 is 18, so the script opens 18: the Host plus 17 student devices. Latency is measured on the 17 student devices.

Screen sizes: 10 phones at 390 × 844 and 2 small phones at 360 × 740 (both with touch and mobile mode on), one tablet at 820 × 1180, one laptop player, and 3 terminals plus the Host at 1366 × 768.

What the script does, all through the real screens (clicks and typing, no shortcuts):

- The Host creates a room and loads the code words. 14 players join with their personal codes. 3 terminals join with team PINs. The roster shows all 14 online.
- Rounds 1 to 4. Each player types an Investigate answer. In Rounds 2 to 4 all 14 send a Report, and the two moles hide their code word in a sentence. Two players per superpower propose a decision, and all five on the team vote. Two India players propose a broadcast, and the India terminal sends one. When a team holds an Intercepted cable, its terminal uses Expose. Both superpower terminals send Decision Orders. India scores the campaigns and accepts or refuses aid.
- Round 3 tests Jam: the USA uses Voice of America only, and the USSR jams it.
- Round 2 Loyalty hearing: every superpower player votes, and both moles are caught.
- Checks after each round:
  - The Host wrote `results/N`, and the meter, Budgets, Credibility and Development in the database match it.
  - A fresh run of the rules engine on the same inputs gives the same meter.
  - Phones show the same number of result lines.
- Checks across the game:
  - Both moles' Round 2 code words became cables.
  - A caught mole sends no cables in Rounds 3 and 4.
  - The facilitator ticks mole goals, all six debrief steps open, and "Game over" writes the final result with the winner.
- No page errors, no alerts and no permission-denied messages during the whole game.

## 2. Failure cases (`scripts/failure-cases.mjs`)

| Case from the spec | What the test does | Result |
|---|---|---|
| A player refreshes during Investigate, Report and Decide | Types an answer and refreshes in Investigate. Types both Report boxes and refreshes. Submits and refreshes. Half-fills a proposal (media, audience, headline) and refreshes in Decide. | Pass. Same screen every time. All typed text and ticks are kept. The open proposal form reopens. "Report received" stays. |
| A phone goes offline for 30 seconds | `setOffline(true)`. While offline the student sends a proposal. The Host moves to the next phase. After 30 s the phone comes back. | Pass. Offline, the phone keeps the old screen. Back online, it reached the new phase in 41 ms. The proposal sent while offline arrived, and the roster shows the phone online again. |
| The Host refreshes mid-round | Refreshes the Host twice: once during India responds, once just after Results. | Pass. The phase end time is unchanged, and the Host and a phone show the same countdown (150 s / 150 s). Results for Round 2 are identical before and after, and the log has one "Results" line. |
| Two Host tabs | Opens a second Host tab in the same browser. Then tries from another computer with a wrong host key. | Pass. The second tab is read-only: Next is disabled, "Take over" is offered, and a forced click changes nothing. The wrong key is refused. |
| Two teammates submit at the same moment | Three players cast hearing votes at the same instant. Three players send proposals at the same instant. One player sends twice. A player tries to write the team's Decision Order directly. | Pass. All three votes and all three proposals are stored. The second proposal replaces the first (last write wins). The player's write is refused, so only the terminal decides. |
| A command terminal dies | Closes the USA terminal; a teammate's laptop joins as the USA terminal with the PIN and sends the order. Closes the India terminal; the Host enters India's broadcast in Manual mode. The Host also enters the USSR order in Manual mode. | Pass. All three were written. Manual-mode orders are marked "host (manual mode)". |
| A late joiner during Round 3 | A player joins for the first time in Round 3, Decide. | Pass. Lands on "R3 · Decide" with the current Budget and Credibility. |
| Clock skew | Two phones join with their system clocks set 7 min fast and 5 min 13 s slow. | Pass. Host, fast phone and slow phone all show 173 s left. The countdown uses the server's time, not the phone's. |
| Security | From a real student page, tries to read and write the database directly (bypassing the screens). | Pass, all refused: reading another player's `isMole`; listing everyone's secrets; reading the other team's code words, the code keys or the mole scoring; writing another team's decision (player and other team's terminal); changing Credibility, the meter, results, the phase, or `isMole`. A player can still read their own secret. |

The security rules have their own test suite as well (`tests/rules.test.mjs`, 20 tests). One test checks that results, the hearing tally and the final result are write-once: a second write is refused even from the Host.

## 3. Phase-change speed

Measured in `full-game.mjs`. The time runs from the Host's click on "Next phase" until the new phase name is on the screen of each of the 17 student devices. Each page records the moment the label appears with its own high-precision timer, so a wrong system clock does not affect the number.

27 phase changes × 17 devices = 459 measurements per run.

| Network | Min | Median | 95th percentile | Max | Under 1 s? |
|---|---|---|---|---|---|
| Local (same computer) | 10 ms | 29 ms | 51 ms | 99 ms | Yes, all 459 |
| 180 ms round trip added (a slow link, roughly what a school in BC sees to the europe-west1 server in Belgium) | 190 ms | 210 ms | 240 ms | 286 ms | Yes, all 459 |

The delayed run goes through `scripts/delay-proxy.mjs`, which holds every packet for 90 ms in each direction. The raw numbers for each phase are saved to `test-results/latency.json` and `test-results/latency-delay.json`.

### Problem found and fixed

The first delayed run failed: four phase changes took 0.96 to 1.17 s, and one quick double click did nothing. The cause was that the Host sent the end-of-phase work one write at a time and waited for each:

- cables, Expose results, campaigns, results, the hearing and the final result;
- then the new phase;
- then the log line.

Each write cost a full round trip.

Now everything that happens when a phase ends goes into one combined database update with the new phase. It costs one round trip, and either all of it is saved or none of it is. The Next button shows "Working…" until the update is saved, and the log line is written afterwards.

"Written exactly once" no longer relies on the Host's code. The security rules refuse a second write of `results/N`, `hearingResult` or `final`. If the Host ever tried to end a phase twice, the whole second update is refused, so nothing is applied twice.

## 4. Other problems found while testing (fixed)

- A test clicked a line of the Host log instead of the "Manual mode" button, because the log mentions manual mode. This was a test bug, not an app bug; the test now clicks the button itself.
- While a phone is offline, Chrome logs a failed WebSocket, and on reconnection the Firebase SDK triggers a harmless "unload" notice. The test runner now treats these two as expected during the offline test.

## 5. What was not tested

- **The real Firebase project.** Everything ran on the emulator. The real database (europe-west1) needs the API key in `.env.local`, Anonymous sign-in turned on, and the rules deployed. Do one short game with 3 or 4 real phones before the class.
- **Real school Wi-Fi and real phones.** The delay proxy imitates a slow network, but not dropped packets or a Wi-Fi network that blocks WebSockets. If the school network blocks them, Firebase falls back to slower long-polling; this was not tested.
- **Safari and iPhones.** Playwright ran Chromium only, using phone screen sizes. Check one iPhone during the real-phone trial.
- **More than one class at once.** Each room is separate in the database, but only one room was tested at a time.
- **The Firebase free-plan limits** (100 connections at once, 10 GB a month download). One class uses 18 connections, far below the limit.
