// Join screen (all devices): room code + "player", "command terminal" or "Host".
import { h } from '../ui/dom.js';
import { win, TEAM_NAMES } from '../ui/retro.js';
import { go } from '../router.js';
import { loadSession, saveSession } from '../ui/drafts.js';
import { store } from '../store.js';
import { createGame, claimHost, joinPlayer, joinTerminal, friendlyError } from '../net/live.js';
import { ensureAuth } from '../net/firebase.js';

export function mountJoin(app, { room: presetRoom, message } = {}) {
  const saved = loadSession();
  let mode = 'player';

  const room = h('input', {
    id: 'room', type: 'text', inputMode: 'text', autocomplete: 'off', autocapitalize: 'characters',
    maxLength: 4, placeholder: 'ABCD', value: presetRoom || saved?.room || '', class: 'code-input',
    'aria-label': 'Room code (4 letters)',
  });
  room.addEventListener('input', () => { room.value = room.value.toUpperCase().replace(/[^A-Z]/g, ''); });

  const personal = h('input', { id: 'personal', type: 'text', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'USA-3-K7P', class: 'code-input', 'aria-label': 'Personal code' });
  personal.addEventListener('input', () => { personal.value = personal.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ''); });
  const teamSel = h('select', { id: 'team', 'aria-label': 'Team' }, Object.entries(TEAM_NAMES).map(([id, n]) => h('option', { value: id }, n)));
  const pin = h('input', { id: 'pin', type: 'text', inputMode: 'numeric', maxLength: 4, placeholder: '0000', class: 'code-input', 'aria-label': 'Team PIN (4 digits)', autocomplete: 'off' });
  const err = h('p.error', { role: 'alert' }, message || '');
  const hostKey = h('input', { id: 'hostkey', type: 'text', autocomplete: 'off', autocapitalize: 'characters', maxLength: 6, placeholder: 'host key', class: 'code-input', 'aria-label': 'Host key (6 characters)', value: saved?.role === 'host' ? saved.hostKey || '' : '' });

  const panels = {
    player: h('div.field-group', h('label', { for: 'personal' }, 'Your personal code (on your paper slip)'), personal),
    terminal: h('div.field-group',
      h('label', { for: 'team' }, 'Team'), teamSel,
      h('label', { for: 'pin' }, 'Team PIN (4 digits)'), pin),
    host: h('div.field-group', h('p', 'Leave the room code empty to create a new game on this computer (the projector). To resume a game, type its room code and the host key from the Setup screen.'),
      h('label', { for: 'hostkey' }, 'Host key (only to resume)'), hostKey),
  };
  const holder = h('div');
  const tabs = h('div.choice-row', { role: 'tablist' },
    choice('player', "I'm a player"), choice('terminal', 'Team command terminal'), choice('host', 'Host'));

  function choice(id, label) {
    return h('button.choice', { type: 'button', role: 'tab', 'data-mode': id, onClick: () => setMode(id) }, label);
  }
  function setMode(m) {
    mode = m;
    for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.mode === m));
    holder.replaceChildren(panels[m]);
    submit.textContent = m === 'host' ? (room.value.length === 4 ? 'Resume game' : 'Create game') : 'Join';
    err.textContent = '';
  }
  room.addEventListener('input', () => { if (mode === 'host') submit.textContent = room.value.length === 4 ? 'Resume game' : 'Create game'; });

  const submit = h('button.primary.big', { type: 'submit' }, 'Join');
  async function doJoin() {
    const r = room.value;
    if (mode !== 'host' && r.length !== 4) throw new Error('Room code is 4 letters (on the projector).');
    if (mode === 'player') {
      await joinPlayer(r, personal.value);
      return go('play');
    }
    if (mode === 'terminal') {
      await joinTerminal(r, teamSel.value, pin.value);
      return go('terminal');
    }
    if (r.length === 4) {
      await ensureAuth();
      const key = hostKey.value.toUpperCase();
      await claimHost(r, key || undefined);
      saveSession({ role: 'host', room: r, hostKey: key || (saved?.room === r ? saved.hostKey : undefined) });
      return go('host');
    }
    await createGame(store.content.rules);
    return go('host');
  }

  const form = h('form', {
    onSubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      submit.disabled = true;
      try {
        await doJoin();
      } catch (ex) {
        err.textContent = friendlyError(ex);
      } finally {
        submit.disabled = false;
      }
    },
  },
  h('div.field-group', h('label', { for: 'room' }, 'Room code'), room),
  tabs, holder, err, submit);

  const page = h('main.join-page',
    win('COLD WAR MEDIA DESK — Sign in', [
      h('p.join-lead', 'How did media influence the Cold War in different countries?'),
      form,
      h('p.demo-note', h('a', { href: '#/host?demo&phase=lobby' }, 'Demo screens'), ' (sample data, no database).'),
    ], { cls: 'join-window' }));
  app.replaceChildren(page);
  setMode(mode);
  if (message) err.textContent = message;
  return () => {};
}
