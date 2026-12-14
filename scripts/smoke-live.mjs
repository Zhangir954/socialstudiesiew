// Phase C smoke test: real browsers against the Firebase emulators.
// Needs: npm run emulators   and   VITE_USE_EMULATOR=1 npx vite --port 5174
// Run:   node scripts/smoke-live.mjs [baseUrl]
// Covers: create game, join with personal codes and a PIN, presence, phase sync (timed),
// Decision Order, India response, results written once (also after a Host refresh),
// code words -> Report -> Intercepted cable, Expose, hearing, and host lock (2nd tab read-only).
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:5174/';
const DB = 'http://127.0.0.1:9000';
const NS = 'demo-cold-war-default-rtdb'; // the namespace the emulator loads database.rules.json into
const owner = { Authorization: 'Bearer owner' }; // emulator only: bypasses rules for checking
const dbGet = async (path) => (await fetch(`${DB}/${path}.json?ns=${NS}`, { headers: owner })).json();

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch();
const errors = [];
const denied = []; // expected only where the test tries something forbidden
async function ctx(name, viewport = { width: 390, height: 844 }) {
  const c = await browser.newContext({ viewport });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('dialog', (d) => { if (d.type() === 'alert') { errors.push(`${name}: alert "${d.message()}"`); console.log(`  ALERT on ${name}: ${d.message()}`); } d.dismiss().catch(() => {}); });
  p.on('console', (m) => {
    const t = m.text();
    if (/permission_denied/i.test(t)) denied.push(`${name}: ${t.replace(/^.*?(set|update|listen)/, '$1').slice(0, 120)}`);
    else if (m.type() === 'error' && !/Failed to load resource/i.test(t)) errors.push(`${name}: ${t}`);
  });
  return { c, p, name };
}

// ---------- Host creates a game ----------
const host = await ctx('host', { width: 1366, height: 768 });
await host.p.goto(BASE + '#/join');
await host.p.click('button[data-mode=host]');
await host.p.click('button[type=submit]');
await host.p.waitForSelector('.host .room-code', { timeout: 20000 });
const room = (await host.p.textContent('.room-code')).trim();
ok(/^[A-Z]{4}$/.test(room), `Host created room ${room}`);
let g = await dbGet(`games/${room}`);
ok(Object.keys(g.players).length === 14, '14 personal codes generated');
const key = (code) => Object.keys(g.keys[code])[0];
const pin = (t) => Object.keys(g.pins[t])[0];
const mole = (t) => Object.keys(g.secrets).find((c) => c.startsWith(t.toUpperCase() + '-') && g.secrets[c].isMole);
const usaMole = mole('usa');
const loyal = usaMole === 'USA-1' ? 'USA-2' : 'USA-1';
const ussrMole = mole('ussr');
// The late joiner (Round 3) is the USSR mole unless USSR-1 already is; the presence test uses another code.
const lateCode = ussrMole === 'USSR-1' ? 'USSR-3' : ussrMole;
const extraCode = ['USSR-5', 'USSR-4', 'USSR-3', 'USSR-2'].find((c) => c !== ussrMole && c !== lateCode);
// Hearing voter on the USSR team (a phone cannot vote for itself).
const voterCode = ussrMole === 'USSR-1' ? ['USSR-2', 'USSR-4', 'USSR-5'].find((c) => c !== lateCode && c !== extraCode) : 'USSR-1';

// Setup: change the USSR mole's first sabotage goal with the picker
await host.p.click('text=Setup and codes');
const ussrGoals = g.secrets[ussrMole].goals;
const newGoal = ['lie', 'film2', 'wrongAudience', 'enemyR3'].find((x) => !ussrGoals.includes(x));
await host.p.selectOption(`select[aria-label="${ussrMole} goal 1"]`, newGoal);
await host.p.waitForTimeout(800);
await host.p.keyboard.press('Escape');
g = await dbGet(`games/${room}`);
ok(g.secrets[ussrMole].goals[0] === newGoal && g.secrets[ussrMole].goals[1] === ussrGoals[1], `Setup goal picker changed the USSR mole's goal 1 to ${newGoal}`);

// ---------- Players and terminals join ----------
async function joinPlayer(code) {
  const x = await ctx(code);
  await x.p.goto(BASE + `#/join?room=${room}`);
  await x.p.fill('#personal', `${code}-${key(code)}`);
  await x.p.click('button[type=submit]');
  await x.p.waitForSelector('main.play', { timeout: 20000 });
  return x;
}
async function joinTerminal(team) {
  const x = await ctx(`term-${team}`, { width: 1366, height: 768 });
  await x.p.goto(BASE + `#/join?room=${room}`);
  await x.p.click('button[data-mode=terminal]');
  await x.p.selectOption('#team', team);
  await x.p.fill('#pin', pin(team));
  await x.p.click('button[type=submit]');
  await x.p.waitForSelector('main.desktop', { timeout: 20000 });
  return x;
}

