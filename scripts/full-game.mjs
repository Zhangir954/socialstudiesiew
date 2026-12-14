// Phase E: a full class plays a whole game automatically.
// 1 Host + 3 command terminals + 14 players = 18 browser contexts (the spec says 17; it lists
// 1 + 3 + 14). Every phase change is timed on the 17 devices that are not the Host.
//
// Needs: npm run emulators   and   npm run dev:emu -- --port 5174
// Run:   node scripts/full-game.mjs [--delay 9001] [--headed]
//   --delay 9001  connects through scripts/delay-proxy.mjs (Wi-Fi/Internet round-trip times)
import { writeFileSync, mkdirSync } from 'node:fs';
import { readFileSync } from 'node:fs';
import { Driver, PHONE, SMALL_PHONE, TABLET, LAPTOP, stats, dbGet } from './lib/driver.mjs';
import { scoreRound } from '../src/rules.js';

const args = process.argv.slice(2);
const emudb = args.includes('--delay') ? args[args.indexOf('--delay') + 1] : null;
const T = new Driver({ emudb, headless: !args.includes('--headed') });
const rules = JSON.parse(readFileSync(new URL('../content/rules.json', import.meta.url), 'utf8'));
await T.launch();
const started = Date.now();

// ---------- set up ----------
await T.createGame();
T.ok(/^[A-Z]{4}$/.test(T.room), `Room ${T.room} created${emudb ? ` (through the delay proxy on :${emudb})` : ''}`);
await T.hostPage.click('text=Setup and codes');
await T.hostPage.setInputFiles('.setup-win input[type=file]', 'private/codewords.json');
await T.hostPage.waitForTimeout(1500);
await T.hostPage.keyboard.press('Escape');
await T.refresh();
const words = (team, n) => T.g.codeWords?.[team]?.[n];
T.ok(words('usa', 2) && words('ussr', 4), 'Code words loaded');

const usaMole = T.mole('usa');
const ussrMole = T.mole('ussr');

// Mixed screen sizes: most phones, two small phones, one tablet, one laptop.
const sizes = { 'USA-2': SMALL_PHONE, 'USSR-3': SMALL_PHONE, 'INDIA-2': TABLET, 'USSR-5': LAPTOP };
const players = {};
const allCodes = [...T.codes('usa'), ...T.codes('ussr'), ...T.codes('india')];
await Promise.all(allCodes.map(async (code) => { players[code] = await T.joinPlayer(code, sizes[code] || PHONE); }));
const terms = {};
for (const team of ['usa', 'ussr', 'india']) terms[team] = await T.joinTerminal(team);
T.devices = [...Object.values(players), ...Object.values(terms)];
T.ok(T.devices.length === 17, `${T.devices.length} devices joined (14 players, 3 terminals) plus the Host`);
await T.refresh();
T.ok(Object.values(T.g.players).every((p) => p.uid && p.connected), 'All 14 players show online on the roster');
const latency = [];
const step = async (label) => { const r = await T.next(label); latency.push(r); return r; };

// ---------- the game ----------
// Budgets (start 10): USA 10 − 2 + 3 (Sputnik) = 11, − 5 = 6, − 3 = 3, − 2 = 1.
//                     USSR 10 − 2 = 8, − 2 = 6, − 4 = 2, − 2 = 0. Every order stays within Budget.
// Round 3 tests Jam: the USA uses Voice of America only, the USSR jams it.
const plan = {
  1: { usa: { media: ['newspaper'], audience: 'india', technique: 'hero', truth: 'truth' },
       ussr: { media: ['pravda'], audience: 'india', technique: 'bandwagon', truth: 'spin' } },
  2: { usa: { media: ['poster'], audience: 'india', technique: 'enemy', truth: 'spin', aid: true },
       ussr: { media: ['radiomoscow'], audience: 'enemy', technique: 'fear', truth: 'lie' } },
  3: { usa: { media: ['voa'], audience: 'india', technique: 'hero', truth: 'truth' },
       ussr: { media: ['jam', 'pravda'], audience: 'india', technique: 'enemy', truth: 'spin' } },
  4: { usa: { media: ['newspaper'], audience: 'india', technique: 'bandwagon', truth: 'lie' },
       ussr: { media: ['poster'], audience: 'home', technique: 'hero', truth: 'truth' } },
};
const indiaPlan = { 1: { usa: 1, ussr: 2, accept: [] }, 2: { usa: 2, ussr: 0, accept: ['usa'] }, 3: { usa: 0, ussr: 1, accept: [] }, 4: { usa: 2, ussr: 1, accept: [] } };

