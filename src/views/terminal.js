// Command terminal (one laptop per team): a retro desktop with icons that
// lock and unlock by phase. Only this device sends the team's official decision.
import { h, region } from '../ui/dom.js';
import { win, icon, countdown, mediaBox, teamBadge, TEAM_NAMES } from '../ui/retro.js';
import { store, subscribe } from '../store.js';
import { PHASE_INFO, unlockedIcons } from '../phases.js';
import { getRound } from '../content.js';
import { decisionForm, indiaDeskForm, summarizeDecision } from './forms.js';
import { newsflashBlock, classifiedBlock, whatHappenedBlock } from '../ui/content-views.js';
import { submitDecision, submitExpose, submitIndia } from '../net/actions.js';

const ICONS = [
  { id: 'telegrams', label: 'Telegrams' },
  { id: 'archive', label: 'Archive' },
  { id: 'classified', label: 'Classified', sp: true },
  { id: 'decision', label: 'Decision Order', sp: true },
  { id: 'indiaDesk', label: 'India Desk', india: true },
  { id: 'expose', label: 'Expose', sp: true },
  { id: 'cables', label: 'Intercepted Cables', sp: true },
  { id: 'results', label: 'Results' },
];

const UNLOCK_HINT = {
  archive: 'Unlocks at the news flash',
  classified: 'Unlocks at the news flash (Rounds 2–4)',
  decision: 'Unlocks in Decide',
  indiaDesk: 'Unlocks in Decide',
  expose: 'Unlocks in Decide',
  cables: 'Unlocks when you receive a cable',
  results: 'Unlocks at Results',
};

const DEFAULT_WIN = { newsflash: 'telegrams', investigate: 'archive', report: 'archive', decide: null, india: null, results: 'results' };

