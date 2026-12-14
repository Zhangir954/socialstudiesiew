// Shared Playwright helpers for the Phase E tests (full-game.mjs, failure-cases.mjs).
// Needs the Firebase emulators and the dev server built for them:
//   npm run emulators
//   npm run dev:emu -- --port 5174
import { chromium } from '@playwright/test';

export const DB = 'http://127.0.0.1:9000';
export const NS = 'demo-cold-war-default-rtdb'; // where the emulator loads database.rules.json
const owner = { Authorization: 'Bearer owner' }; // emulator only: bypasses the rules, for checking

export const PHONE = { width: 390, height: 844 };
export const SMALL_PHONE = { width: 360, height: 740 };
export const TABLET = { width: 820, height: 1180 };
export const LAPTOP = { width: 1366, height: 768 };

export async function dbGet(path) {
  return (await fetch(`${DB}/${path}.json?ns=${NS}`, { headers: owner })).json();
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Records, inside every page, the real wall-clock time each phase label first appears.
// performance.timeOrigin + performance.now() is used (not Date.now) so a page with a
// faked clock still reports true times.
const PHASE_WATCH = `
  window.__phaseLog = [];
  const sel = '.play-phase, .tb-phase, .host .phase-name, .host .round-line';
  let last = '';
  const look = () => {
    const t = [...document.querySelectorAll(sel)].map((e) => e.textContent).join(' | ');
    if (t && t !== last) { last = t; window.__phaseLog.push({ text: t, t: performance.timeOrigin + performance.now() }); }
  };
  const start = () => { new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }); look(); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
`;

export class Driver {
  constructor({ base = 'http://localhost:5174/', emudb = null, headless = true } = {}) {
    this.base = base;
    this.query = emudb ? `?emudb=${emudb}` : '';
    this.headless = headless;
    this.errors = [];
    this.denied = [];
    this.failures = 0;
    this.checks = 0;
    this.devices = [];
  }

  url(hash) { return `${this.base}${this.query}${hash}`; }

  ok(cond, msg) {
    this.checks++;
    console.log(`${cond ? '✓' : '✗'} ${msg}`);
    if (!cond) this.failures++;
    return cond;
  }

  async launch() {
    this.browser = await chromium.launch({ headless: this.headless });
    return this;
  }

  // A new device. `clockSkewMs` fakes a wrong system clock (Date only).
  async ctx(name, viewport = PHONE, { clockSkewMs = 0, mobile = viewport.width < 768 } = {}) {
    const c = await this.browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
    if (clockSkewMs) {
      await c.addInitScript(`(() => {
        const skew = ${clockSkewMs};
        const RealDate = Date;
        class SkewDate extends RealDate {
          constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + skew); }
          static now() { return RealDate.now() + skew; }
        }
        window.Date = SkewDate;
      })();`);
    }
    await c.addInitScript(PHASE_WATCH);
    const p = await c.newPage();
    const d = { c, p, name };
    p.on('pageerror', (e) => this.errors.push(`${name}: ${e.message}`));
    p.on('dialog', (dg) => {
      if (dg.type() === 'alert') { this.errors.push(`${name}: alert "${dg.message()}"`); console.log(`  ALERT on ${name}: ${dg.message()}`); }
      dg.accept().catch(() => {});
    });
    p.on('console', (m) => {
      const t = m.text();
      if (/permission_denied/i.test(t)) this.denied.push(`${name}: ${t.replace(/^.*?(set|update|listen|room listener)/, '$1').slice(0, 110)}`);
      // Expected while a test holds a device offline: Chrome logs the failed WebSocket, and the
      // Firebase SDK's reconnect code triggers a harmless "unload" permissions-policy notice.
      else if (/ERR_INTERNET_DISCONNECTED|unload is not allowed/.test(t)) this.offlineNoise = (this.offlineNoise || 0) + 1;
      else if (m.type() === 'error' && !/Failed to load resource/i.test(t)) this.errors.push(`${name}: ${t}`);
    });
    return d;
  }

  async createGame() {
    const host = await this.ctx('host', LAPTOP);
    await host.p.goto(this.url('#/join'));
    await host.p.click('button[data-mode=host]');
    await host.p.click('button[type=submit]');
    await host.p.waitForSelector('.host .room-code', { timeout: 30000 });
    this.room = (await host.p.textContent('.room-code')).trim();
    this.host = host;
    this.hostPage = host.p;
    await this.refresh();
    return host;
  }

  async refresh() { this.g = await dbGet(`games/${this.room}`); return this.g; }

  key(code) { return Object.keys(this.g.keys[code])[0]; }
  pin(team) { return Object.keys(this.g.pins[team])[0]; }
  hostKey() { return Object.keys(this.g.hostKeys)[0]; }
  mole(team) { return Object.keys(this.g.secrets).find((c) => c.startsWith(`${team.toUpperCase()}-`) && this.g.secrets[c].isMole); }
  codes(team) { return Object.keys(this.g.players).filter((c) => this.g.players[c].team === team).sort(); }

  async joinPlayer(code, viewport = PHONE, opts = {}) {
    const d = await this.ctx(code, viewport, opts);
    d.code = code;
    d.team = code.split('-')[0].toLowerCase();
    d.kind = 'player';
    await d.p.goto(this.url(`#/join?room=${this.room}`));
    await d.p.fill('#personal', `${code}-${this.key(code)}`);
    await d.p.click('button[type=submit]');
    await d.p.waitForSelector('main.play', { timeout: 30000 });
    return d;
  }

  async joinTerminal(team, existing = null) {
    const d = existing || await this.ctx(`term-${team}`, LAPTOP);
    d.team = team;
    d.kind = 'terminal';
    await d.p.goto(this.url(`#/join?room=${this.room}`));
    await d.p.click('button[data-mode=terminal]');
    await d.p.selectOption('#team', team);
    await d.p.fill('#pin', this.pin(team));
    await d.p.click('button[type=submit]');
    await d.p.waitForSelector('main.desktop', { timeout: 30000 });
    return d;
  }

  // Click "Next phase" and time how long each device takes to show the new phase label.
  async next(label, { page = this.hostPage, devices = this.devices, timeout = 15000 } = {}) {
    // Like a facilitator: click when the button is ready (not "Working…").
    await page.waitForSelector('.next-btn:not([disabled])', { timeout });
    const t0 = Date.now();
    await page.click('.next-btn');
    const times = await Promise.all(devices.map(async (d) => {
      try {
        await d.p.waitForFunction(([l, since]) => (window.__phaseLog || []).some((e) => e.t >= since && e.text.includes(l)), [label, t0], { timeout, polling: 50 });
        const t = await d.p.evaluate(([l, since]) => window.__phaseLog.find((e) => e.t >= since && e.text.includes(l)).t, [label, t0]);
        return { name: d.name, ms: Math.round(t - t0) };
      } catch {
        return { name: d.name, ms: null };
      }
    }));
    const missing = times.filter((x) => x.ms === null).map((x) => x.name);
    if (missing.length) this.ok(false, `"${label}" did not reach: ${missing.join(', ')}`);
    return { label, times };
  }

  // ---- form helpers (by value, so they read like the screen) ----

  async fillDecision(page, { media, audience, technique, truth, headline, aid = false }, suffix) {
    const f = page.locator('form.decision-form').first();
    for (const box of await f.locator('input[type=checkbox][value]').all()) {
      const v = await box.getAttribute('value');
      if (media.includes(v) !== await box.isChecked()) await box.setChecked(media.includes(v));
    }
    await f.locator(`input[name="audience-${suffix}"][value="${audience}"]`).check();
    await f.locator(`input[name="technique-${suffix}"][value="${technique}"]`).check();
    await f.locator(`input[name="truth-${suffix}"][value="${truth}"]`).check();
    if (headline !== undefined) await f.locator('input.headline').fill(headline);
    const aidBox = f.locator('fieldset:has(legend:text("Aid offer to India")) input[type=checkbox]');
    await aidBox.setChecked(aid);
    await f.locator('button[type=submit]').click();
  }

  async openIcon(term, label) {
    await term.p.click(`.desk-icon:has-text("${label}")`);
  }

  async terminalDecision(term, decision) {
    await this.openIcon(term, 'Decision Order');
    await this.fillDecision(term.p, decision, `${term.team}-t`);
    await term.p.waitForSelector('.toast', { timeout: 5000 }).catch(() => {});
  }

  async closeAll() { await this.browser?.close(); }

  summary() {
    if (this.errors.length) this.ok(false, `No page errors (${this.errors.length}): ${this.errors.slice(0, 6).join(' | ')}`);
    else this.ok(true, 'No page errors or alerts');
    const uniq = [...new Set(this.denied)];
    console.log(`Permission-denied messages (${this.denied.length}; expected only where a test tries something forbidden):`);
    for (const d of uniq.slice(0, 12)) console.log('   ', d);
    console.log(this.failures ? `\n${this.failures} of ${this.checks} checks failed.` : `\nAll ${this.checks} checks passed.`);
    return this.failures;
  }
}

export function stats(values) {
  const v = values.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (!v.length) return { n: 0 };
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
  return { n: v.length, min: v[0], median: q(0.5), p95: q(0.95), max: v[v.length - 1] };
}
