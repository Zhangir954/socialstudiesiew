// Writes made by players and command terminals. In demo mode (no database) they do nothing,
// so the demo screens still work.
import { store } from '../store.js';
import { dbRef, update, set, serverTimestamp } from './live.js';
import { containsHashedWord } from './crypto.js';
import { getRound } from '../content.js';

const live = () => !!store.live;
const room = () => store.me.room;

// Report screen: identical for everyone, mole or not, and it never says whether a code word
// was found. The phone hashes what was typed and compares it with the code-word hash in the
// content (spec: "The player view hashes what the mole types and compares"). The Host
// double-checks with the plain word before it creates a cable.
export async function submitReport(analysis, report) {
  if (!live()) return;
  const { code, team } = store.me;
  const round = store.game.round;
  const hash = getRound(round)?.classified?.[team]?.codeWordHash;
  await set(dbRef(room(), `answers/${round}/${code}`), {
    analysis: analysis.slice(0, 2000),
    report: report.slice(0, 500),
    codeWordHit: await containsHashedWord(report, hash),
    submittedAt: serverTimestamp(),
  });
}

// A proposal keeps the player's vote; voting keeps the proposal. Last write wins per player.
export async function submitProposal(data) {
  if (!live()) return;
  const { code, team } = store.me;
  const clean = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  await update(dbRef(room(), `proposals/${store.game.round}/${team}/${code}`), { ...clean, at: serverTimestamp() });
}

export async function vote(forCode) {
  if (!live()) return;
  const { code, team } = store.me;
  await update(dbRef(room(), `proposals/${store.game.round}/${team}/${code}`), { vote: forCode, at: serverTimestamp() });
}

export async function hearingVote(accused) {
  if (!live()) return;
  const { code, team } = store.me;
  await set(dbRef(room(), `hearing/${team}/votes/${code}`), accused);
}

// ---- command terminal ----

export async function submitDecision(decision, { team = store.me.team, by = 'terminal' } = {}) {
  if (!live()) return;
  await set(dbRef(room(), `decisions/${store.game.round}/${team}`), {
    media: decision.media || [],
    audience: decision.audience,
    technique: decision.technique,
    truth: decision.truth,
    headline: String(decision.headline || '').slice(0, 90),
    aidOffer: !!decision.aidOffer,
    submittedBy: by,
    submittedAt: serverTimestamp(),
  });
}

export async function submitExpose(codeWord) {
  if (!live()) return;
  const { team } = store.me;
  await update(dbRef(room(), `exposes/${store.game.round}/${team}`), {
    codeWord: String(codeWord).slice(0, 60),
    target: team === 'usa' ? 'ussr' : 'usa',
    submittedAt: serverTimestamp(),
  });
}

// India Desk: the broadcast in Decide, scores and accepted aid in "India responds".
export async function submitIndia(state, { phase = store.game.phase } = {}) {
  if (!live()) return;
  const patch = {
    broadcast: { technique: state.technique || '', text: String(state.text || '').slice(0, 1000) },
  };
  if (phase === 'india') {
    patch.scores = { usa: Number(state.scoreUsa ?? 0), ussr: Number(state.scoreUssr ?? 0) };
    patch.acceptedAid = state.accept?.length ? state.accept : null;
    patch.submittedAt = serverTimestamp();
  }
  await update(dbRef(room(), `india/${store.game.round}`), patch);
}