export function mountTerminal(app) {
  const { rules } = store.content;
  const team = store.me.team;
  const sp = team !== 'india';
  let open = 'telegrams';
  let lastPhaseKey = '';

  const iconsR = region('desk-icons');
  const winR = region('desk-window');
  const sideR = region('desk-side');
  const bar = region('taskbar-info');
  const desk = h('main.desktop',
    iconsR.el,
    h('div.desk-area', winR.el, sideR.el),
    h('footer.taskbar',
      h('div.taskbar-team', teamBadge(team), h('b', ` ${TEAM_NAMES[team].toUpperCase()} COMMAND`)),
      bar.el,
      h('div.taskbar-clock', h('span.tb-label', 'Phase ends'), countdown(), h('span.tb-sep', '|'), h('span', { 'data-clock': '' }))));
  desk.classList.add(`team-${team}`);
  app.replaceChildren(desk);

  function render() {
    const g = store.game;
    const unlocked = unlockedIcons(g.phase, g.round, team, rules, g);
    const phaseKey = `${g.phase}:${g.round}`;
    if (phaseKey !== lastPhaseKey) {
      lastPhaseKey = phaseKey;
      const def = g.phase === 'decide' ? (sp ? 'decision' : 'indiaDesk') : g.phase === 'india' ? (sp ? 'telegrams' : 'indiaDesk') : DEFAULT_WIN[g.phase];
      if (def && unlocked.has(def)) open = def;
      if (!unlocked.has(open)) open = 'telegrams';
      winR.reset(); sideR.reset();
    }

    iconsR.update([open, [...unlocked]], () => ICONS.filter((i) => (sp ? !i.india : !i.sp)).map((i) => {
      const locked = !unlocked.has(i.id);
      return h(`button.desk-icon${locked ? '.locked' : ''}${open === i.id ? '.active' : ''}`, {
        type: 'button', 'aria-disabled': String(locked), title: locked ? UNLOCK_HINT[i.id] : i.label,
        onClick: () => { if (!locked) { open = i.id; render(); } },
      }, h('span.icon-wrap', icon(i.id), locked ? h('span.lock', icon('lock', 18)) : null), h('span.icon-label', i.label));
    }));

    bar.update([g.phase, g.round, g.teams[team]], () => {
      const r = rules.rounds.find((x) => x.n === g.round);
      return [h('span', r ? `Round ${r.n}: ${r.title}` : 'Pre-game'), h('span.tb-phase', PHASE_INFO[g.phase].label),
        sp ? h('span', `Budget ${g.teams[team].budget} · Credibility ${g.teams[team].credibility}`) : h('span', `Development ${g.teams.india.development}`)];
    });

    winR.update([open, g.phase, g.round, open === 'cables' ? g.cables?.[team] : 0, open === 'results' ? g.results : 0,
      open === 'decision' ? g.decisions?.[g.round]?.[team] : 0, open === 'indiaDesk' ? [g.india?.[g.round], g.campaigns?.[g.round]] : 0,
      open === 'expose' ? g.exposes?.[g.round]?.[team] : 0, open === 'classified' ? g.codeWords?.[team] : 0], () => windowFor(open, g));
    const showSide = open === 'decision' || open === 'indiaDesk';
    sideR.el.hidden = !showSide;
    sideR.update(showSide ? [g.proposals?.[g.round]?.[team], g.players] : 'none', () => showSide ? proposalsPanel(g) : null);
  }

  function windowFor(id, g) {
    const r = getRound(g.round);
    const title = ICONS.find((i) => i.id === id)?.label;
    const close = [h('button', { 'aria-label': 'Close', onClick: () => { open = 'telegrams'; render(); } })];
    let body;
    switch (id) {
      case 'telegrams':
        body = h('div.telegrams',
          telegram('ORDERS', ordersFor(g.phase, team)),
          r ? telegram(`NEWS ${r.date}`, newsflashBlock(r)) : telegram('STANDBY', 'Waiting for the Host to start the game.'));
        break;
      case 'archive':
        body = r ? h('div.archive-grid', r.archive[team].map((it) => mediaBox(it))) : h('p', 'Empty.');
        break;
      case 'classified':
        body = classifiedBlock(r?.classified?.[team], { round: g.round, team });
        break;
      case 'decision':
        body = h('div', h('p.muted', 'Only this terminal can send the official order. Teammates’ proposals and votes are on the right.'),
          sentNote(g.decisions?.[g.round]?.[team], 'Decision Order sent'),
          decisionForm({ rules, team, round: g.round, budget: g.teams[team].budget, draftKey: [store.me.room, `term-${team}`, g.round], onSubmit: (st) => send(() => submitDecision(st), 'Decision Order sent.') }));
        break;
      case 'indiaDesk':
        body = h('div', sentNote(g.phase === 'india' ? g.india?.[g.round]?.scores && g.india[g.round] : g.india?.[g.round]?.broadcast, g.phase === 'india' ? 'India’s response sent' : 'Broadcast sent'),
          indiaDeskForm({ rules, round: g.round, phase: g.phase, draftKey: [store.me.room, 'term-india', g.round], decisions: g.campaigns?.[g.round] || g.decisions?.[g.round], aidOffers: r?.aidOffers, onSubmit: (st) => send(() => submitIndia(st), g.phase === 'india' ? 'India’s response sent.' : 'Broadcast sent.') }));
        break;
      case 'expose': {
        const word = h('input', { type: 'text', autocomplete: 'off', 'aria-label': 'Code word' });
        const ex = g.exposes?.[g.round]?.[team];
        body = h('form.expose', { onSubmit: (e) => { e.preventDefault(); if (word.value.trim()) send(() => submitExpose(word.value), 'Expose sent. The Host checks it when Decide ends.'); } },
          ex?.codeWord ? h('p.sent-note', `Expose sent with code word “${ex.codeWord}”. ${ex.result ? `Result: ${ex.result}.` : 'The Host checks it when Decide ends.'}`) : null,
          h('p', `Expose a ${TEAM_NAMES[team === 'usa' ? 'ussr' : 'usa']} lie. You need a code word from an Intercepted Cable for this round's secret.`),
          h('p.muted', 'It only works if they chose Spin or Lie. A wrong expose does nothing.'),
          h('label', 'Code word ', word),
          h('button.primary', { type: 'submit' }, 'Expose'));
        break;
      }
      case 'cables': {
        const list = Object.values(g.cables?.[team] || {});
        body = list.length ? h('div.telegrams', list.map((c) => telegram(`INTERCEPT · ROUND ${c.fromRound}`, c.text))) : h('p', 'No cables yet.');
        break;
      }
      case 'results': {
        const res = g.results?.[g.round] || g.results?.[g.round - 1];
        body = res ? h('div', h('ul.result-lines', res.lines.map((l) => h('li', l))),
          g.phase === 'results' && r ? whatHappenedBlock(r.whatHappened) : null)
          : h('p', 'No results yet.');
        break;
      }
      default: body = h('p', '');
    }
    return win(`${title} · ${TEAM_NAMES[team]}`, body, { cls: `desk-win win-${id}`, controls: close });
  }

  function proposalsPanel(g) {
    const props = g.proposals?.[g.round]?.[team] || {};
    const votes = {};
    for (const p of Object.values(props)) if (p.vote) votes[p.vote] = (votes[p.vote] || 0) + 1;
    const entries = Object.entries(props).filter(([, p]) => p.media || p.text || p.technique);
    return win('Team proposals · live', [
      entries.length ? entries.map(([code, p]) => h('div.proposal',
        h('div.prop-head', h('b', code), h('span.votes', `${votes[code] || 0} vote${votes[code] === 1 ? '' : 's'}`)),
        sp
          ? h('p', summarizeDecision(rules, team, p))
          : h('p', `Broadcast: ${p.technique || '?'} · Scores USA +${p.scoreUsa ?? '?'} / USSR +${p.scoreUssr ?? '?'} · Accept: ${(p.accept || []).join(', ') || 'none'}`),
        p.headline || p.text ? h('p.prop-text', `“${p.headline || p.text}”`) : null))
        : h('p.muted', 'No proposals yet. Teammates propose from their phones.'),
    ], { cls: 'side-win' });
  }

  render();
  return subscribe(render);
}