const wrong = await ctx('wrong-key');
await wrong.p.goto(BASE + `#/join?room=${room}`);
await wrong.p.fill('#personal', 'USA-1-ZZZ');
await wrong.p.click('button[type=submit]');
await wrong.p.waitForFunction(() => document.querySelector('.error')?.textContent.length > 0 || document.querySelector('main.play'), null, { timeout: 15000 }).catch(() => {});
console.log('  wrong-key message:', await wrong.p.textContent('.error').catch(() => '(none)'));
ok(await wrong.p.isVisible('.join-window') && (await wrong.p.textContent('.error')).length > 0, 'Wrong personal-code key is refused');
await wrong.c.close();

const pLoyal = await joinPlayer(loyal);
const pMole = await joinPlayer(usaMole);
const pUssr = await joinPlayer('USSR-1');
const pIndia = await joinPlayer('INDIA-1');
const tUsa = await joinTerminal('usa');
const tUssr = await joinTerminal('ussr');
const tIndia = await joinTerminal('india');
g = await dbGet(`games/${room}`);
ok(g.players[loyal].connected === true && !!g.players[loyal].uid, 'Presence: joined player shows connected');
ok(g.terminals.usa?.uid && g.terminals.ussr?.uid && g.terminals.india?.uid, 'All three terminals claimed with PINs');

// Mole role card
await pMole.p.click('.nav-btn[data-tab=role]');
await pMole.p.click('text=Show personal orders');
ok((await pMole.p.textContent('.secret-orders')).includes('You are the mole'), 'Mole sees their secret orders');
await pLoyal.p.click('.nav-btn[data-tab=role]');
await pLoyal.p.click('text=Show personal orders');
ok((await pLoyal.p.textContent('.secret-orders')).includes('loyal'), 'Loyal player sees loyal orders');
await pMole.p.click('.nav-btn[data-tab=now]');
await pLoyal.p.click('.nav-btn[data-tab=now]');

// Presence: a closed phone goes grey
const extra = await joinPlayer(extraCode);
await extra.c.close();
await host.p.waitForTimeout(2500);
g = await dbGet(`games/${room}`);
ok(g.players[extraCode].connected === false, 'Presence: closing a phone sets connected=false');

// ---------- Phase sync timing ----------
const devices = [pLoyal, pMole, pUssr, pIndia, tUsa, tUssr, tIndia];
const phaseSel = { play: '.play-phase', terminal: '.tb-phase' };
let hostPage = host.p; // whichever Host tab controls the game
async function next(expectPhase, page = hostPage) {
  const t0 = Date.now();
  await page.click('.next-btn');
  const times = await Promise.all(devices.map(async (d) => {
    const sel = d.name.startsWith('term') ? phaseSel.terminal : phaseSel.play;
    await d.p.waitForFunction(([s, label]) => document.querySelector(s)?.textContent.includes(label), [sel, expectPhase], { timeout: 10000 });
    return Date.now() - t0;
  }));
  return Math.max(...times);
}
const lat = [];
lat.push(await next('Opening briefing'));
lat.push(await next('News flash'));
lat.push(await next('Investigate'));
lat.push(await next('Decide'));
ok(true, `Phase changes reached all ${devices.length} devices in max ${Math.max(...lat)} ms (each: ${lat.join(', ')} ms; includes click and render)`);

// ---------- Round 1 Decide: terminal sends a Decision Order; a player proposes ----------
await pLoyal.p.click('text=Propose a decision');
await pLoyal.p.locator('.decision-form input[type=checkbox]').first().check();
for (const n of ['audience', 'technique', 'truth']) await pLoyal.p.locator(`.decision-form input[name^=${n}]`).first().check();
await pLoyal.p.click('text=Send proposal to team');
await pLoyal.p.waitForTimeout(800);
g = await dbGet(`games/${room}`);
ok(!!g.proposals?.[1]?.usa?.[loyal]?.media, 'Player proposal written');
await tUsa.p.waitForSelector('.proposal', { timeout: 5000 }).catch(() => {});
ok(await tUsa.p.isVisible('.proposal'), 'Terminal sees the live proposal');
await pMole.p.click('.eyes-up button:has-text("Vote")');
await pMole.p.click(`.vote-btn:has-text("${loyal}")`);
// The open vote list survives a re-render caused by another proposal arriving
ok(await pMole.p.isVisible('.vote-list'), 'Vote list stays open while proposals update');
await pMole.p.waitForTimeout(800);
g = await dbGet(`games/${room}`);
ok(g.proposals?.[1]?.usa?.[usaMole]?.vote === loyal, 'A teammate voted for the proposal');

