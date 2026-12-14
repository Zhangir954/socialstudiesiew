// Print view: code slips, team PINs and a one-page "How to run this" sheet.
// Phase A uses demo codes; Phase C prints the codes the Host generated.
import { h } from '../ui/dom.js';
import { store } from '../store.js';
import { TEAM_NAMES } from '../ui/retro.js';
import { joinUrl } from '../router.js';

export function mountPrint(app) {
  const g = store.game;
  const room = store.me.room;
  const keyOf = (code) => Object.keys(g.keys?.[code] || {})[0];
  const pinOf = (t) => Object.keys(g.pins?.[t] || {})[0] || g.teamPins?.[t] || '0000';
  const slips = Object.entries(g.players).map(([code, p]) => h('div.slip',
    h('div.slip-room', `Room ${room}`), h('div.slip-code', keyOf(code) ? `${code}-${keyOf(code)}` : code), h('div.slip-meta', `${TEAM_NAMES[p.team]} · ${p.job}`),
    h('div.slip-url', joinUrl(room))));
  const pins = Object.keys(TEAM_NAMES).map((t) => h('div.pin-card',
    h('h2', `${TEAM_NAMES[t]} command terminal`), h('p.pin', `PIN ${pinOf(t)}`),
    h('p', `Room ${room}. On the join screen choose “Team command terminal”, pick ${TEAM_NAMES[t]} and type this PIN.`)));
  app.replaceChildren(h('main.print',
    h('div.no-print.btn-row', h('button', { type: 'button', onClick: () => print() }, 'Print'), h('span', ' Three pages: code slips, team PINs, how to run this.')),
    h('section.print-sheet', h('h1', 'Personal code slips (cut along the lines)'), h('div.slips', slips)),
    h('section.print-sheet', h('h1', 'Team PINs (give to each team’s terminal)'), pins),
    h('section.print-sheet', h('h1', 'How to run this'),
      h('ol.howto',
        h('li', 'Host laptop on the projector: open the site, choose Host, create the game.'),
        h('li', 'Hand out one code slip per student. Each team picks one laptop as its command terminal and enters its PIN.'),
        h('li', 'Students open the site on their own device, type the room code and their personal code.'),
        h('li', 'Check the roster: every dot green. Then press “Next phase”.'),
        h('li', 'The Host button always says what the next phase will do. Use Pause and +1 minute when needed.'),
        h('li', 'If a terminal dies: another laptop joins as terminal with the team PIN, or use Manual mode on the Host.'),
        h('li', 'Day 2: open the Host, choose Resume game with the same room code.'),
        h('li', 'End with the Debrief reveal.')),
      h('p.muted', 'Full script: FACILITATOR_GUIDE.md in the project.'))));
}