function sentNote(done, label) {
  if (!done) return null;
  return h('p.sent-note', `✔ ${label}. You can send again until the phase ends; the last one counts.`);
}

async function send(fn, okText) {
  try {
    await fn();
    toast(okText);
  } catch (e) {
    toast(`Not sent: ${/permission/i.test(e.message) ? 'this phase is over or this laptop is no longer the terminal.' : e.message}`);
  }
}

function toast(text) {
  const t = h('div.toast', { role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
}

function telegram(head, text) {
  return h('div.telegram', h('div.telegram-head', head), typeof text === 'string' ? h('p.typewriter', text) : text);
}

export function ordersFor(phase, team) {
  const sp = team !== 'india';
  return {
    lobby: 'Stand by. Choose one laptop as your command terminal and keep it here.',
    briefing: 'Read the opening briefing with your team.',
    newsflash: 'News just in. Folders are unlocking.',
    investigate: sp ? 'Read your Archive and the Classified file. Decide what the public should hear.' : 'Read your Archive. Think about what India needs from both sides.',
    report: 'Every player submits the Report screen on their own phone now.',
    decide: sp ? 'Discuss. Pick the best proposal and send ONE Decision Order from this terminal.' : 'Write your All India Radio broadcast and send it from this terminal.',
    india: sp ? 'India is deciding. Wait for the results.' : 'Score both campaigns, choose which aid to accept, then send.',
    results: 'Results are on the projector.',
    hearing: sp ? 'Loyalty hearing: every player votes on their own phone.' : 'The superpowers are holding loyalty hearings.',
    debrief: 'Debrief: eyes on the projector.',
    ended: 'Game over. Thank you.',
  }[phase];
}