async function sendDecision(t) {
  if (!(await t.p.isVisible('.decision-form'))) await t.p.click('.desk-icon:has-text("Decision")');
  await t.p.locator('.decision-form input[type=checkbox]').first().check();
  for (const n of ['audience', 'technique', 'truth']) await t.p.locator(`.decision-form input[name^=${n}]:not([disabled])`).nth(n === 'truth' ? 1 : 0).check();
  await t.p.fill('.decision-form input.headline', `Headline from ${t.name}`);
  await t.p.click('text=Send Decision Order');
  await t.p.waitForTimeout(800);
}
await sendDecision(tUsa);
await sendDecision(tUssr);
g = await dbGet(`games/${room}`);
ok(g.decisions?.[1]?.usa?.headline === 'Headline from term-usa' && !!g.decisions?.[1]?.ussr, 'Both Decision Orders written by the terminals');

await next('India responds');
g = await dbGet(`games/${room}`);
ok(g.campaigns?.[1]?.usa && g.campaigns[1].usa.truth === undefined, 'India gets the campaigns without the truth level');
await tIndia.p.locator('.india-form input[name^=scoreUsa]').nth(2).check();
await tIndia.p.locator('.india-form input[name^=scoreUssr]').nth(1).check();
await tIndia.p.click('text=Send India’s response');
await tIndia.p.waitForTimeout(800);
g = await dbGet(`games/${room}`);
ok(g.india?.[1]?.scores?.usa === 2, 'India terminal sent scores');
await pIndia.p.locator('.india-form input[name^=scoreUsa]').nth(1).check();
await pIndia.p.locator('.india-form input[name^=scoreUssr]').nth(1).check();
await pIndia.p.click('.india-form button[type=submit]');
await pIndia.p.waitForTimeout(800);
g = await dbGet(`games/${room}`);
ok(!!g.proposals?.[1]?.india?.['INDIA-1'], 'India player sent a proposal during India responds');

await next('Results');
g = await dbGet(`games/${room}`);
const r1at = g.results?.[1]?.at;
ok(!!r1at, 'Results for Round 1 written');
// By hand: USA Spin 2 + India bonus 2 = 4, capped 2 (meter +2). USSR Spin 2 + bonus 1 = 3,
// capped 2 (meter −2). Meter 5. Budgets: USA 10 − 2 (newspaper) + 3 (Sputnik) = 11; USSR 10 − 2 = 8.
ok(g.meter === 5 && g.teams.usa.budget === 11 && g.teams.ussr.budget === 8, `Round 1 scores match the hand calculation (meter ${g.meter}, budgets ${g.teams.usa.budget}/${g.teams.ussr.budget})`);
// Host refresh: results must not be written again
await host.p.reload();
await host.p.waitForSelector('.host .room-code', { timeout: 20000 });
await host.p.waitForTimeout(1500);
g = await dbGet(`games/${room}`);
ok(g.results[1].at === r1at && Object.values(g.log).filter((e) => /Results for Round 1/.test(e.text)).length === 1, 'Host refresh: results written exactly once');
ok(!(await host.p.isVisible('.lock-bar')), 'Host keeps control after its own refresh');

// Second Host tab in the same browser is read-only
const tab2 = await host.c.newPage();
await tab2.goto(BASE + '#/host');
await tab2.waitForSelector('.host .room-code', { timeout: 20000 });
await tab2.waitForTimeout(1500);
ok(await tab2.isVisible('.lock-bar') && await tab2.isDisabled('.next-btn'), 'Second Host tab is read-only with a Take over button');
await tab2.close();

// ---------- Round 2: code words, Report, cable, Expose ----------
await host.p.click('text=Setup and codes');
await host.p.setInputFiles('.setup-win input[type=file]', 'private/codewords.json');
await host.p.waitForTimeout(1500);
await host.p.keyboard.press('Escape');
g = await dbGet(`games/${room}`);
const nWords = (x) => Object.values(x || {}).filter(Boolean).length; // the database may return [null, null, w2, w3, w4]
ok(nWords(g.codeWords?.usa) === 3 && nWords(g.codeWords?.ussr) === 3, 'Code words loaded and checked against the content hashes');