await step('Opening briefing');
for (let n = 1; n <= 4; n++) {
  const tutorial = n === 1;
  await step('News flash');
  await step('Investigate');
  // Everyone answers the analysis question (kept as a draft until Report).
  await Promise.all(Object.values(players).map((d) => d.p.fill('textarea[aria-label="Your answer"]', `${d.code} thinks the media in round ${n} aimed at India.`).catch(() => {})));

  if (!tutorial) {
    await step('Report');
    await Promise.all(Object.values(players).map(async (d) => {
      const isMole = d.code === usaMole || d.code === ussrMole;
      const caught = isMole && T.g.hearing?.[d.team]?.correct && T.g.hearing[d.team].accused === d.code;
      const report = isMole ? `Nothing unusual. ${words(d.team, n)}` : `I suspect ${T.codes(d.team).find((c) => c !== d.code)}`;
      await d.p.fill('textarea[aria-label="Report"]', d.team === 'india' ? 'India has no mole.' : report);
      await d.p.click('text=Submit report');
      return caught;
    }));
    await T.hostPage.waitForTimeout(1000);
    await T.refresh();
    const nAnswers = Object.keys(T.g.answers?.[n] || {}).length;
    T.ok(nAnswers === 14, `Round ${n}: all 14 reports in (${nAnswers})`);
  }

  await step('Decide');
  // Superpower players: the first two propose, everyone votes for the first proposal.
  for (const team of ['usa', 'ussr']) {
    const codes = T.codes(team);
    for (const code of codes.slice(0, 2)) {
      const d = players[code];
      await d.p.click('.eyes-up button:has-text("Propose a decision")');
      await T.fillDecision(d.p, { ...plan[n][team], headline: `${code} idea R${n}` }, `${team}-p`);
    }
    await T.hostPage.waitForTimeout(600);
    await Promise.all(codes.map(async (code) => {
      const d = players[code];
      await d.p.click('.eyes-up button:has-text("Vote")');
      await d.p.click(`.vote-btn:has-text("${codes[0]}")`);
    }));
  }
  // India players propose a broadcast; the India terminal sends one.
  for (const code of T.codes('india').slice(0, 2)) {
    const d = players[code];
    await d.p.click('.eyes-up button:has-text("Propose a broadcast")');
    await d.p.locator('form.india-form input[name="btech-p"][value="bandwagon"]').check();
    await d.p.fill('form.india-form textarea', `${code}: India will take help from both sides.`);
    await d.p.click('form.india-form button[type=submit]');
  }
  await T.openIcon(terms.india, 'India Desk');
  await terms.india.p.locator('form.india-form input[name="btech-t"][value="hero"]').check();
  await terms.india.p.fill('form.india-form textarea', `All India Radio, round ${n}: India stays non-aligned.`);
  await terms.india.p.click('form.india-form button[type=submit]');

  // Expose: when a team holds a cable from this round, it uses it.
  await T.refresh();
  for (const team of ['usa', 'ussr']) {
    const cable = T.g.cables?.[team]?.[n];
    if (cable?.codeWord) {
      await T.openIcon(terms[team], 'Expose');
      await terms[team].p.fill('form.expose input', cable.codeWord);
      await terms[team].p.click('form.expose button[type=submit]');
    }
  }
  for (const team of ['usa', 'ussr']) await T.terminalDecision(terms[team], { ...plan[n][team], headline: `${team.toUpperCase()} headline R${n}` });
  await T.hostPage.waitForTimeout(800);
  await T.refresh();
  const props = T.g.proposals?.[n] || {};
  T.ok(Object.keys(props.usa || {}).length === 5 && Object.keys(props.ussr || {}).length === 5 && Object.keys(props.india || {}).length === 2,
    `Round ${n}: proposals and votes from every superpower player (USA ${Object.keys(props.usa || {}).length}, USSR ${Object.keys(props.ussr || {}).length}, India ${Object.keys(props.india || {}).length})`);
  T.ok(T.g.decisions?.[n]?.usa && T.g.decisions?.[n]?.ussr && T.g.india?.[n]?.broadcast, `Round ${n}: both Decision Orders and India's broadcast written`);
  const before = { meter: T.g.meter, teams: T.g.teams };

  await step('India responds');
  const ip = indiaPlan[n];
  await T.openIcon(terms.india, 'India Desk');
  await terms.india.p.locator(`form.india-form input[name="scoreUsa-t"][value="${ip.usa}"]`).check();
  await terms.india.p.locator(`form.india-form input[name="scoreUssr-t"][value="${ip.ussr}"]`).check();
  await terms.india.p.click('form.india-form .tabs [data-id=aid]');
  for (const t of ip.accept) await terms.india.p.locator('form.india-form .aid-offer').nth(t === 'usa' ? 0 : 1).locator('input[type=checkbox]').check();
  await terms.india.p.click('form.india-form button[type=submit]');
  await T.hostPage.waitForTimeout(800);

  await step('Results');
  T.ok(T.g.round === n || (await T.refresh()).round === n, `Database is in Round ${n}`);
  await T.refresh();
  const res = T.g.results?.[n];
  // The Host wrote results/N from the database inputs; recompute from the same inputs.
  const again = scoreRound(before, { round: n, decisions: T.g.decisions[n], india: T.g.india[n], exposes: T.g.exposes?.[n] || {} }, rules);
  T.ok(res && res.after.meter === T.g.meter && res.after.meter === again.after.meter
    && res.after.teams.usa.budget === T.g.teams.usa.budget && res.after.teams.ussr.credibility === T.g.teams.ussr.credibility,
    `Round ${n} results written once and applied: meter ${res?.before.meter} → ${T.g.meter}, budgets ${T.g.teams.usa.budget}/${T.g.teams.ussr.budget}, Credibility ${T.g.teams.usa.credibility}/${T.g.teams.ussr.credibility}, Development ${T.g.teams.india.development}`);
  const phoneLines = await players['USA-1'].p.locator('.result-lines li').count();
  T.ok(phoneLines === res?.lines.length, `Round ${n}: phones show the ${res?.lines.length} result lines`);

  if (n === 2) {
    await step('Loyalty hearing');
    // Every superpower player votes for the real mole, except the mole (votes for a teammate).
    await Promise.all(['usa', 'ussr'].flatMap((team) => T.codes(team).map(async (code) => {
      const d = players[code];
      const m = team === 'usa' ? usaMole : ussrMole;
      const accuse = code === m ? T.codes(team).find((c) => c !== code) : m;
      await d.p.locator(`input[name=accuse][value="${accuse}"]`).check();
      await d.p.click('text=Cast vote');
    })));
    await T.hostPage.waitForTimeout(1000);
  }
  await T.refresh();
}

