# Cold War Media Game

A classroom game for 20th Century World History 12 (British Columbia), on the question **"How did media influence the Cold War in different countries?"**

14 students in three teams (USA 5, USSR 5, India 4) play four rounds over two 50-minute classes: Sputnik, the U-2 incident, the Berlin Wall, and the Cuban Missile Crisis with the Sino-Indian War. Three facilitators run it from a Host computer on the projector.

The site is static: plain HTML, CSS and JavaScript modules, built with Vite. It is hosted on GitHub Pages. Live game state is kept in a Firebase Realtime Database, and students sign in with Firebase Anonymous Auth. There is no server code.

| Document | For |
|---|---|
| `QUICK_START.md` | Students: one page on how to join and play |
| `FACILITATOR_GUIDE.md` | The three facilitators: roles and a minute-by-minute script for both days |
| `SETUP_AND_RESET.md` | A teacher running the game with another class |
| `TESTING.md` | What was tested and the results |
| `SOURCES.md` | Every source used (copy into the bibliography by hand) |
| `HISTORY_CHECKS.md` | History items still marked [VERIFY] |
| `MEDIA_TODO.md` | Media that could not be downloaded |

## Folders

| Path | What is in it |
|---|---|
| `src/` | The app. `src/rules.js` is the game's scoring engine. `src/views/` holds the screens. `src/net/` holds the Firebase code. |
| `content/` | All game text and numbers as JSON. `content/rules.json` holds every game number; edit it to rebalance the game. |
| `media/` | Archival images, audio, video and transcripts. Each item is cited in its round file and in `SOURCES.md`. |
| `private/` | `codewords.json`: the plain code words. `held-media/`: three archive files whose rights do not allow a public site (see `MEDIA_TODO.md`). **Never commit or publish this folder.** It is in `.gitignore`. |
| `scripts/` | Rules generator, test scripts, screenshot script. |
| `tests/` | Unit tests (scoring engine) and security-rules tests. |
| `database.rules.json` | Firebase security rules. **Generated**: edit `scripts/build-rules.mjs`, then run `npm run rules`. |

## Run it on your computer

You need Node.js 22 or newer. For the database emulator you also need the Firebase CLI (`npm install -g firebase-tools`) and Java.

```bash
npm install
```

### Look at the screens without a database (demo mode)

```bash
npm run dev
```

Open http://localhost:5173/ and click "Demo screens" under the join form. It shows the views with sample game state, and nothing is saved.

### Play a real game on your computer (Firebase emulator)

This runs a complete fake Firebase on your computer, so you can test without touching the real project. Use two terminal windows.

```bash
npm run emulators
```

```bash
npm run dev:emu
```

Open http://localhost:5173/#/join, choose Host, then Create game. To join from other devices on the same Wi-Fi, use the Network address that Vite prints.

On Windows, `npm run dev:emu` does not work, because it uses Mac/Linux syntax. Run `npm run dev` instead and open http://localhost:5173/?emu#/join; the `?emu` makes the page use the emulator.

### Play against the real Firebase project

Copy `.env.example` to `.env.local`. Put the apiKey from the Firebase console (Project settings, Your apps) after `VITE_FIREBASE_API_KEY=`. Then run:

```bash
npm run dev
```

`.env.local` is in `.gitignore`. Do not commit it.

## Tests

| Command | What it does | Needs the emulators running? |
|---|---|---|
| `npm test` | Scoring engine unit tests | No |
| `npm run test:rules` | Security rules tests (starts and stops the emulators itself) | No: stop them first |
| `npm run smoke:live` | 7 devices through every screen | Yes, plus `npm run dev:emu -- --port 5174` |
| `npm run test:full` | A full game with 18 browsers, timing every phase change | Yes, plus `npm run dev:emu -- --port 5174` |
| `npm run test:failures` | Refresh, offline, two Hosts, dead terminal, clock skew, security | Yes, plus `npm run dev:emu -- --port 5174` |

`TESTING.md` has the results.

## Deploy

The website and the database rules are deployed separately.

### One-time Firebase setup (project `cold-war-media-game`)

1. In the Firebase console, open Build, then Realtime Database, then Create database. Choose the location **europe-west1 (Belgium)**, because the app's config points there. Start in locked mode; the next step replaces the rules.
2. Open Build, then Authentication, then Sign-in method. Turn on **Anonymous**.
3. On your computer, deploy the security rules:

```bash
npm install -g firebase-tools
```

```bash
firebase login
```

```bash
npm run rules
```

```bash
firebase deploy --only database
```

`.firebaserc` already names the project. Run the last two commands again whenever you change `scripts/build-rules.mjs`.

### One-time GitHub setup

1. On GitHub, open the repository's Settings, then Pages. Set Source to **GitHub Actions**.
2. Open Settings, then Secrets and variables, then Actions, then New repository secret. Use the name `VITE_FIREBASE_API_KEY` and paste the apiKey as the value.

### Every deploy

Push to `main`. The workflow `.github/workflows/pages.yml` then:

1. installs the dependencies;
2. runs the scoring tests;
3. checks that the API key secret exists;
4. builds the site;
5. checks that no code-words or `.env` file ended up in the build;
6. publishes `dist/` to GitHub Pages.

The site appears at `https://<github-user>.github.io/<repository-name>/`. The Actions tab shows progress, and you can also start a run there by hand.

The Firebase apiKey is not a password: every visitor's browser receives it. The security rules in `database.rules.json` protect the game. Keep it out of the repository anyway, so that it is easy to change.

If students cannot sign in on the published site, open Authentication, then Settings, then Authorized domains in the Firebase console, and add `<github-user>.github.io`.

## Changing the game

- **Numbers** (costs, phase minutes, win conditions): edit `content/rules.json`, then run `npm test`.
- **Round content** (archive items, classified files, news flashes): edit `content/rounds/roundN.json`. Every excerpt must keep its citation, and the [VERIFY] tags must stay until checked.
- **Code words**: each round file stores only the SHA-256 hash of its code word. If you change a word in `private/codewords.json`, update its `sha256` there and the `codeWordHash` in the round file. If the hash and the word do not match, the Host log says so and no cable is sent.
- **Look and feel**: everything is in `src/styles/`. The retro window style comes from 98.css.
