// Takes screenshots of every view at desktop (1366x768) and phone (390x844).
// Usage: npm run build && npx vite preview --port 4173  (in another terminal)
//        node scripts/screenshots.mjs [baseUrl]
// Fails if any page logs a console error.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] || 'http://localhost:4173/';
const OUT = 'screenshots';
mkdirSync(OUT, { recursive: true });

const desktop = { viewport: { width: 1366, height: 768 } };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const shots = [
  // [name, context, hash, waitFor, action?]
  ['desktop-01-join', desktop, '#/join?room=KXPQ', '.join-window'],
  ['desktop-02-loading', desktop, '#/host?demo&phase=lobby', '.crt-text', null, { loading: true }],
  ['desktop-03-host-lobby', desktop, '#/host?demo&phase=lobby&round=0', '.host'],
  ['desktop-04-host-investigate', desktop, '#/host?demo&phase=investigate&round=2', '.host'],
  ['desktop-05-host-decide-clean', desktop, '#/host?demo&phase=decide&round=2', '.host', async (p) => p.check('.toggle input')],
  ['desktop-06-host-results', desktop, '#/host?demo&phase=results&round=2', '.host'],
  ['desktop-07-host-setup-dialog', desktop, '#/host?demo&phase=lobby&round=0', '.host', async (p) => p.click('text=Setup and codes')],
  ['desktop-08-terminal-usa-decide', desktop, '#/terminal?demo&team=usa&phase=decide&round=2', '.desktop'],
  ['desktop-09-terminal-ussr-classified', desktop, '#/terminal?demo&team=ussr&phase=investigate&round=2', '.desktop', async (p) => p.click('.desk-icon:has-text("Classified")')],
  ['desktop-10-terminal-ussr-telegrams-r1', desktop, '#/terminal?demo&team=ussr&phase=newsflash&round=1', '.desktop'],
  ['desktop-11-terminal-india-respond', desktop, '#/terminal?demo&team=india&phase=india&round=2', '.desktop'],
  ['desktop-12-debrief-moles', desktop, '#/debrief?demo&phase=debrief&round=4', '.debrief', async (p) => p.click('text=2. The moles')],
  ['desktop-13-debrief-question', desktop, '#/debrief?demo&phase=debrief&round=4', '.debrief', async (p) => p.click('text=6. Discussion')],
  ['desktop-14-print', desktop, '#/print?demo&phase=lobby', '.print'],
  ['desktop-15-player-on-laptop', desktop, '#/play?demo&phase=investigate&round=2&code=USA-3', '.play'],
  ['desktop-16-host-briefing', desktop, '#/host?demo&phase=briefing&round=0', '.host'],
  ['desktop-17-terminal-usa-classified-r4', desktop, '#/terminal?demo&team=usa&phase=investigate&round=4', '.desktop', async (p) => p.click('.desk-icon:has-text("Classified")')],
  ['desktop-18-terminal-ussr-archive-r3', desktop, '#/terminal?demo&team=ussr&phase=investigate&round=3', '.desktop', async (p) => p.click('.desk-icon:has-text("Archive")')],
  ['desktop-21-debrief-winner', desktop, '#/debrief?demo&phase=debrief&round=4', '.debrief', async (p) => p.click('text=3. Mole points and winner')],
  ['desktop-22-host-results', desktop, '#/host?demo&phase=results&round=1', '.result-lines'],
  ['desktop-23-host-results-worst', desktop, '#/host?demo&phase=results&round=3', '.result-lines'],
  ['desktop-24-host-what-happened', desktop, '#/host?demo&phase=results&round=3', '.result-lines', async (p) => p.click('text=What really happened ▶')],
  ['phone-18-results-worst', phone, '#/play?demo&phase=results&round=3&code=USA-3', '.result-lines'],
  ['desktop-19-debrief-turkey', desktop, '#/debrief?demo&phase=debrief&round=4', '.debrief', async (p) => p.click('text=5. The Turkey deal')],
  ['desktop-20-debrief-secrets', desktop, '#/debrief?demo&phase=debrief&round=4', '.debrief', async (p) => p.click('text=4. Every secret')],
  ['desktop-21-folders', desktop, '#/folders?team=usa&round=2', '.print'],

  ['phone-01-join', phone, '#/join?room=KXPQ', '.join-window'],
  ['phone-02-loading', phone, '#/play?demo&code=USSR-2', '.crt-text', null, { loading: true }],
  ['phone-03-role-card', phone, '#/play?demo&phase=lobby&round=0&code=USA-3', '.play', async (p) => p.click('.nav-btn[data-tab=role]')],
  ['phone-04-role-orders-mole', phone, '#/play?demo&phase=lobby&round=0&code=USA-4', '.play', async (p) => { await p.click('.nav-btn[data-tab=role]'); await p.click('text=Show personal orders'); }],
  ['phone-05-newsflash', phone, '#/play?demo&phase=newsflash&round=2&code=USSR-3', '.play'],
  ['phone-06-archive', phone, '#/play?demo&phase=investigate&round=2&code=USSR-3', '.play'],
  ['phone-07-report-loyal', phone, '#/play?demo&phase=report&round=2&code=USA-3', '.play'],
  ['phone-08-report-mole', phone, '#/play?demo&phase=report&round=2&code=USA-4', '.play'],
  ['phone-09-decide-eyes-up', phone, '#/play?demo&phase=decide&round=2&code=USA-3', '.play'],
  ['phone-10-decide-propose', phone, '#/play?demo&phase=decide&round=2&code=USA-3', '.play', async (p) => { await p.click('text=Propose a decision'); await p.evaluate(() => scrollTo(0, 560)); }],
  ['phone-11-india-score', phone, '#/play?demo&phase=india&round=2&code=INDIA-1', '.play'],
  ['phone-12-results', phone, '#/play?demo&phase=results&round=2&code=INDIA-2', '.play'],
  ['phone-13-hearing', phone, '#/play?demo&phase=hearing&round=2&code=USSR-4', '.play'],
  ['phone-14-briefing', phone, '#/play?demo&phase=briefing&round=0&code=INDIA-1', '.play'],
  ['phone-15-archive-r1-usa-video', phone, '#/play?demo&phase=investigate&round=1&code=USA-1', '.play'],
  ['phone-16-classified-r3-ussr', phone, '#/play?demo&phase=investigate&round=3&code=USSR-1', '.play', async (p) => p.evaluate(() => { const d = document.querySelector('.deck'); d.scrollLeft = d.scrollWidth; })],
  ['phone-17-results-r4', phone, '#/play?demo&phase=results&round=4&code=INDIA-2', '.play', async (p) => p.evaluate(() => scrollTo(0, 700))],
];

const browser = await chromium.launch();
const errors = [];
for (const [name, ctxOpts, hash, sel, action, opts = {}] of shots) try {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(BASE + hash);
  await page.waitForSelector(sel, { timeout: 8000 });
  if (opts.loading) await page.waitForTimeout(1300);
  else await page.waitForTimeout(150);
  if (action) { await action(page); await page.waitForTimeout(250); }
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: false });
  await ctx.close();
  console.log("✓", name);
} catch (e) { errors.push(`${name}: FAILED ${e.message.split("\n")[0]}`); console.log("✗", name); }
await browser.close();
if (errors.length) {
  console.error('\nConsole errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`\nAll ${shots.length} screenshots saved to ${OUT}/ with no console errors.`);
