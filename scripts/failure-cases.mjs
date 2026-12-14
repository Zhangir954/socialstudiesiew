// Phase E failure cases (spec section "Phase E", item 3). Each case prints ✓/✗ lines.
// Needs: npm run emulators   and   npm run dev:emu -- --port 5174
// Run:   node scripts/failure-cases.mjs [--headed]
import { Driver, PHONE, LAPTOP, dbGet, sleep } from './lib/driver.mjs';

const T = new Driver({ headless: !process.argv.includes('--headed') });
await T.launch();
const started = Date.now();
const section = (s) => console.log(`\n=== ${s} ===`);

await T.createGame();
await T.hostPage.click('text=Setup and codes');
await T.hostPage.setInputFiles('.setup-win input[type=file]', 'private/codewords.json');
await T.hostPage.waitForTimeout(1200);
await T.hostPage.keyboard.press('Escape');
await T.refresh();
console.log(`Room ${T.room}`);

const P = {};
for (const code of ['USA-1', 'USA-2', 'USA-3', 'USSR-1', 'INDIA-1']) P[code] = await T.joinPlayer(code);
const term = {};
for (const team of ['usa', 'ussr', 'india']) term[team] = await T.joinTerminal(team);
const alive = () => [...Object.values(P), ...Object.values(term)].filter((d) => !d.closed);
const next = (label) => T.next(label, { devices: alive() });
const phaseOf = (d) => d.p.textContent(d.kind === 'terminal' ? '.tb-phase' : '.play-phase');
const mmss = (txt) => { const m = String(txt).match(/(\d+):(\d\d)/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

// Try a read or write from a real student page (emulator-only test hook, src/net/firebase.js).
async function attempt(d, op, path, value) {
  return d.p.evaluate(async ([op, full, value]) => {
    const t = window.__cwTest;
    try {
      if (op === 'get') await t.get(t.ref(t.db, full));
      else await t.set(t.ref(t.db, full), value);
      return 'allowed';
    } catch (e) { return /permission/i.test(e.message) ? 'denied' : `error: ${e.message}`; }
  }, [op, `games/${T.room}/${path}`, value ?? null]);
}

await next('Opening briefing');
await next('News flash');
await next('Investigate');

// ---------------------------------------------------------------------------------------
section('1. A player refreshes during Investigate, Report and Decide');
const u1 = P['USA-1'];
await u1.p.fill('textarea[aria-label="Your answer"]', 'Draft typed before the refresh');
await u1.p.reload();
await u1.p.waitForSelector('main.play');
T.ok((await phaseOf(u1)).includes('Investigate'), 'Investigate: back on the Investigate screen after a refresh');
T.ok((await u1.p.inputValue('textarea[aria-label="Your answer"]')) === 'Draft typed before the refresh', 'Investigate: the typed answer is kept');

for (const l of ['Decide', 'India responds', 'Results', 'News flash', 'Investigate', 'Report']) await next(l); // to Round 2 Report
await u1.p.fill('textarea[aria-label="Analysis answer"]', 'Analysis kept');
await u1.p.fill('textarea[aria-label="Report"]', 'I suspect USA-3');
await u1.p.reload();
await u1.p.waitForSelector('textarea[aria-label="Report"]');
T.ok((await u1.p.inputValue('textarea[aria-label="Analysis answer"]')) === 'Analysis kept' && (await u1.p.inputValue('textarea[aria-label="Report"]')) === 'I suspect USA-3',
  'Report: back on the Report screen with both boxes kept');
await u1.p.click('text=Submit report');
await u1.p.waitForTimeout(600);
await u1.p.reload();
await u1.p.waitForSelector('.report-form');
T.ok((await u1.p.textContent('.report-form')).includes('Report received'), 'Report: after submitting and refreshing, the phone still says "Report received"');

await next('Decide');
await u1.p.click('.eyes-up button:has-text("Propose a decision")');
const f = u1.p.locator('form.decision-form');
await f.locator('input[type=checkbox][value="poster"]').check();
await f.locator('input[name="audience-usa-p"][value="enemy"]').check();
await f.locator('input.headline').fill('Half-finished proposal');
await u1.p.reload();
await u1.p.waitForSelector('main.play');
await u1.p.waitForSelector('form.decision-form', { timeout: 5000 }).catch(() => {});
T.ok(await u1.p.isVisible('form.decision-form'), 'Decide: the proposal form is open again after a refresh');
T.ok(await u1.p.locator('form.decision-form input[type=checkbox][value="poster"]').isChecked()
  && await u1.p.locator('input[name="audience-usa-p"][value="enemy"]').isChecked()
  && (await u1.p.inputValue('form.decision-form input.headline')) === 'Half-finished proposal', 'Decide: the half-finished proposal is kept');

// ---------------------------------------------------------------------------------------
section('2. A phone goes offline for 30 seconds and comes back');
const u2 = P['USA-2'];
await u2.c.setOffline(true);
// While offline the student still sends a proposal: it is queued and sent on reconnection.
await u2.p.click('.eyes-up button:has-text("Propose a decision")');
await T.fillDecision(u2.p, { media: ['newspaper'], audience: 'india', technique: 'hero', truth: 'truth', headline: 'Sent while offline' }, 'usa-p');
await sleep(5000);
await T.refresh();
const hostRosterOff = T.g.players['USA-2'].connected;
console.log(`  after 5 s offline the roster shows USA-2 connected=${hostRosterOff} (the server notices a dropped phone within about a minute)`);
await T.terminalDecision(term.usa, { media: ['newspaper'], audience: 'india', technique: 'hero', truth: 'spin', headline: 'USA order R2' });
await T.terminalDecision(term.ussr, { media: ['pravda'], audience: 'india', technique: 'fear', truth: 'truth', headline: 'USSR order R2' });
const r = await T.next('India responds', { devices: alive().filter((d) => d !== u2) });
await sleep(25000);
const offlineShows = await phaseOf(u2);
T.ok(offlineShows.includes('Decide'), `While offline the phone still shows the old phase ("${offlineShows.trim()}")`);
const back = Date.now();
await u2.c.setOffline(false);
await u2.p.waitForFunction(() => document.querySelector('.play-phase')?.textContent.includes('India responds'), null, { timeout: 30000 }).catch(() => {});
const catchUp = Date.now() - back;
T.ok((await phaseOf(u2)).includes('India responds'), `Back online: the phone caught up to "India responds" in ${catchUp} ms`);
await sleep(1500);
await T.refresh();
T.ok(T.g.proposals?.[2]?.usa?.['USA-2']?.headline === 'Sent while offline', 'The proposal sent while offline arrived after reconnection');
T.ok(T.g.players['USA-2'].connected === true, 'The roster shows USA-2 online again');

// ---------------------------------------------------------------------------------------
section('3. The Host refreshes mid-round');
await T.refresh();
const endsBefore = T.g.phaseEndsAt;
await T.hostPage.reload();
await T.hostPage.waitForSelector('.host .room-code', { timeout: 20000 });
await T.hostPage.waitForTimeout(1500);
const hostClock = mmss(await T.hostPage.textContent('.host-clock .countdown'));
const phoneClock = mmss(await P['USSR-1'].p.textContent('.play-clock .countdown'));
await T.refresh();
T.ok(T.g.phaseEndsAt === endsBefore, 'The phase end time did not change');
T.ok(hostClock !== null && Math.abs(hostClock - phoneClock) <= 2, `The countdown continues: Host ${hostClock} s, phone ${phoneClock} s`);
T.ok(!(await T.hostPage.isVisible('.lock-bar')), 'The Host keeps control after its own refresh');
await T.openIcon(term.india, 'India Desk');
await term.india.p.locator('form.india-form input[name="scoreUsa-t"][value="1"]').check();
await term.india.p.locator('form.india-form input[name="scoreUssr-t"][value="2"]').check();
await term.india.p.click('form.india-form button[type=submit]');
await term.india.p.waitForTimeout(600);
await next('Results');
await T.refresh();
const res = JSON.stringify(T.g.results[2]);
const teams = JSON.stringify(T.g.teams);
await T.hostPage.reload();
await T.hostPage.waitForSelector('.host .room-code', { timeout: 20000 });
await T.hostPage.waitForTimeout(1500);
await T.refresh();
const logLines = Object.values(T.g.log).filter((e) => /Results for Round 2/.test(e.text)).length;
T.ok(JSON.stringify(T.g.results[2]) === res && JSON.stringify(T.g.teams) === teams && logLines === 1, 'Results for Round 2 written exactly once; a Host refresh changes nothing');

// ---------------------------------------------------------------------------------------
section('4. Two Host tabs');
const tab2 = await T.host.c.newPage();
await tab2.goto(T.url('#/host'));
await tab2.waitForSelector('.host .room-code', { timeout: 20000 });
await tab2.waitForTimeout(1500);
T.ok(await tab2.isVisible('.lock-bar') && await tab2.isDisabled('.next-btn'), 'Second tab: read-only, Next disabled, "Take over" offered');
await tab2.locator('.next-btn').click({ force: true }).catch(() => {});
await tab2.waitForTimeout(800);
await T.refresh();
T.ok(T.g.phase === 'results', 'A click in the read-only tab changes nothing');
await tab2.close();
const outsider = await T.ctx('outsider', LAPTOP);
await outsider.p.goto(T.url('#/host'));
await outsider.p.waitForSelector('.join-window', { timeout: 15000 });
await outsider.p.click('button[data-mode=host]');
await outsider.p.fill('#room', T.room);
await outsider.p.fill('#hostkey', 'WRONG1');
await outsider.p.click('button[type=submit]');
await outsider.p.waitForTimeout(2500);
T.ok(await outsider.p.isVisible('.join-window') && (await outsider.p.textContent('.error')).length > 0, 'Another computer without the host key cannot take control');
await outsider.c.close();

// ---------------------------------------------------------------------------------------
section('5. Teammates submit at the same moment');
await next('Loyalty hearing');
for (const [code, accuse] of [['USA-1', 'USA-3'], ['USA-2', 'USA-3'], ['USA-3', 'USA-1']]) {
  await P[code].p.locator(`input[name=accuse][value="${accuse}"]`).check();
}
await Promise.all(['USA-1', 'USA-2', 'USA-3'].map((c) => P[c].p.click('text=Cast vote')));
await sleep(800);
await T.refresh();
T.ok(Object.keys(T.g.hearing?.usa?.votes || {}).length === 3, 'Three hearing votes cast at the same instant: all three stored');
for (const l of ['News flash', 'Investigate', 'Report', 'Decide']) await next(l); // Round 3
const props = ['USA-1', 'USA-2', 'USA-3'];
for (const c of props) await P[c].p.click('.eyes-up button:has-text("Propose a decision")');
// Fill all three, then press Send on all three at once.
for (const c of props) {
  const fm = P[c].p.locator('form.decision-form');
  for (const box of await fm.locator('input[type=checkbox]:checked').all()) await box.uncheck();
  await fm.locator('input[type=checkbox][value="newspaper"]').check();
  await fm.locator('input[name="audience-usa-p"][value="india"]').check();
  await fm.locator('input[name="technique-usa-p"][value="hero"]').check();
  await fm.locator('input[name="truth-usa-p"][value="truth"]').check();
  await fm.locator('input.headline').fill(`${c} first`);
}
await Promise.all(props.map((c) => P[c].p.click('form.decision-form button[type=submit]')));
await sleep(800);
await T.refresh();
T.ok(props.every((c) => T.g.proposals?.[3]?.usa?.[c]?.headline === `${c} first`), 'Three proposals sent at the same instant: each kept under its own player');
await P['USA-1'].p.locator('form.decision-form input.headline').fill('USA-1 second');
await P['USA-1'].p.click('form.decision-form button[type=submit]');
await sleep(800);
await T.refresh();
T.ok(T.g.proposals[3].usa['USA-1'].headline === 'USA-1 second', 'The same player sends twice: the last proposal wins');
T.ok(await attempt(P['USA-1'], 'set', 'decisions/3/usa', { media: ['film'], audience: 'india', technique: 'fear', truth: 'lie', headline: 'hijack' }) === 'denied',
  'A player cannot write the Decision Order: only the command terminal decides');

// ---------------------------------------------------------------------------------------
section('6. A command terminal dies');
await term.usa.c.close();
term.usa.closed = true;
const spare = await T.ctx('USA-3 laptop', LAPTOP);
await T.joinTerminal('usa', spare);
term.usaSpare = spare;
await T.terminalDecision(spare, { media: ['newspaper'], audience: 'india', technique: 'hero', truth: 'truth', headline: 'Sent from the spare laptop' });
await sleep(600);
await T.refresh();
T.ok(T.g.terminals.usa.uid && T.g.decisions?.[3]?.usa?.headline === 'Sent from the spare laptop', "A teammate's laptop became the USA terminal with the team PIN and sent the order");
await term.india.c.close();
term.india.closed = true;
await T.hostPage.click('.host-top button:text-is("Manual mode"), button:text-is("Manual mode")');
await T.hostPage.selectOption('dialog[open] select', 'india');
await T.hostPage.locator('dialog form.india-form input[name="btech-t"][value="bandwagon"]').check();
await T.hostPage.fill('dialog form.india-form textarea', 'Broadcast typed in by the Host');
await T.hostPage.click('dialog form.india-form button[type=submit]');
await T.hostPage.waitForTimeout(800);
await T.hostPage.click('dialog[open] button:has-text("Close")');
await T.refresh();
T.ok(T.g.india?.[3]?.broadcast?.text === 'Broadcast typed in by the Host', "India's terminal is gone: the Host entered India's broadcast in manual mode");
await T.hostPage.click('.host-top button:text-is("Manual mode"), button:text-is("Manual mode")');
await T.hostPage.selectOption('dialog[open] select', 'ussr');
await T.fillDecision(T.hostPage.locator('dialog[open]'), { media: ['pravda'], audience: 'india', technique: 'enemy', truth: 'spin', headline: 'USSR order typed by the Host' }, 'ussr-t');
await T.hostPage.waitForTimeout(800);
await T.hostPage.click('dialog[open] button:has-text("Close")');
await T.refresh();
T.ok(T.g.decisions?.[3]?.ussr?.submittedBy === 'host (manual mode)', 'The Host can also enter a superpower order in manual mode');

// ---------------------------------------------------------------------------------------
section('7. A late joiner during Round 3');
const late = await T.joinPlayer('USSR-3');
T.ok((await phaseOf(late)).includes('R3') && (await phaseOf(late)).includes('Decide'), `Late joiner lands on "${(await phaseOf(late)).trim()}"`);
T.ok(await late.p.isVisible('.eyes-up'), 'Late joiner sees the Decide screen ("Eyes up")');
const budgetShown = await late.p.textContent('.eyes-summary');
T.ok(budgetShown.includes(`Budget ${T.g.teams.ussr.budget}`), `Late joiner sees the current Budget (${budgetShown.trim().split('\n')[0]})`);
P['USSR-3'] = late;

// ---------------------------------------------------------------------------------------
section('8. Clock skew');
await next('India responds'); // a timed phase
const fast = await T.joinPlayer('USSR-4', PHONE, { clockSkewMs: 7 * 60 * 1000 });
const slow = await T.joinPlayer('USSR-5', PHONE, { clockSkewMs: -5 * 60 * 1000 - 13000 });
await sleep(2500);
const read = async (d, sel) => mmss(await d.p.textContent(sel));
const [h, a, b] = await Promise.all([read(T.host, '.host-clock .countdown'), read(fast, '.play-clock .countdown'), read(slow, '.play-clock .countdown')]);
T.ok(h !== null && Math.abs(h - a) <= 2 && Math.abs(h - b) <= 2, `Phones with clocks 7 min fast and 5 min 13 s slow show the right countdown (Host ${h} s, fast ${a} s, slow ${b} s)`);

// ---------------------------------------------------------------------------------------
section('9. Security, tried from a real student page');
const s = P['USA-1'];
const mole = T.mole('usa');
const otherCode = ['USA-2', 'USA-3'].find((c) => c !== 'USA-1');
T.ok(await attempt(s, 'get', `secrets/${otherCode}`) === 'denied', `A player cannot read another player's isMole (secrets/${otherCode})`);
T.ok(await attempt(s, 'get', 'secrets/USA-1') === 'allowed', 'A player can read their own secret record');
T.ok(await attempt(s, 'get', 'secrets') === 'denied', 'A player cannot list everyone\'s secrets');
T.ok(await attempt(s, 'set', 'decisions/3/ussr', { headline: 'x' }) === 'denied', "A player cannot write another team's decision");
T.ok(await attempt(term.usaSpare, 'set', 'decisions/3/ussr', { media: ['pravda'], audience: 'india', technique: 'hero', truth: 'truth', headline: 'x' }) === 'denied', "The USA terminal cannot write the USSR's decision");
for (const [path, v] of [['teams/usa/credibility', 10], ['meter', 10], ['results/3', { lines: ['fake'] }], ['phase', 'ended'], [`secrets/${mole}/isMole`, false]]) {
  T.ok(await attempt(s, 'set', path, v) === 'denied', `A player cannot change ${path}`);
}
T.ok(await attempt(s, 'get', 'codeWords/ussr') === 'denied' && await attempt(s, 'get', 'keys') === 'denied' && await attempt(s, 'get', 'moleTicks') === 'denied',
  'A player cannot read the other team\'s code words, the code keys, or the mole scoring');

console.log(`\nFailure cases took ${Math.round((Date.now() - started) / 1000)} s.`);
const failed = T.summary();
await T.closeAll();
process.exit(failed ? 1 : 0);
