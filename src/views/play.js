// Player view (every student; phone first, works on a laptop).
import { h, region } from '../ui/dom.js';
import { win, countdown, mediaBox, teamBadge, TEAM_NAMES, meter } from '../ui/retro.js';
import { store, subscribe } from '../store.js';
import { PHASE_INFO, playerScreen, isTutorial } from '../phases.js';
import { getRound } from '../content.js';
import { bindDraft } from '../ui/drafts.js';
import { decisionForm, indiaDeskForm, summarizeDecision } from './forms.js';
import { newsflashBlock, classifiedBlock, whatHappenedBlock, briefingBlock, questionFor } from '../ui/content-views.js';
import { submitReport, submitProposal, vote, hearingVote } from '../net/actions.js';

export function mountPlay(app) {
  const { rules } = store.content;
  const { code, team, room } = store.me;
  const sp = team !== 'india';
  let tab = 'now';
  let lastKey = '';

  const head = region('play-head');
  const main = region('play-main');
  const nav = h('nav.play-nav', { 'aria-label': 'Sections' },
    navBtn('now', 'Now'), navBtn('archive', 'Archive'), navBtn('role', 'Role card'));
  const page = h(`main.play.team-${team}`,
    h('header.play-top', head.el, h('div.play-clock', countdown())),
    main.el, nav);
  app.replaceChildren(page);

  function navBtn(id, label) {
    return h('button.nav-btn', { type: 'button', 'data-tab': id, onClick: () => { tab = id; main.reset(); render(); } }, label);
  }

  function render() {
    const g = store.game;
    const me = g.players[code];
    const key = `${g.phase}:${g.round}`;
    if (key !== lastKey) { lastKey = key; tab = 'now'; main.reset(); }
    for (const b of nav.children) b.setAttribute('aria-current', String(b.dataset.tab === tab));
    nav.querySelector('[data-tab="archive"]').disabled = !archiveOpen(g);

    head.update([g.phase, g.round], () => [
      h('div.play-id', teamBadge(team), h('b', ` ${code}`), h('span.job', ` · ${me.job}`)),
      h('div.play-phase', g.round ? `R${g.round} · ` : '', PHASE_INFO[g.phase].label),
    ]);

    main.update([tab, key, tab === 'now' ? screenData(g) : 0], () => {
      if (tab === 'archive') return archiveScreen(g);
      if (tab === 'role') return roleCard(g, me);
      return nowScreen(g, me);
    });
  }

  function archiveOpen(g) {
    return !['lobby', 'briefing'].includes(g.phase) && g.round > 0;
  }

  // Only the bits of state a screen shows, so typing isn't interrupted by unrelated updates.
  function screenData(g) {
    const s = playerScreen(g.phase, team);
    if (s === 'decide' || s === 'indiaScore') return [g.proposals?.[g.round]?.[team], g.teams[team], g.campaigns?.[g.round]];
    if (s === 'report') return !!g.answers?.[g.round]?.[code];
    if (s === 'hearing') return g.hearing?.[team]?.votes?.[code] || '';
    if (s === 'archive') return g.codeWords?.[team]?.[g.round] || '';
    if (s === 'results') return g.results?.[g.round];
    if (s === 'waitIndia') return g.decisions?.[g.round]?.[team];
    return 0;
  }

  function nowScreen(g, me) {
    const r = getRound(g.round);
    switch (playerScreen(g.phase, team)) {
      case 'waiting':
        return card('You’re in', [h('p', 'Waiting for the Host to start.'), h('p', 'Open your ', h('b', 'Role card'), ' below to see your job.')]);
      case 'briefing':
        return card(store.content.briefing?.title || 'Opening briefing', briefingBlock(store.content.briefing));
      case 'newsflash':
        return card(`NEWS FLASH · ${r.date}`, newsflashBlock(r, { big: true }), 'news');
      case 'archive':
        return [archiveDeck(g, r), questionBox(g, r)];
      case 'report':
        return reportScreen(g, r);
      case 'decide':
        return decideScreen(g, r);
      case 'waitIndia':
        return card('India is deciding', [h('p', 'India is scoring both campaigns and choosing aid.'), sentSummary(g)]);
      case 'indiaScore':
        return card('Propose India’s response', [
          h('p.muted', 'Your proposal goes to the India Desk. Only the terminal sends the official response.'),
          indiaDeskForm({ rules, round: g.round, phase: g.phase, draftKey: [room, code, g.round], decisions: g.campaigns?.[g.round] || g.decisions?.[g.round], aidOffers: r?.aidOffers, compact: true, onSubmit: (st) => send(() => submitProposal(st), 'Proposal sent to your terminal.') }),
        ]);
      case 'results': {
        const res = g.results?.[g.round] || g.results?.[1];
        return [card(`Results · Round ${g.round}`, [meter(g.meter, rules), h('ul.result-lines', (res?.lines || []).map((l) => h('li', l)))]),
          card('What really happened', whatHappenedBlock(r.whatHappened))];
      }
      case 'hearing':
        return hearingScreen(g);
      case 'waitHearing':
        return card('Loyalty hearing', h('p', 'The USA and USSR teams are voting on who their mole is. Watch the projector.'));
      case 'debrief':
        return card('Debrief', h('p.big-type', 'Eyes on the projector.'));
      default:
        return card('Game over', h('p', 'Thank you for playing.'));
    }
  }

  function archiveScreen(g) {
    const r = getRound(g.round);
    if (!archiveOpen(g) || !r) return card('Archive', h('p', 'The Archive unlocks at the first news flash.'));
    return [archiveDeck(g, r), g.phase === 'investigate' ? questionBox(g, r) : null];
  }

  function archiveDeck(g, r) {
    const items = [...r.archive[team]];
    const cards = items.map((it) => h('div.deck-card', mediaBox(it)));
    if (sp && r.classified?.[team] && !isTutorial(g.round, rules)) {
      cards.push(h('div.deck-card.classified-card', classifiedBlock(r.classified[team], { round: g.round, team })));
    }
    const dots = h('div.deck-dots', cards.map((_, i) => h('span.deck-dot', { 'data-i': i })));
    const deck = h('div.deck', { tabindex: '0', 'aria-label': 'Archive cards, swipe sideways' }, cards);
    const mark = () => {
      const i = Math.round(deck.scrollLeft / Math.max(1, deck.clientWidth));
      [...dots.children].forEach((d, j) => d.classList.toggle('on', i === j));
    };
    deck.addEventListener('scroll', mark, { passive: true });
    requestAnimationFrame(mark);
    return h('section.archive', h('h2.section-title', `Archive · ${cards.length} items`, h('span.swipe-hint', ' swipe ↔')), deck, dots);
  }

  function questionBox(g, r) {
    const ta = bindDraft(h('textarea', { rows: 3, 'aria-label': 'Your answer' }), room, code, g.round, 'analysis');
    return card('Analysis question', [h('p.question', questionFor(r, team)), ta, h('p.muted', 'Saved on this device as you type. You submit it in the Report phase.')]);
  }

  // Identical for every player, mole or not: same boxes, same labels, same button, same reply.
  function reportScreen(g, r) {
    const a = bindDraft(h('textarea', { rows: 3, 'aria-label': 'Analysis answer' }), room, code, g.round, 'analysis');
    const rep = bindDraft(h('textarea', { rows: 2, 'aria-label': 'Report', autocomplete: 'off', autocapitalize: 'off', spellcheck: false }), room, code, g.round, 'report');
    const sent = g.answers?.[g.round]?.[code];
    return card('Report', h('form.report-form', { onSubmit: (e) => { e.preventDefault(); send(() => submitReport(a.value, rep.value), 'Report received.'); } },
      sent ? h('p.sent-note', '✔ Report received. You can change it and send again until the phase ends.') : null,
      h('label', h('b', 'Analysis: '), questionFor(r, team)), a,
      h('label', h('b', 'Report: '), 'Anything to report? Name who you suspect, or type anything you noticed.'), rep,
      h('button.primary.big', { type: 'submit' }, 'Submit report')));
  }

  // Which Decide panel is open. Kept across re-renders, so a teammate's new proposal
  // does not close the form or vote list this student has open.
  // Also kept across a page refresh (sessionStorage), with the typed draft.
  const panelKey = () => `cw-panel-${room}-${code}-${store.game?.round}`;
  let decidePanel = null;
  let decidePanelRound = null;

  function decideScreen(g) {
    if (decidePanelRound !== g.round) { decidePanel = sessionStorage.getItem(panelKey()); decidePanelRound = g.round; }
    const props = g.proposals?.[g.round]?.[team] || {};
    const votes = {};
    for (const p of Object.values(props)) if (p.vote) votes[p.vote] = (votes[p.vote] || 0) + 1;
    const top = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
    const holder = h('div.propose-holder');
    const show = (which) => { decidePanel = which; sessionStorage.setItem(panelKey(), which); holder.replaceChildren(which === 'propose' ? proposeForm(g) : voteList(g, props, votes)); };
    if (decidePanel) show(decidePanel);
    const overlay = h('section.eyes-up', { role: 'status' },
      h('div.eyes-big', 'EYES UP'),
      h('p.eyes-sub', 'Discuss with your team.'),
      h('div.eyes-summary',
        sp ? h('p', `Budget ${g.teams[team].budget} · Credibility ${g.teams[team].credibility}`) : h('p', `Development ${g.teams.india.development}`),
        h('p', top ? `Leading proposal: ${top[0]} (${top[1]} vote${top[1] === 1 ? '' : 's'})` : 'No proposals yet.')),
      h('div.btn-row',
        h('button.big', { type: 'button', onClick: () => show('propose') }, sp ? 'Propose a decision' : 'Propose a broadcast'),
        h('button.big', { type: 'button', onClick: () => show('vote') }, 'Vote')));
    return [overlay, holder];
  }

  function proposeForm(g) {
    const r = getRound(g.round);
    return card('Your proposal', sp
      ? decisionForm({ rules, team, round: g.round, budget: g.teams[team].budget, draftKey: [room, code, g.round], compact: true, submitLabel: 'Send proposal to team', onSubmit: (st) => send(() => submitProposal(st), 'Proposal sent to your terminal.') })
      : indiaDeskForm({ rules, round: g.round, phase: g.phase, draftKey: [room, code, g.round], aidOffers: r?.aidOffers, compact: true, tab: 'broadcast', onSubmit: (st) => send(() => submitProposal(st), 'Proposal sent to your terminal.') }));
  }

  function voteList(g, props, votes) {
    const entries = Object.entries(props).filter(([, p]) => p.media || p.text || p.technique);
    if (!entries.length) return card('Vote', h('p', 'No proposals yet.'));
    return card('Vote for a proposal', h('div.vote-list', entries.map(([c, p]) => h('button.vote-btn', { type: 'button', onClick: () => send(() => vote(c), `Voted for ${c}.`) },
      h('b', c), h('span', sp ? summarizeDecision(rules, team, p) : `${p.technique}`), h('span.votes', `${votes[c] || 0} votes`)))));
  }

  function sentSummary(g) {
    const d = g.decisions?.[g.round]?.[team];
    return d ? h('p.muted', `Your team sent: ${summarizeDecision(rules, team, d)}`) : h('p.muted', 'Your team sent no order this round.');
  }

  function hearingScreen(g) {
    const mates = Object.entries(g.players).filter(([c, p]) => p.team === team && c !== code);
    return card('Loyalty hearing: who is the mole?', [
      h('p', 'Most votes is accused. A tie means nobody is. A correct accusation: +1 Credibility. A wrong one: −2.'),
      g.hearing?.[team]?.votes?.[code] ? h('p.sent-note', `✔ Your vote: ${g.hearing[team].votes[code]}. You can change it until the hearing ends.`) : null,
      h('form.hearing-form', { onSubmit: (e) => { e.preventDefault(); const v = e.target.querySelector('input[name=accuse]:checked')?.value; if (!v) return toast('Pick a name first.'); send(() => hearingVote(v), 'Vote received.'); } },
        h('div.opt-grid', mates.map(([c, p]) => h('label.opt', h('input', { type: 'radio', name: 'accuse', value: c }), h('span', `${c} · ${p.job}`)))),
        h('button.primary.big', { type: 'submit' }, 'Cast vote')),
    ]);
  }

  // Every player has the same hidden panel and the same button, so nobody can
  // tell the mole from a loyal player by looking at their screen.
  function roleCard(g, me) {
    const realTeam = team === 'usa' ? 'ussr' : 'usa';
    const secret = h('div.secret-orders', { hidden: true },
      me.isMole
        ? [h('p', h('b', `You are the mole. You secretly work for the ${TEAM_NAMES[realTeam]}.`)),
          h('p', 'Each round, find the code word in your team’s Classified file and type it in the Report box.'),
          h('p', 'Sabotage goals:'),
          h('ol', (me.goals || []).map((id) => h('li', rules.mole.sabotageGoals.find((x) => x.id === id)?.text || id))),
          h('p.muted', 'Never show this screen to anyone.')]
        : [h('p', h('b', `You are loyal to the ${TEAM_NAMES[team]}.`)),
          sp ? h('p', 'Someone on your team may be a mole working for the other side. Watch for anyone pushing strange choices. Name them in the Report box.') : h('p', 'India has no mole. Watch what the superpowers say, and what they leave out.'),
          h('p', 'Keep your Report box answers to yourself.'),
          h('p.muted', 'Never show this screen to anyone.')]);
    const btn = h('button.big', { type: 'button', onClick: () => { secret.hidden = !secret.hidden; btn.textContent = secret.hidden ? 'Show personal orders' : 'Hide personal orders'; } }, 'Show personal orders');
    return card('Role card', [
      h('dl.role',
        h('dt', 'Team'), h('dd', teamBadge(team)),
        h('dt', 'Code'), h('dd', code),
        h('dt', 'Job'), h('dd', me.job)),
      h('p.muted', 'Personal orders are private. Hold your phone close before you open them.'),
      btn, secret,
    ]);
  }

  render();
  return subscribe(render);
}

function card(title, body, cls = '') {
  return win(title, body, { cls: `play-card${cls ? ' ' + cls : ''}` });
}

async function send(fn, okText) {
  try {
    await fn();
    toast(okText);
  } catch (e) {
    toast(`Not sent: ${/permission/i.test(e.message) ? 'this phase is over, or your code is now used on another device.' : e.message}`);
  }
}

function toast(text) {
  const t = h('div.toast', { role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}