await T.refresh();
T.ok(T.g.hearing?.usa?.accused === usaMole && T.g.hearing.usa.correct === true && T.g.hearing?.ussr?.accused === ussrMole,
  `Hearing: both teams caught their mole (${usaMole}, ${ussrMole})`);
T.ok(!T.g.cables?.ussr?.[3] && !T.g.cables?.usa?.[3] && !T.g.cables?.ussr?.[4] && !T.g.cables?.usa?.[4], 'Caught moles sent no cables in Rounds 3 and 4');
T.ok(!!T.g.cables?.ussr?.[2] && !!T.g.cables?.usa?.[2], 'Round 2: both moles passed their code words (two cables)');

// ---------- debrief ----------
await T.hostPage.click('text=Mole scoring');
for (const box of await T.hostPage.locator('dialog fieldset input[type=checkbox]').all()) await box.check();
await T.hostPage.waitForTimeout(600);
await T.hostPage.keyboard.press('Escape');
const deb = await T.next('Debrief');
latency.push(deb);
await T.hostPage.waitForSelector('main.debrief');
for (const s of ['2. The moles', '3. Mole points and winner', '4. Every secret', '5. The Turkey deal', '6. Discussion']) {
  await T.hostPage.click(`button.step:has-text("${s}")`);
  await T.hostPage.waitForTimeout(150);
}
const winText = await T.hostPage.textContent('main.debrief');
await T.hostPage.click('text=◀ Back to Host');
await T.hostPage.waitForSelector('.next-btn');
latency.push(await T.next('Game over'));
await T.refresh();
T.ok(T.g.phase === 'ended' && !!T.g.final, `Game ended. Final: ${T.g.final?.lines?.slice(-3).join(' ')}`);
T.ok(winText.length > 0, 'Debrief steps all render');

// ---------- latency ----------
const all = latency.flatMap((r) => r.times.map((x) => x.ms));
const s = stats(all);
console.log(`\nPhase-change latency, Host click → label on screen, ${latency.length} phase changes × ${T.devices.length} devices:`);
for (const r of latency) {
  const st = stats(r.times.map((x) => x.ms));
  console.log(`  ${r.label.padEnd(22)} median ${String(st.median).padStart(4)} ms   max ${String(st.max).padStart(4)} ms`);
}
console.log(`  ALL: n=${s.n} min ${s.min} ms, median ${s.median} ms, p95 ${s.p95} ms, max ${s.max} ms`);
T.ok(s.max < 1000, `Every phase change reached all ${T.devices.length} devices in under 1 second (max ${s.max} ms)`);
mkdirSync('test-results', { recursive: true });
writeFileSync(`test-results/latency${emudb ? '-delay' : ''}.json`, JSON.stringify({ when: new Date().toISOString(), proxy: emudb, summary: s, phases: latency }, null, 2));
console.log(`Full game took ${Math.round((Date.now() - started) / 1000)} s.`);

const failed = T.summary();
await T.closeAll();
process.exit(failed ? 1 : 0);
