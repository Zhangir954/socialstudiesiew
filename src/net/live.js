// Live game: create/join/rejoin a room, keep presence, keep the Host lock, and mirror
// the parts of games/{room} this device may read into store.game (same shape as src/fake.js).
import {
  ref, get, set, update, onValue, onDisconnect, serverTimestamp,
} from 'firebase/database';
import { firebase, ensureAuth, uid } from './firebase.js';
import { store, setState, serverNow, subscribe } from '../store.js';
import { saveSession } from '../ui/drafts.js';
import { randomRoom, randomKey, randomHostKey, randomPin } from './crypto.js';
import { pickGoals } from '../rules.js';

const TEAMS = ['usa', 'ussr', 'india'];
const ROUNDS = [1, 2, 3, 4];
export const HEARTBEAT_MS = 5000;
export const STALE_MS = 20000;

const r = (path) => ref(firebase().db, path);
const G = (room, path = '') => r(`games/${room}${path ? '/' + path : ''}`);

// One id per browser tab, kept across reloads (sessionStorage), so a Host refresh
// keeps control but a second Host tab does not.
export const TAB_ID = sessionStorage.getItem('cw-tab') || (() => {
  const id = Math.random().toString(36).slice(2, 10);
  sessionStorage.setItem('cw-tab', id);
  return id;
})();

export function teamOfCode(code) {
  const p = String(code || '').split('-')[0].toLowerCase();
  return TEAMS.includes(p) ? p : null;
}

// "usa3k7p", "USA-3 K7P", "USA-3-K7P" → { code: "USA-3", key: "K7P" }
export function parsePersonalCode(raw) {
  const m = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').match(/^(USA|USSR|INDIA)(\d)([A-Z0-9]{3})$/);
  return m ? { code: `${m[1]}-${m[2]}`, key: m[3] } : null;
}

export function friendlyError(err) {
  const msg = String(err?.message || err);
  if (/permission_denied|PERMISSION_DENIED/i.test(msg)) return 'Not allowed. Check the code and try again.';
  if (/network|offline|disconnected/i.test(msg)) return 'No connection. Check the Wi-Fi and try again.';
  return msg;
}

// ---------- Host ----------

export function freshPlayers(rules) {
  const players = {};
  const secrets = {};
  const keys = {};
  for (const t of TEAMS) {
    const size = rules.teams[t].size;
    const moleAt = rules.teams[t].superpower ? Math.floor(Math.random() * size) : -1;
    for (let i = 0; i < size; i++) {
      const code = `${t.toUpperCase()}-${i + 1}`;
      players[code] = { team: t, job: rules.jobs[t][i] || 'Member' };
      secrets[code] = i === moleAt ? { isMole: true, goals: pickGoals(rules) } : { isMole: false };
      keys[code] = { [randomKey()]: true };
    }
  }
  const pins = {};
  for (const t of TEAMS) pins[t] = { [randomPin()]: true };
  return { players, secrets, keys, pins };
}

export async function createGame(rules) {
  const user = await ensureAuth();
  const hostKey = randomHostKey();
  const s = rules.start;
  for (let attempt = 0; attempt < 8; attempt++) {
    const room = randomRoom();
    const exists = await get(G(room, 'hostLock')).then((x) => x.exists()).catch(() => true);
    if (exists) continue;
    try {
      await set(G(room), {
        createdAt: serverTimestamp(),
        hostLock: { uid: user.uid, tab: TAB_ID, heartbeatAt: serverTimestamp() },
        hostKeys: { [hostKey]: true },
        hostClaims: { [user.uid]: hostKey },
        phase: 'lobby', round: 0, phaseEndsAt: 0, paused: false, meter: s.meter,
        clock: { phase: 'lobby', round: 0, phaseEndsAt: 0, paused: false },
        teams: {
          usa: { budget: s.budget, credibility: s.credibility },
          ussr: { budget: s.budget, credibility: s.credibility },
          india: { development: s.development },
        },
      });
    } catch {
      continue; // someone took this room code a moment ago
    }
    // Setup: codes, jobs, moles, PINs. Editable later in the Host's Setup dialog.
    const fresh = freshPlayers(rules);
    await update(G(room), { ...fresh, 'log/start': { t: serverTimestamp(), text: `Room ${room} created.` } });
    const session = { role: 'host', room, hostKey };
    saveSession(session);
    return session;
  }
  throw new Error('Could not find a free room code. Try again.');
}

