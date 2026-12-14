// Printable backup folders: one sheet per team per round, built from the same content JSON.
// Use if the Wi-Fi or a device fails. Open #/folders (all) or #/folders?team=usa&round=2 (one).
import { h } from '../ui/dom.js';
import { store } from '../store.js';
import { TEAM_NAMES, mediaBox } from '../ui/retro.js';
import { getRound } from '../content.js';
import { newsflashBlock, classifiedBlock, whatHappenedBlock, briefingBlock, questionFor } from '../ui/content-views.js';

const BLANK = '______________ (facilitator writes the code word here)';

export function mountFolders(app, query = '') {
  const q = new URLSearchParams(query);
  const { rules, briefing } = store.content;
  const teams = q.get('team') ? [q.get('team')] : Object.keys(TEAM_NAMES);
  const rounds = q.get('round') ? [Number(q.get('round'))] : rules.rounds.map((r) => r.n);
  const sheets = [];

  if (!q.get('round')) {
    sheets.push(h('section.print-sheet.folder', h('p.folder-tag', 'BACKUP FOLDER · ALL TEAMS · OPENING BRIEFING'),
      h('h1', briefing?.title || 'Opening briefing'), briefingBlock(briefing)));
  }
  for (const n of rounds) {
    const r = getRound(n);
    const meta = rules.rounds.find((x) => x.n === n);
    for (const t of teams) {
      sheets.push(h('section.print-sheet.folder',
        h('p.folder-tag', `BACKUP FOLDER · ${TEAM_NAMES[t]} · ROUND ${n}`),
        h('h1', `Round ${n}: ${meta?.title || r.title} (${r.date})`),
        h('h2', 'News flash'), newsflashBlock(r),
        h('h2', 'Archive'), h('div.folder-items', r.archive[t].map((it) => mediaBox(it))),
        h('h2', 'Analysis question'), h('p.question', questionFor(r, t)),
        h('div.folder-lines', h('p', 'Answer: ______________________________________________'), h('p', '______________________________________________________'))));
      if (r.classified?.[t]) {
        sheets.push(h('section.print-sheet.folder.folder-secret',
          h('p.folder-tag', `SEALED · ${TEAM_NAMES[t]} · ROUND ${n} · give to the team at the news flash`),
          classifiedBlock(r.classified[t], { codeWord: BLANK })));
      }
    }
    sheets.push(h('section.print-sheet.folder',
      h('p.folder-tag', `FACILITATOR · ROUND ${n} · read out at Results`),
      h('h1', `Round ${n}: what really happened`), whatHappenedBlock(r.whatHappened, { small: false })));
  }

  app.replaceChildren(h('main.print',
    h('div.no-print.btn-row',
      h('button', { type: 'button', onClick: () => print() }, 'Print'),
      h('span', ` ${sheets.length} sheets. Each starts on a new page. Filter with #/folders?team=usa&round=2.`)),
    sheets));
  app.querySelectorAll('details').forEach((d) => { d.open = true; }); // transcripts print in full
}
