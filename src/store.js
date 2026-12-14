// The one place views read game state from.
// `game` mirrors the database tree games/{room}/ exactly (see README "Database shape").
// Phase A fills it with fake data (src/fake.js); Phase C fills it from Firebase.
// Views never keep game state of their own: they re-render from here.

const listeners = new Set();

export const store = {
  game: null, // games/{room}
  me: null, // { role: 'host'|'terminal'|'player', room, code?, team? }
  serverOffset: 0, // ms, from .info/serverTimeOffset
  content: null, // { rules, rounds: {1..4} }
};

export function setState(patch) {
  Object.assign(store, patch);
  for (const fn of listeners) fn(store);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function serverNow() {
  return Date.now() + (store.serverOffset || 0);
}

export function timeLeft(game = store.game) {
  if (!game || !game.phaseEndsAt) return null;
  if (game.paused) return game.pausedRemaining ?? null;
  return game.phaseEndsAt - serverNow();
}
