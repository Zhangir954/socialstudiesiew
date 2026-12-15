// Host view (projector, 1366x768 and up). The Host is the only referee.
import QRCode from 'qrcode';
import { h, region } from '../ui/dom.js';
import { win, meter, bar, countdown, teamBadge, mediaBox, TEAM_NAMES } from '../ui/retro.js';
import { store, setState, subscribe, timeLeft, serverNow } from '../store.js';
import { PHASE_INFO, describeNext, nextPhase, phaseMinutes } from '../phases.js';
import { getRound } from '../content.js';
import { joinUrl, go } from '../router.js';
import { newsflashBlock, whatHappenedBlock, briefingBlock } from '../ui/content-views.js';
import * as ref from '../net/referee.js';
import { molesFromGame, suggestSabotage } from '../rules.js';
import { claimHost } from '../net/live.js';
import { decisionForm, indiaDeskForm } from './forms.js';
import { clearSession } from '../ui/drafts.js';

const TEAMS = ['usa', 'ussr', 'india'];

export function mountHost(app) {
  const rules = store.content.rules;
  const room = store.me.room;

  // ---- top strip ----
  const qr = h('canvas.qr', { 'aria-label': `QR code to join room ${room}` });
  QRCode.toCanvas(qr, joinUrl(room), { margin: 1, width: 104, color: { dark: '#000', light: '#fff' } }).catch(() => {});
  const roomBox = h('div.host-room', h('div.room-label', 'ROOM'), h('div.room-code', room), qr);

  const phaseBox = region('host-phase');
  const clock = h('div.host-clock', countdown('huge'), h('div.paused-flag', 'PAUSED'));
  const nextDesc = h('p.next-desc');
  let showWhat = null; // { round } while the Results window shows "What really happened"
  const nextBtn = h('button.next-btn', { type: 'button', onClick: () => act('next') }, 'Next phase ▶');
  const lockBar = region('host-lockbar');
  const pauseBtn = h('button', { type: 'button', onClick: () => act('pause') }, 'Pause');
  const controls = h('div.host-controls',
    h('div.btn-row', pauseBtn, h('button', { type: 'button', onClick: () => act('plus') }, '+1 minute')),
    nextBtn,
    nextDesc);

  // ---- main panels ----
  const centre = region('host-centre');
  const meterR = region('host-meter');
  const scores = region('host-scores');
  const roster = region('roster');
  const status = region('phase-status');
  const logR = region('log');

  const top = h('header.host-top', roomBox, phaseBox.el, clock, controls);
  const left = h('section.host-left', centre.el,
    win('Influence meter: who does India lean toward?', meterR.el, { cls: 'meter-win' }),
    win('Scoreboard', scores.el, { cls: 'scores-win' }));
  const right = h('section.host-right',
    win('Roster', [roster.el, status.el], { cls: 'roster-win' }),
    win('Facilitator log (not for students)', logR.el, { cls: 'fac log-win' }));

  const toolbar = h('footer.host-toolbar',
    h('button', { type: 'button', onClick: () => openDialog(setupDialog()) }, 'Setup and codes'),
    h('button', { type: 'button', onClick: () => openDialog(manualDialog()) }, 'Manual mode'),
    h('button', { type: 'button', onClick: () => openDialog(moleDialog()) }, 'Mole scoring'),
    h('button', { type: 'button', onClick: () => (store.live ? go('debrief') : go('debrief', 'demo&phase=debrief&round=4')) }, 'Debrief reveal'),
    h('span.spacer'),
    h('button', { type: 'button', onClick: () => { if (confirm('Leave this screen to resume another game? This game keeps running.')) go('join'); } }, 'Resume game'),
    h('button', { type: 'button', onClick: () => { if (confirm('Start a NEW game? This room stays in the database, but this computer leaves it.')) { clearSession(); go('join'); } } }, 'New game'),
    h('label.toggle', h('input', { type: 'checkbox', onChange: (e) => document.body.classList.toggle('projector-clean', e.target.checked) }), ' Hide facilitator panels'));

  const page = h('main.host', lockBar.el, top, h('div.host-main', left, right), toolbar);
  app.replaceChildren(page);

  function render() {
    const g = store.game;
    const r = getRound(g.round);
    const roundMeta = rules.rounds.find((x) => x.n === g.round);
    document.body.classList.toggle('is-paused', !!g.paused);
    pauseBtn.textContent = g.paused ? 'Resume clock' : 'Pause';
    const readOnly = store.live && store.hostControl !== 'active';
    document.body.classList.toggle('host-readonly', readOnly);
    for (const b of [pauseBtn, nextBtn, ...controls.querySelectorAll('button')]) b.disabled = readOnly;
    nextBtn.disabled = readOnly || !!store.hostBusy || !nextPhase(g.phase, g.round, rules);
    nextBtn.textContent = store.hostBusy ? 'Working…' : 'Next phase ▶';
    lockBar.update([readOnly, store.online], () => readOnly
      ? h('div.lock-bar', h('b', 'READ-ONLY: '), 'another Host tab or computer controls this game. ',
        h('button', { type: 'button', onClick: () => claimHost(room, store.me.hostKey).catch((e) => alert(`Could not take over: ${e.message}`)) }, 'Take over'))
      : store.live && store.online === false ? h('div.lock-bar.offline', 'Connection lost. Reconnecting… (the game keeps its state)') : null);

    phaseBox.update([g.phase, g.round], () => [
      h('div.round-line', roundMeta ? `ROUND ${roundMeta.n} of ${rules.rounds.length} · ${roundMeta.title} (${roundMeta.date})${roundMeta.tutorial ? ' · tutorial' : ''}` : g.phase === 'hearing' ? 'DAY 2' : 'PRE-GAME'),
      h('div.phase-name', PHASE_INFO[g.phase].label.toUpperCase()),
      h('div.phase-short', PHASE_INFO[g.phase].short),
    ]);
    nextDesc.textContent = describeNext(g.phase, g.round, rules);

    centre.update([g.phase, g.round, g.results?.[g.round], showWhat], () => centrePanel(g, r));
    meterR.update(g.meter, () => meter(g.meter, rules, { big: true }));
    scores.update(g.teams, () => scoreboard(g));
    roster.update([g.players, g.teams], () => rosterPanel(g));
    status.update([g.phase, g.round, g.answers, g.proposals, g.decisions, g.india, g.players, g.hearing], () => statusPanel(g));
    logR.update(g.log, () => h('ol.log-list', Object.values(g.log || {}).sort((a, b) => b.t - a.t)
      .map((e) => h('li', h('time', new Date(e.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })), ' ', e.text))));
  }

  function centrePanel(g, r) {
    if (g.phase === 'lobby') {
      const big = h('canvas.qr-big');
      QRCode.toCanvas(big, joinUrl(room), { margin: 1, width: 220 }).catch(() => {});
      return win('How to join', h('div.lobby-join',
        h('div', h('p.lobby-step', '1. Open the game website on your phone or laptop.'),
          h('p.lobby-step', '2. Room code: ', h('b.room-inline', room)),
          h('p.lobby-step', '3. Type your personal code from your paper slip.'),
          h('p.lobby-url', joinUrl(room))),
        big), { cls: 'news-win' });
    }
    if (g.phase === 'results' && r) {
      // Spec: show the new scores, THEN the "What really happened" card (one click).
      if (showWhat?.round === g.round) {
        return win(`What really happened · Round ${g.round}`, h('div.results-host.what',
          whatHappenedBlock(r.whatHappened),
          h('button', { type: 'button', onClick: () => { showWhat = null; render(); } }, '◀ Scores')), { cls: 'news-win' });
      }
      const res = g.results?.[g.round] || (store.live ? null : g.results?.[1]);
      return win(`Results: Round ${g.round}`, h('div.results-host',
        resultColumns(res?.lines, h('button', { type: 'button', onClick: () => { showWhat = { round: g.round }; render(); } }, 'What really happened ▶'))), { cls: 'news-win' });
    }
    if (g.phase === 'hearing') {
      return win('Loyalty hearing', h('div.newsflash', h('p', 'Each superpower team votes on its phones: who is the mole?'),
        h('p', 'Most votes is accused. A tie means nobody is accused.')), { cls: 'news-win' });
    }
    if (g.phase === 'briefing') {
      return win(store.content.briefing?.title || 'Opening briefing', briefingBlock(store.content.briefing), { cls: 'news-win' });
    }
    return win(`NEWS FLASH · ${r?.date || ''}`, h('div.newsflash', newsflashBlock(r, { big: true })), { cls: 'news-win' });
  }

  function scoreboard(g) {
    const t = g.teams;
    const sp = (id) => h(`div.score-team.st-${id}`, h('h3', teamBadge(id)),
      bar('Credibility', t[id].credibility, rules.start.credibilityMax, id),
      bar('Budget', t[id].budget, 20, id));
    return h('div.score-grid', sp('usa'), sp('ussr'),
      h('div.score-team.st-india', h('h3', teamBadge('india')),
        bar('Development', t.india.development, 10, 'india'),
        h('p.goal', `India wins with meter ${rules.win.indiaMeterMin}–${rules.win.indiaMeterMax} and Development ${rules.win.indiaDevelopmentMin}+`)));
  }

  function rosterPanel(g) {
    return h('div.roster-grid', TEAMS.map((team) => {
      const codes = Object.entries(g.players).filter(([, p]) => p.team === team);
      const t = g.teams[team];
      const termTxt = !t.terminalUid ? ' ○ no terminal' : t.terminalConnected === false ? ' ◌ terminal offline' : ' ● terminal';
      return h('div.roster-col',
        h('h4', teamBadge(team), h('span.term', termTxt)),
        h('ul', codes.map(([code, p]) => h('li', { title: p.connected ? 'online' : 'offline' },
          h(`span.dot.${p.connected && (p.uid || !store.live) ? 'on' : 'off'}`, { 'aria-label': p.connected ? 'online' : 'offline' }),
          h('b', code), h('span.job', p.job)))));
    }));
  }

  function statusPanel(g) {
    const n = Object.keys(g.players).length;
    const r = g.round;
    let txt = '';
    if (g.phase === 'report' || g.phase === 'investigate') txt = `Reports in: ${Object.keys(g.answers?.[r] || {}).length}/${n}`;
    else if (g.phase === 'decide') txt = `Decision Orders: ${['usa', 'ussr'].map((t) => `${TEAM_NAMES[t]} ${g.decisions?.[r]?.[t] ? '✔' : '…'}`).join('  ')} · India broadcast ${g.india?.[r]?.broadcast ? '✔' : '…'}`;
    else if (g.phase === 'india') txt = `India response: ${g.india?.[r]?.scores ? 'sent ✔' : 'waiting…'}`;
    else if (g.phase === 'lobby') txt = `Joined: ${Object.values(g.players).filter((p) => p.connected && (p.uid || !store.live)).length}/${n}`;
    else if (g.phase === 'hearing') txt = `Hearing votes: ${['usa', 'ussr'].map((t) => `${TEAM_NAMES[t]} ${Object.keys(g.hearing?.[t]?.votes || {}).length}`).join('  ')}`;
    return txt ? h('p.status-line', txt) : null;
  }

  // ---- facilitator dialogs ----
  // Results lines in two columns (the first is the meter summary, in bold); the button
  // sits at the foot of the right column so nothing is covered on a 768-px projector.
  function resultColumns(lines, button) {
    if (!lines) return h('p', 'Calculating…', button);
    const half = Math.ceil(lines.length / 2);
    const li = (l, i) => h(i === 0 ? 'li.meter-line' : 'li', l);
    return h('div.result-cols',
      h('ul.result-lines', lines.slice(0, half).map(li)),
      h('div', h('ul.result-lines', lines.slice(half).map((l, i) => li(l, i + half))), h('div.what-row', button)));
  }

  function setupDialog() {
    const g = store.game;
    const live = store.live;
    const keyOf = (code) => Object.keys(g.keys?.[code] || {})[0] || '';
    const pinOf = (t) => Object.keys(g.pins?.[t] || {})[0] || '••••';
    const pins = h('span.pins', { hidden: true }, TEAMS.map((t) => `${TEAM_NAMES[t]} ${pinOf(t)}`).join('   '));
    const cwInput = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'Code words file' });
    const cwMsg = h('span.muted');
    cwInput.addEventListener('change', async () => {
      try {
        const res = await ref.loadCodeWords(JSON.parse(await cwInput.files[0].text()));
        cwMsg.textContent = `${res.ok} code words match the content.${res.bad.length ? ` Not matching: ${res.bad.join(', ')}.` : ''}`;
      } catch (e) { cwMsg.textContent = `Could not read the file: ${e.message}`; }
    });
    const loaded = Object.values(g.codeWords || {}).reduce((n, t) => n + Object.keys(t || {}).length, 0);
    return win('Setup: codes, jobs, moles (do not project)', [
      h('p.warn', 'Turn the projector off or tick "Hide facilitator panels" before opening this.'),
      live ? h('p', 'Host key (to resume this game on another computer): ', h('b.mono', store.me.hostKey || '(saved on the computer that created the game)')) : null,
      h('div.btn-row',
        h('button', { type: 'button', disabled: live && g.phase !== 'lobby', onClick: () => { if (!live || confirm('Make new codes, PINs and moles? Printed slips stop working.')) ref.regenerate(); } }, 'New codes and PINs'),
        h('button', { type: 'button', onClick: () => window.open(live ? '#/print' : '#/print?demo', '_blank') }, 'Print slips, PINs and how-to')),
      h('table.setup-table', h('thead', h('tr', h('th', 'Code'), h('th', 'Team'), h('th', 'Job'), h('th', 'Mole'), h('th', 'Device'))),
        h('tbody', Object.entries(g.players).map(([code, p]) => {
          const job = h('input.job-input', { type: 'text', value: p.job || '', 'aria-label': `${code} job` });
          job.addEventListener('change', () => ref.setJob(code, job.value));
          return h('tr', h('td.mono', live ? `${code}-${keyOf(code)}` : code), h('td', TEAM_NAMES[p.team]), h('td', job),
            h('td', p.team === 'india' ? '—' : h('input', { type: 'radio', name: `mole-${p.team}`, checked: p.isMole, 'aria-label': `${code} is the mole`, onChange: () => ref.setMole(p.team, code) })),
            h('td', p.uid ? [p.connected ? 'online ' : 'offline ', h('button.small', { type: 'button', onClick: () => { if (confirm(`Release ${code}? The student can then join again from a new device.`)) ref.releaseCode(code); } }, 'Release')] : 'not joined'));
        }))),
      h('p', 'Team PINs: ', pins, ' ', h('button', { type: 'button', onClick: (e) => { pins.hidden = !pins.hidden; e.target.textContent = pins.hidden ? 'Show' : 'Hide'; } }, 'Show'),
        ' ', TEAMS.map((t) => (g.teams[t].terminalUid ? h('button.small', { type: 'button', onClick: () => { if (confirm(`Release the ${TEAM_NAMES[t]} terminal?`)) ref.releaseTerminal(t); } }, `Release ${TEAM_NAMES[t]} terminal`) : null))),
      h('fieldset', h('legend', 'Sabotage goals (2 per mole, picked at random; change them here)'),
        molesFromGame(g).map((m) => {
          const sel = (i) => {
            const el = h('select', { 'aria-label': `${m.code} goal ${i + 1}` }, rules.mole.sabotageGoals.map((x) => h('option', { value: x.id, selected: m.goals[i] === x.id }, x.text)));
            el.addEventListener('change', () => {
              const goals = [...m.goals];
              goals[i] = el.value;
              if (goals[0] === goals[1]) return alert('Pick two different goals.');
              act('goals', { code: m.code, goals });
            });
            return el;
          };
          return h('p', h('b', `${m.code}: `), sel(0), ' ', sel(1));
        })),
      h('fieldset', h('legend', 'Code words'),
        h('p', `Loaded: ${loaded} of 6. Choose the file private/codewords.json from the project folder (it is never put on the website).`),
        cwInput, ' ', cwMsg),
    ], { cls: 'dialog-win setup-win' });
  }
  function manualDialog() {
    const g = store.game;
    const holder = h('div');
    const sel = h('select', TEAMS.map((t) => h('option', { value: t }, TEAM_NAMES[t])));
    const show = () => {
      const team = sel.value;
      const done = () => { holder.replaceChildren(h('p', 'Sent.')); };
      holder.replaceChildren(team === 'india'
        ? indiaDeskForm({ rules, round: g.round, phase: g.phase, decisions: g.campaigns?.[g.round] || g.decisions?.[g.round], aidOffers: getRound(g.round)?.aidOffers, onSubmit: (st) => ref.manualIndia(st).then(done) })
        : decisionForm({ rules, team, round: g.round, budget: g.teams[team].budget, submitLabel: `Send ${TEAM_NAMES[team]} decision`, onSubmit: (st) => ref.manualDecision(team, st).then(done) }));
    };
    sel.addEventListener('change', show);
    show();
    return win('Manual mode: enter a team decision', [
      h('p', 'Use this if a team terminal dies. It writes the decision as if the terminal sent it, and the log says so.'),
      h('label', 'Team ', sel), holder,
    ], { cls: 'dialog-win' });
  }
  function moleDialog() {
    const g = store.game;
    const goalText = (id) => rules.mole.sabotageGoals.find((x) => x.id === id)?.text || id;
    return win('Mole scoring (hidden until debrief)', [
      h('p.warn', 'Turn the projector off or tick "Hide facilitator panels" before opening this: it names the moles.'),
      h('p', 'Tick each sabotage goal a mole completes. Code words used are counted automatically. Nothing here is shown to students until the debrief.'),
      ...molesFromGame(g).map((m) => {
        const hint = suggestSabotage(m.team, g.decisions);
        return h('fieldset', h('legend', `${TEAM_NAMES[m.team]} mole: ${m.code}`),
          h('p.muted', `Code words used (successful Exposes by the ${TEAM_NAMES[m.team === 'usa' ? 'ussr' : 'usa']}): ${m.codeWordUses}`),
          m.goals.map((id) => h('label.check',
            h('input', { type: 'checkbox', checked: !!g.moleTicks?.[m.team]?.[id], onChange: (e) => act('tick', { team: m.team, id, on: e.target.checked }) }),
            ' ', goalText(id),
            hint[id] === true ? h('span.muted', ' (the decisions suggest: done)') : hint[id] === false ? h('span.muted', ' (the decisions suggest: not yet)') : h('span.muted', ' (facilitators judge)'))));
      }),
    ], { cls: 'dialog-win' });
  }
  function openDialog(content) {
    const d = h('dialog.modal', content, h('form', { method: 'dialog' }, h('button', 'Close')));
    document.body.append(d);
    d.addEventListener('close', () => d.remove());
    d.showModal();
  }

  // ---- Host actions: database writes when live, local changes in demo mode ----
  async function act(kind, arg) {
    const g = store.game;
    if (store.live) {
      try {
        if (kind === 'tick') await ref.tickGoal(arg.team, arg.id, arg.on);
        else if (kind === 'goals') await ref.setGoals(arg.code, arg.goals);
        else if (kind === 'pause') await ref.togglePause();
        else if (kind === 'plus') await ref.addMinute();
        else if (kind === 'next') {
          const n = nextPhase(g.phase, g.round, rules);
          await ref.advance({ phase: g.phase, round: g.round });
          if (n?.phase === 'debrief') go('debrief');
        }
      } catch (e) {
        alert(`Could not do that: ${e.message}`);
      }
      return;
    }
    const d = { ...g };
    if (kind === 'tick') {
      d.moleTicks = { ...d.moleTicks, [arg.team]: { ...d.moleTicks?.[arg.team], [arg.id]: arg.on || undefined } };
    } else if (kind === 'goals') {
      d.players = { ...d.players, [arg.code]: { ...d.players[arg.code], goals: arg.goals } };
    } else if (kind === 'pause') {
      if (d.paused) { d.paused = false; d.phaseEndsAt = serverNow() + (d.pausedRemaining || 0); }
      else { d.pausedRemaining = timeLeft(d); d.paused = true; }
    } else if (kind === 'plus') {
      if (d.paused) d.pausedRemaining += 60000; else d.phaseEndsAt += 60000;
    } else if (kind === 'next') {
      const n = nextPhase(d.phase, d.round, rules);
      if (!n) return;
      if (n.phase === 'debrief') return go('debrief', 'demo&phase=debrief&round=4');
      Object.assign(d, n, { paused: false, phaseEndsAt: serverNow() + phaseMinutes(n.phase, n.round, rules) * 60000 });
    }
    setState({ game: d });
  }

  render();
  return subscribe(render);
}
