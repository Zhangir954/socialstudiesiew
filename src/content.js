// Loads game content (rules and rounds) from the /content JSON files at runtime.
import { store } from './store.js';
import { fakeRound } from './fake.js';

async function getJSON(path) {
  const res = await fetch(new URL(path, document.baseURI), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

export async function loadContent() {
  const rules = await getJSON('content/rules.json');
  const rounds = {};
  await Promise.all(rules.rounds.map(async ({ n }) => {
    try {
      rounds[n] = await getJSON(`content/rounds/round${n}.json`);
    } catch {
      rounds[n] = null; // not written yet: demo placeholders are used
    }
  }));
  let briefing = null;
  try { briefing = await getJSON('content/briefing.json'); } catch { /* demo placeholder */ }
  return { rules, rounds, briefing };
}

export function getRound(n) {
  const c = store.content;
  if (!c || !n) return null;
  return c.rounds?.[n] || fakeRound(n, c.rules);
}
