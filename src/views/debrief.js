// Debrief / reveal (shown on the Host at the end). Facilitators step through it.
import { h, region } from '../ui/dom.js';
import { win, meter, teamBadge, TEAM_NAMES, citation, mediaBox } from '../ui/retro.js';
import { store, subscribe } from '../store.js';
import { getRound } from '../content.js';
import { go } from '../router.js';
import { finalOutcome, molesFromGame } from '../rules.js';

export const DEBRIEF_QUESTIONS = [
  'Which side’s media worked best on India, and why?',
  'Where did a secret change what the public believed?',
  'Did media make the crisis more or less dangerous?',
];

// Moles are revealed before their points move the meter, then the winner is announced.
const STEPS = ['Scores after Round 4', 'The moles', 'Mole points and winner', 'Every secret', 'The Turkey deal', 'Discussion'];
const LAST = STEPS.length - 1;

export function mountDebrief(app) {
  const { rules } = store.content;
  let step = 0;
  let q = 0;
  const body = region('debrief-body');
  const stepper = h('nav.debrief-steps');
  const page = h('main.debrief',
    h('header.debrief-head', h('h1', 'DEBRIEF · DECLASSIFIED'), stepper),
    body.el,
    h('footer.host-toolbar',
      h('button', { type: 'button', onClick: () => (store.live ? go('host') : go('host', 'demo&phase=results&round=4')) }, '◀ Back to Host'),
      h('span.spacer'),
      h('button', { type: 'button', onClick: () => move(-1) }, 'Previous'),
      h('button.next-btn.small', { type: 'button', onClick: () => move(1) }, 'Next ▶')));
  app.replaceChildren(page);

  function move(d) {
    if (step === LAST && d > 0 && q < DEBRIEF_QUESTIONS.length - 1) q++;
    else if (step === LAST && d < 0 && q > 0) q--;
    else step = Math.max(0, Math.min(STEPS.length - 1, step + d));
    render();
  }

  function render() {
    const g = store.game;
    stepper.replaceChildren(...STEPS.map((s, i) => h(`button.step${i === step ? '.on' : ''}`, { type: 'button', onClick: () => { step = i; render(); } }, `${i + 1}. ${s}`)));
    body.update([step, q, g.meter, g.teams, g.moleTicks, g.players], () => {
      if (step === 0) return finalScores(g);
      if (step === 1) return moles(g);
      if (step === 2) return winner(g);
      if (step === 3) return secrets();
      if (step === 4) return turkey();
      return win(`Discussion · question ${q + 1} of ${DEBRIEF_QUESTIONS.length}`, h('p.debrief-q', DEBRIEF_QUESTIONS[q]), { cls: 'reveal-win' });
    });
  }

  function finalScores(g) {
    const t = g.teams;
    const lean = g.meter > 5 ? 'usa' : g.meter < 5 ? 'ussr' : null;
    return win('Final scores', [
      meter(g.meter, rules, { big: true }),
      h('div.final-grid',
        ['usa', 'ussr'].map((id) => h('div.final-team', teamBadge(id), h('p', `Credibility ${t[id].credibility}`), h('p', `Budget left ${t[id].budget}`))),
        h('div.final-team', teamBadge('india'), h('p', `Development ${t.india.development}`))),
      h('p.big-type', lean ? `After Round 4 the meter leans ${TEAM_NAMES[lean]}. The moles' points come next.` : 'After Round 4 the meter is exactly in the middle. The moles\u2019 points come next.'),
    ], { cls: 'reveal-win' });
  }

  // The final meter with mole points, and the winners (src/rules.js finalOutcome).
  // Live from the facilitators' ticks, or the stored result once the game has ended.
  function winner(g) {
    const f = g.final || finalOutcome({ meter: g.meter, teams: g.teams }, molesFromGame(g), rules);
    const head = f.superpower === 'draw' ? 'DRAW' : `${TEAM_NAMES[f.superpower]} WINS`;
    return win('Mole points and winner', [
      h('div.final-meters', h('div', h('p.muted', 'Before mole points'), meter(f.meterBefore, rules)),
        h('div', h('p.muted', 'With mole points'), meter(f.meterAfter, rules, { big: true }))),
      h('ul.result-lines', f.lines.map((l) => h('li', l))),
      h('p.winner-line', head, f.indiaWins ? ' · INDIA WINS TOO' : ''),
    ], { cls: 'reveal-win' });
  }

  function moles(g) {
    const ms = Object.entries(g.players).filter(([, p]) => p.isMole);
    return win('The moles', h('div.mole-grid', ms.map(([code, p]) => h('div.mole-card',
      h('div.stamp', 'DECLASSIFIED'),
      h('p.mole-code', code), h('p', `On the ${TEAM_NAMES[p.team]} team, secretly working for the ${TEAM_NAMES[p.team === 'usa' ? 'ussr' : 'usa']}.`),
      h('p.muted', `Cables passed: ${Object.values(g.cables?.[p.team === 'usa' ? 'ussr' : 'usa'] || {}).length} · Hearing: ${hearingLine(g, p.team, code)}`),
      h('p', 'Sabotage goals:'),
      h('ul', (p.goals || []).map((id) => h('li', `${g.moleTicks?.[p.team]?.[id] ? '✔' : '✘'} ${rules.mole.sabotageGoals.find((x) => x.id === id)?.text || id}`)))))), { cls: 'reveal-win' });
  }

  function hearingLine(g, team, code) {
    const hr = g.hearing?.[team];
    if (!hr || hr.accused === undefined) return 'no hearing result';
    if (!hr.accused) return 'tie, nobody accused';
    return hr.accused === code ? 'caught by their team' : `team accused ${hr.accused}`;
  }

  function secrets() {
    const rows = [];
    for (const { n, title } of rules.rounds) {
      const r = getRound(n);
      if (!r?.classified) continue;
      for (const t of ['usa', 'ussr']) {
        const f = r.classified[t];
        const text = f.text.split(/\n\n+/).filter((p) => !p.includes('{{CODEWORD}}')).join(' ');
        rows.push(h('tr', h('td', `R${n} ${title}`), h('td', teamBadge(t)),
          h('td', h('b', f.title || 'Classified file'), h('p', text), f.item ? citation(f.item.citation) : null)));
      }
    }
    return win('Every secret', h('table.secret-table', h('thead', h('tr', h('th', 'Round'), h('th', 'File'), h('th', 'Secret'))), h('tbody', rows)), { cls: 'reveal-win' });
  }

  function turkey() {
    const d = getRound(4)?.debrief;
    const item = getRound(4)?.classified?.usa?.noCodeWord?.item;
    return win('The Turkey deal', h('div.reveal',
      h('p.big-type', d?.turkey || 'Round 4 content not loaded.'),
      item ? mediaBox(item, { small: true }) : (d?.turkeyCitation ? citation(d.turkeyCitation) : null),
      h('p.muted', 'It was in both Classified files with no code word, so nobody could expose it.')), { cls: 'reveal-win' });
  }

  render();
  return subscribe(render);
}