// Take the Host lock: same browser (any tab), or another device with the host key.
export async function claimHost(room, hostKey) {
  const user = await ensureAuth();
  const patch = { hostLock: { uid: user.uid, tab: TAB_ID, heartbeatAt: serverTimestamp() } };
  if (hostKey) patch[`hostClaims/${user.uid}`] = hostKey;
  await update(G(room), patch);
  setState({ hostControl: 'active' });
}

// ---------- Player and terminal ----------

export async function joinPlayer(room, rawCode) {
  const parsed = parsePersonalCode(rawCode);
  if (!parsed) throw new Error('Personal code looks like USA-3-K7P.');
  const user = await ensureAuth();
  const { code, key } = parsed;
  const team = teamOfCode(code);
  await update(G(room), {
    [`claims/${code}/${user.uid}`]: key,
    [`players/${code}/uid`]: user.uid,
    [`players/${code}/connected`]: true,
    [`players/${code}/lastSeen`]: serverTimestamp(),
    [`members/${user.uid}`]: { code, team },
  });
  const session = { role: 'player', room, code, key, team };
  saveSession(session);
  return session;
}

export async function joinTerminal(room, team, pin) {
  if (!TEAMS.includes(team)) throw new Error('Pick a team.');
  if (!/^\d{4}$/.test(pin)) throw new Error('The team PIN is 4 digits.');
  const user = await ensureAuth();
  await update(G(room), {
    [`terminalClaims/${team}/${user.uid}`]: pin,
    [`terminals/${team}/uid`]: user.uid,
    [`terminals/${team}/connected`]: true,
    [`terminals/${team}/at`]: serverTimestamp(),
    [`members/${user.uid}`]: { team, terminal: true },
  });
  const session = { role: 'terminal', room, team, pin };
  saveSession(session);
  return session;
}

// After a refresh: claim again with the saved code/PIN (the rules accept a repeat claim
// from the same uid), then mirror the game.
export async function rejoin(session) {
  if (session.role === 'player') return joinPlayer(session.room, `${session.code}${session.key}`);
  if (session.role === 'terminal') return joinTerminal(session.room, session.team, session.pin);
  return session;
}

// ---------- Mirror ----------

// Keeps store.game in the same shape as src/fake.js so every view works unchanged.
export function startMirror(session) {
  firebase();
  const { room } = session;
  const stops = [];
  const watch = (path, fn) => {
    stops.push(onValue(G(room, path), (snap) => fn(snap.val()), (err) => console.warn(`listen ${path}:`, err.message)));
  };
  const raw = {};
  let queued = false;
  const flush = () => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      setState({ game: shape(raw, session) });
      // The Host released this code, or it was claimed on another device.
      if (session.role === 'player' && raw.players && raw.players[session.code]?.uid !== uid()) setState({ kicked: true });
      if (session.role === 'terminal' && raw.terminals && raw.terminals[session.team]?.uid !== uid()) setState({ kicked: true });
    });
  };
  const setPath = (keys, v) => {
    let o = raw;
    for (const k of keys.slice(0, -1)) o = o[k] ??= {};
    o[keys.at(-1)] = v;
    flush();
  };

  if (session.role === 'host') {
    // The Host reads the whole room. If another device takes control, this listener is
    // cancelled (only the lock holder may read the room); it starts again on Take over.
    let stopRoom = null;
    let roomDead = true;
    const listenRoom = () => {
      stopRoom?.();
      roomDead = false;
      stopRoom = onValue(G(room), (snap) => {
        Object.keys(raw).forEach((k) => delete raw[k]);
        Object.assign(raw, snap.val() || {});
        flush();
      }, (err) => { roomDead = true; console.warn('room listener stopped:', err.message); });
    };
    listenRoom();
    stops.push(() => stopRoom?.());
    stops.push(subscribe((st) => { if (st.hostControl === 'active' && roomDead) listenRoom(); }));
    startHostLock(room, stops);
  } else {
    const team = session.team;
    // Phase, round and timer arrive together in one node (see setClock in referee.js).
    watch('clock', (v) => {
      for (const k of ['phase', 'round', 'phaseEndsAt', 'paused', 'pausedRemaining']) raw[k] = v?.[k] ?? null;
      flush();
    });
    for (const k of ['meter', 'teams', 'players', 'terminals', 'campaigns', 'india', 'results', 'hostLock']) {
      watch(k, (v) => setPath([k], v));
    }
    watch(`codeWords/${team}`, (v) => setPath(['codeWords', team], v));
    watch(`cables/${team}`, (v) => setPath(['cables', team], v));
    watch(`hearing/${team}`, (v) => setPath(['hearing', team], v));
    for (const n of ROUNDS) {
      watch(`proposals/${n}/${team}`, (v) => setPath(['proposals', n, team], v));
      watch(`decisions/${n}/${team}`, (v) => setPath(['decisions', n, team], v));
      watch(`exposes/${n}/${team}`, (v) => setPath(['exposes', n, team], v));
      if (session.code) watch(`answers/${n}/${session.code}`, (v) => setPath(['answers', n, session.code], v));
    }
    if (session.code) watch(`secrets/${session.code}`, (v) => setPath(['secrets', session.code], v));
    startPresence(session, stops);
  }
  return () => stops.forEach((s) => s());
}