await next('News flash');
await next('Investigate');
const usaWord = g.codeWords.usa[2];
await pMole.p.waitForFunction((w) => document.body.textContent.includes(w), usaWord, { timeout: 5000 }).catch(() => {});
ok((await pMole.p.textContent('body')).includes(usaWord), 'USA players see their own Round 2 code word in the Classified file');
ok(!(await pUssr.p.textContent('body')).includes(usaWord), 'USSR players do not see the USA code word');

await next('Report');
await pMole.p.fill('textarea[aria-label=Report]', `I think nothing. ${usaWord.toLowerCase()}`);
await pMole.p.click('text=Submit report');
await pLoyal.p.fill('textarea[aria-label=Report]', `I suspect ${usaMole}`);
await pLoyal.p.click('text=Submit report');
await pMole.p.waitForTimeout(800);
const moleScreen = await pMole.p.textContent('.report-form');
const loyalScreen = await pLoyal.p.textContent('.report-form');
ok(moleScreen.replace(/\s+/g, ' ').includes('Report received') && loyalScreen.includes('Report received'), 'Report screen confirms the same way for mole and loyal player');

await next('Decide');
g = await dbGet(`games/${room}`);
ok(g.answers?.[2]?.[usaMole]?.codeWordHit === true && g.answers?.[2]?.[loyal]?.codeWordHit === false, 'Phone-side hash check: the mole report matches, the loyal report does not');
ok(g.cables?.ussr?.[2]?.codeWordOk === true && g.cables.ussr[2].codeWord === usaWord, 'Mole report became an Intercepted cable for the USSR');
ok(!g.cables?.usa?.[2], 'No cable for the USA (the USSR mole did not report)');

await tUssr.p.click('.desk-icon:has-text("Expose")');
await tUssr.p.fill('form.expose input', usaWord);
await tUssr.p.click('form.expose button[type=submit]');
await sendDecision(tUsa);
await sendDecision(tUssr);
await next('India responds');
g = await dbGet(`games/${room}`);
ok(['success', 'notLying'].includes(g.exposes?.[2]?.ussr?.result), `Expose checked by the Host: ${g.exposes?.[2]?.ussr?.result} (USA truth level: ${g.decisions[2].usa.truth})`);

await next('Results');
g = await dbGet(`games/${room}`);
// By hand: USA Spin 2 (no India bonus) → meter +2 = 7; USSR Spin 2 → 5; USSR Expose succeeds:
// 3 toward USSR → 2, USA Credibility 5 − 3 = 2. Budgets: USA 11 − 2 = 9, USSR 8 − 2 = 6.
ok(g.meter === 2 && g.teams.usa.credibility === 2 && g.teams.usa.budget === 9 && g.teams.ussr.budget === 6,
  `Round 2 scores match the hand calculation (meter ${g.meter}, USA Cred ${g.teams.usa.credibility}, budgets ${g.teams.usa.budget}/${g.teams.ussr.budget})`);
const ussrVoter = voterCode === 'USSR-1' ? pUssr : await joinPlayer(voterCode);
await next('Loyalty hearing');
for (const [pl, accuse] of [[pLoyal, usaMole], [pMole, loyal], [ussrVoter, ussrMole]]) {
  await pl.p.locator(`input[name=accuse][value="${accuse}"]`).check();
  await pl.p.click('text=Cast vote');
}
await pLoyal.p.waitForTimeout(800);
await next('News flash');
g = await dbGet(`games/${room}`);
ok(g.hearing?.usa?.counts && g.hearing.usa.accused === undefined && g.teams.usa.credibility === 2 && !!g.hearingResult, `USA hearing: 1–1 tie, nobody accused (counts ${JSON.stringify(g.hearing?.usa?.counts)})`);
ok(g.round === 3 && g.phase === 'newsflash', 'Day 2 continues with Round 3');
ok(g.hearing?.ussr?.accused === ussrMole && g.hearing.ussr.correct === true && g.teams.ussr.credibility === 6,
  `USSR hearing caught the mole ${ussrMole}: Credibility 5 → ${g.teams.ussr.credibility}`);

// ---------- Late joiner and refresh ----------
const late = await joinPlayer(lateCode);
ok((await late.p.textContent('.play-phase')).includes('R3'), 'Late joiner during Round 3 lands on the current phase');
await pLoyal.p.reload();
await pLoyal.p.waitForSelector('main.play', { timeout: 20000 });
ok((await pLoyal.p.textContent('.play-phase')).includes('R3'), 'Player refresh rejoins on the right screen');

