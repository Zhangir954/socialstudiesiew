// Entry point: loads content, reads the #/route, and mounts one of the views.
import '@fontsource/special-elite/400.css';
import '@fontsource/vt323/400.css';
import './vendor/98.css';
import './styles/base.css';
import './styles/host.css';
import './styles/terminal.css';
import './styles/play.css';

import { store, setState, subscribe } from './store.js';
import { loadContent } from './content.js';
import { fakeGame, parseDemoParams, teamOfCode } from './fake.js';
import { startTicker } from './ui/retro.js';
import { h } from './ui/dom.js';
import { parseRoute } from './router.js';
import { showLoading } from './views/loading.js';
import { loadSession } from './ui/drafts.js';
import { ensureAuth } from './net/firebase.js';
import { startMirror, rejoin, friendlyError } from './net/live.js';
import { mountJoin } from './views/join.js';
import { mountHost } from './views/host.js';
import { mountTerminal } from './views/terminal.js';
import { mountPlay } from './views/play.js';
import { mountDebrief } from './views/debrief.js';
import { mountPrint } from './views/print.js';
import { mountFolders } from './views/folders.js';

const app = document.getElementById('app');
let unmount = null;

let liveCtx = null; // { key, stop } while a live session is mirrored

const ROLE_OF_VIEW = { host: 'host', debrief: 'host', print: 'host', terminal: 'terminal', play: 'player' };

async function route() {
  const { view, query } = parseRoute();
  const demo = parseDemoParams(query);
  unmount?.();
  unmount = null;
  app.replaceChildren();
  document.body.dataset.view = view;
  const mounts = { host: mountHost, terminal: mountTerminal, play: mountPlay, debrief: mountDebrief, print: mountPrint, folders: mountFolders };

  if (view === 'join' || !mounts[view]) {
    unmount = mountJoin(app, { room: demo.room });
    return;
  }
  if (view === 'folders') {
    setState({ live: false, game: fakeGame(store.content.rules, { phase: 'lobby', round: 0 }), me: { role: 'host', room: '' } });
    unmount = mountFolders(app, query);
    return;
  }

  if (demo.demo) {
    // Demo mode: sample data, no database. Used for screenshots and for trying screens.
    stopLive();
    const rules = store.content.rules;
    const game = fakeGame(rules, { phase: demo.phase, round: demo.round ?? (demo.phase === 'briefing' || demo.phase === 'lobby' ? 0 : 2) });
    if (demo.paused) { game.paused = true; game.pausedRemaining = 95000; }
    let me;
    if (view === 'play') {
      const code = demo.code || 'USA-3';
      me = { role: 'player', room: 'KXPQ', code, team: teamOfCode(code) };
    } else if (view === 'terminal') {
      me = { role: 'terminal', room: 'KXPQ', team: demo.team || 'usa' };
    } else {
      me = { role: 'host', room: 'KXPQ' };
    }
    setState({ live: false, game, me, serverOffset: 0 });
    if (view !== 'print' && sessionStorage.getItem('cw-loaded-' + view) !== '1') {
      await showLoading(app, me);
      sessionStorage.setItem('cw-loaded-' + view, '1');
    }
    app.replaceChildren();
    unmount = mounts[view](app, query);
    return;
  }

  // Live mode: rejoin from the session saved on this device.
  const session = loadSession();
  if (!session || session.role !== ROLE_OF_VIEW[view]) {
    unmount = mountJoin(app, { room: session?.room, message: 'Join the game first.' });
    return;
  }
  try {
    await startLive(session, view);
  } catch (err) {
    stopLive();
    unmount = mountJoin(app, { room: session.room, message: friendlyError(err) });
    return;
  }
  app.replaceChildren();
  unmount = mounts[view](app, query);
}

async function startLive(session, view) {
  const key = JSON.stringify(session);
  if (liveCtx?.key === key && store.game) return;
  stopLive();
  const loading = view === 'print' ? Promise.resolve() : showLoading(app, session);
  await ensureAuth();
  if (session.role !== 'host') await rejoin(session);
  setState({ live: true, me: { ...session }, game: null, hostControl: null, kicked: false });
  const stop = startMirror(session);
  liveCtx = { key, stop };
  await Promise.all([loading, firstGame(session)]);
}

function firstGame(session) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`Room ${session.room} not found, or no connection.`)); }, 12000);
    const off = subscribe((s) => {
      if (s.game && s.game.players && Object.keys(s.game.players).length && (session.role !== 'host' || s.game.hostLock)) {
        clearTimeout(timer); off(); resolve();
      }
    });
  });
}

function stopLive() {
  liveCtx?.stop();
  liveCtx = null;
}

async function boot() {
  try {
    const content = await loadContent();
    setState({ content });
  } catch (err) {
    app.replaceChildren(h('div.window.w.fatal', h('div.title-bar', h('div.title-bar-text', 'Error')),
      h('div.window-body', h('p', 'Could not load game content: ', String(err.message)))));
    return;
  }
  startTicker();
  // A player whose code was released by the Host (or claimed on another device) goes back to Join.
  subscribe((st) => {
    if (st.kicked && liveCtx) {
      stopLive();
      setState({ kicked: false });
      unmount?.();
      unmount = mountJoin(app, { room: st.me?.room, message: 'This code is no longer linked to this device. Ask the Host, then join again.' });
    }
  });
  window.addEventListener('hashchange', route);
  route();
}

boot();