// The database returns keys 1..4 as an array with null gaps ([null, null, {...}]).
// Views expect plain objects keyed by round number.
function asObj(x) {
  if (!x) return {};
  if (!Array.isArray(x)) return x;
  const o = {};
  x.forEach((v, i) => { if (v !== null && v !== undefined) o[i] = v; });
  return o;
}
const byRound = (x) => asObj(x);
const perTeam = (x) => Object.fromEntries(Object.entries(x || {}).map(([t, v]) => [t, asObj(v)]));

export function shape(raw, session) {
  const players = {};
  for (const [code, p] of Object.entries(raw.players || {})) {
    players[code] = { ...p, isMole: !!raw.secrets?.[code]?.isMole, goals: raw.secrets?.[code]?.goals || null };
  }
  const teams = {};
  for (const t of TEAMS) {
    teams[t] = { budget: 0, credibility: 0, development: 0, ...(raw.teams?.[t] || {}), terminalUid: raw.terminals?.[t]?.uid || null, terminalConnected: !!raw.terminals?.[t]?.connected };
  }
  return {
    ...raw,
    phase: raw.phase || 'lobby',
    round: raw.round || 0,
    meter: raw.meter ?? 5,
    players,
    teams,
    answers: byRound(raw.answers),
    proposals: byRound(raw.proposals),
    decisions: byRound(raw.decisions),
    campaigns: byRound(raw.campaigns),
    india: byRound(raw.india),
    cables: perTeam(raw.cables),
    exposes: byRound(raw.exposes),
    hearing: raw.hearing || {},
    results: byRound(raw.results),
    log: raw.log || {},
    codeWords: perTeam(raw.codeWords),
    session,
  };
}

// Presence: connected=true while the socket is up; the server flips it to false on disconnect.
function startPresence(session, stops) {
  const { room } = session;
  const base = session.role === 'player' ? `players/${session.code}` : `terminals/${session.team}`;
  const stampKey = session.role === 'player' ? 'lastSeen' : 'at';
  stops.push(onValue(r('.info/connected'), async (s) => {
    if (!s.val()) return;
    try {
      await onDisconnect(G(room, `${base}/connected`)).set(false);
      await onDisconnect(G(room, `${base}/${stampKey}`)).set(serverTimestamp());
      await update(G(room, base), { connected: true, [stampKey]: serverTimestamp() });
    } catch (e) {
      // The code was released by the Host or claimed elsewhere.
      setState({ kicked: true });
      console.warn('presence:', e.message);
    }
  }));
}

// Host lock: the controlling tab sends a heartbeat. Another tab is read-only and can take over.
// A lock with no heartbeat for STALE_MS (e.g. the laptop crashed) is taken automatically.
function startHostLock(room, stops) {
  let lock = null;
  const evaluate = async () => {
    const mine = lock?.uid === uid() && lock?.tab === TAB_ID;
    const stale = !lock || serverNow() - (lock.heartbeatAt || 0) > STALE_MS;
    if (mine) setState({ hostControl: 'active' });
    else if (stale) {
      try { await claimHost(room, store.me?.hostKey); } catch { setState({ hostControl: 'readonly' }); }
    } else setState({ hostControl: 'readonly' });
  };
  stops.push(onValue(G(room, 'hostLock'), (s) => { lock = s.val(); evaluate(); }));
  const timer = setInterval(() => {
    if (store.hostControl === 'active') update(G(room, 'hostLock'), { heartbeatAt: serverTimestamp() }).catch(() => {});
    else evaluate();
  }, HEARTBEAT_MS);
  stops.push(() => clearInterval(timer));
}

export function dbRef(room, path) {
  return G(room, path);
}
export { serverTimestamp, update, set, get };