// ---------- Host takeover from another computer (new browser, new sign-in) ----------
const hostKey = Object.keys(g.hostKeys)[0];
const laptop = await ctx('host-laptop', { width: 1366, height: 768 });
await laptop.p.goto(BASE + '#/join');
await laptop.p.click('button[data-mode=host]');
await laptop.p.fill('#room', room);
await laptop.p.fill('#hostkey', hostKey);
await laptop.p.click('button[type=submit]');
await laptop.p.waitForSelector('.host .room-code', { timeout: 20000 });
await host.p.waitForSelector('.lock-bar', { timeout: 10000 }).catch(() => {});
ok(await host.p.isVisible('.lock-bar'), 'Laptop resumed with the host key; the projector tab became read-only');
await next('Investigate', laptop.p);
ok(true, 'Laptop Host advanced the game');
await host.p.click('.lock-bar button');
await host.p.waitForSelector('.lock-bar', { state: 'detached', timeout: 10000 }).catch(() => {});
ok(!(await host.p.isVisible('.lock-bar')), 'Projector tab took control back with Take over');
await host.p.waitForFunction(() => document.querySelector('.phase-name, .host')?.textContent.includes('INVESTIGATE') || document.body.textContent.includes('Investigate'), null, { timeout: 10000 });
await next('Report', host.p);
g = await dbGet(`games/${room}`);
ok(g.phase === 'report' && g.round === 3, 'Projector tab is live again after Take over (its room listener restarted)');
await laptop.p.waitForSelector('.lock-bar', { timeout: 10000 }).catch(() => {});
ok(await laptop.p.isVisible('.lock-bar'), 'Laptop is read-only now');

// ---------- Rounds 3 and 4 to the end ----------
const ussrMolePage = ussrMole === 'USSR-1' ? pUssr : late;
const ussrWord3 = g.codeWords.ussr[3];
await ussrMolePage.p.fill('textarea[aria-label=Report]', ussrWord3);
await ussrMolePage.p.click('text=Submit report');
await ussrMolePage.p.waitForTimeout(800);
await next('Decide');
g = await dbGet(`games/${room}`);
ok(g.answers?.[3]?.[ussrMole]?.codeWordHit === true && !g.cables?.usa?.[3], 'A mole caught at the hearing types the code word, but no cable is sent');
await sendDecision(tUsa);
await sendDecision(tUssr);
await next('India responds');
await next('Results');
for (const ph of ['News flash', 'Investigate', 'Report', 'Decide']) await next(ph);
await sendDecision(tUsa);
await sendDecision(tUssr);
await next('India responds');
await next('Results');
g = await dbGet(`games/${room}`);
ok([1, 2, 3, 4].every((n) => g.results?.[n]), 'Results written for all four rounds');
// Mole scoring: tick both of the USSR mole's goals (it works for the USA).
await host.p.click('text=Mole scoring');
for (const box of await host.p.locator(`fieldset:has(legend:has-text("${ussrMole}")) input[type=checkbox]`).all()) await box.check();
await host.p.waitForTimeout(800);
await host.p.keyboard.press('Escape');
const meterAfterR4 = (await dbGet(`games/${room}`)).meter;
await host.p.click('.next-btn');
await host.p.waitForSelector('main.debrief, .reveal-win', { timeout: 10000 }).catch(() => {});
g = await dbGet(`games/${room}`);
ok(g.phase === 'debrief', 'Host moved to the Debrief');
await host.p.click('button.step:has-text("The moles")');
const revealText = await host.p.textContent('body');
ok(revealText.includes(usaMole), `Debrief "The moles" step names the USA mole (${usaMole})`);
await host.p.click('text=◀ Back to Host');
await host.p.waitForSelector('.next-btn', { timeout: 10000 });
await next('Game over');
g = await dbGet(`games/${room}`);
ok(g.phase === 'ended', 'Game ended');
// By hand: the USA mole has 1 code word used (the USSR's successful Round 2 Expose after a cable)
// = 1 point toward the USSR; the USSR mole has 2 ticked goals = 2 points toward the USA.
const expectFinal = Math.min(10, Math.max(0, meterAfterR4 - 1 + 2));
ok(g.final?.meterBefore === meterAfterR4 && g.final?.meterAfter === expectFinal,
  `Final meter with mole points matches the hand calculation (${g.final?.meterBefore} → ${g.final?.meterAfter}, expected ${expectFinal}); winner ${g.final?.superpower}`);
ok(Array.isArray(g.secrets[usaMole].goals) && g.secrets[usaMole].goals.length === 2 && !g.secrets[loyal].goals, 'Only the mole has 2 sabotage goals');

console.log(`Permission-denied messages (${denied.length}):`);
for (const d of [...new Set(denied)]) console.log('   ', d);
ok(errors.length === 0, `No page errors${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);
await browser.close();
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
