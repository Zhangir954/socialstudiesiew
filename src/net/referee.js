// The Host is the only referee: phase changes, cables, exposes, hearing and results are
// written here and nowhere else. Every step is safe to repeat: results use a transaction
// (written only if absent), and the rest write fixed values, never increments.
import { get } from 'firebase/database';
import { store, setState } from '../store.js';
import { dbRef, update, set, serverTimestamp, freshPlayers, shape } from './live.js';
import { nextPhase, phaseMinutes } from '../phases.js';
import { getRound } from '../content.js';
import { normWord, hashWord } from './crypto.js';
import { scoreRound, tallyVotes, exposeOutcome, hearingEffect, moleCaught, pickGoals, finalOutcome, molesFromGame } from '../rules.js';
import { serverNow, timeLeft } from '../store.js';

const SP = ['usa', 'ussr'];
const other = (t) => (t === 'usa' ? 'ussr' : 'usa');
const room = () => store.me.room;
const R = (path) => dbRef(room(), path);
const rules = () => store.content.rules;

export function canControl() {
  return store.live && store.hostControl === 'active';
}

export async function log(text) {
  await set(R(`log/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`), { t: serverTimestamp(), text });
}

let busy = false;

// The Host's decisions use a fresh read of the whole room, never the on-screen copy:
// after a takeover or a slow connection the screen copy can be out of date.
async function freshGame() {
  const snap = await get(R(''));
  if (!snap.exists()) throw new Error('Room not found.');
  return shape(snap.val(), store.me);
}

// Phase, round and timer are written twice in one update: as top-level fields (the security
// rules read those) and together in `clock` (phones listen to that one node, so they never
// see a new phase with the old round).
const CLOCK_KEYS = ['phase', 'round', 'phaseEndsAt', 'paused', 'pausedRemaining'];
function clockPatch(patch, g) {
  const clock = {};
  for (const k of CLOCK_KEYS) clock[k] = k in patch ? patch[k] : g[k] ?? null;
  return { ...patch, clock };
}
function setClock(patch, g) {
  return update(R(''), clockPatch(patch, g));
}

// "Next phase". `expect` is the phase/round the button showed, so a double click or a
// stale second tab never skips a phase.
//
// Everything that happens as a phase ends (cables, Expose results, India's campaign view,
// results, the hearing, the final result) goes into ONE atomic multi-path update together
// with the new phase: one round trip, and either all of it happens or none of it.
// results/N, hearingResult and final can be written only if absent (security rules), so a
// second attempt fails as a whole and nothing is ever applied twice.
export async function advance(expect) {
  if (!canControl() || busy) return;
  busy = true;
  setState({ hostBusy: true }); // the Next button shows "Working…" until the phase has changed
  const logs = [];
  try {
    const g = await freshGame();
    const fresh = g.phase;
    const freshRound = g.round;
    if (expect && (fresh !== expect.phase || freshRound !== expect.round)) return;
    const n = nextPhase(fresh, freshRound, rules());
    if (!n) return;

    const patch = {};
    const add = (part) => { Object.assign(patch, part.patch); logs.push(...part.logs); };
    if (fresh === 'report') add(await cablesPatch(freshRound, g));
    if (fresh === 'decide') { add(await exposesPatch(freshRound, g)); add(campaignsPatch(freshRound, g)); }
    if (fresh === 'hearing') add(hearingPatch(g));
    if (n.phase === 'results') add(resultsPatch(n.round, g));
    if (n.phase === 'ended') add(finalPatch(g));

    const mins = phaseMinutes(n.phase, n.round, rules());
    Object.assign(patch, clockPatch({
      phase: n.phase,
      round: n.round,
      phaseEndsAt: mins ? serverNow() + mins * 60000 : 0,
      paused: false,
      pausedRemaining: null,
    }, g));
    await update(R(''), patch);
    const label = n.round && n.round !== freshRound ? ` (Round ${n.round})` : '';
    logs.push(`Phase: ${n.phase}${label}.`);
  } finally {
    // Release the button as soon as the phase has changed; the log lines follow.
    busy = false;
    setState({ hostBusy: false });
  }
  for (const line of logs) log(line).catch(() => {});
}

export async function togglePause() {
  if (!canControl()) return;
  const g = await freshGame();
  if (g.paused) {
    await setClock({ paused: false, phaseEndsAt: serverNow() + (g.pausedRemaining || 0), pausedRemaining: null }, g);
  } else {
    await setClock({ paused: true, pausedRemaining: Math.max(0, timeLeft(g) || 0) }, g);
  }
}

export async function addMinute() {
  if (!canControl()) return;
  const g = await freshGame();
  if (g.paused) await setClock({ pausedRemaining: (g.pausedRemaining || 0) + 60000 }, g);
  else await setClock({ phaseEndsAt: Math.max(g.phaseEndsAt || 0, serverNow()) + 60000 }, g);
}

// Each *Patch function returns { patch, logs }: database paths to write and log lines.
// Log lines never name a mole: the facilitator log can be on the projector.

// ---- end of Report: correct code words become Intercepted cables ----
async function cablesPatch(round, g) {
  const patch = {};
  const logs = [];
  const content = getRound(round);
  if (!content?.classified) return { patch, logs };
  for (const team of SP) {
    const file = content.classified[team];
    const word = g.codeWords?.[team]?.[round];
    if (!file?.codeWordHash || !word) continue;
    if ((await hashWord(word)) !== file.codeWordHash) { logs.push(`Code word for ${team} R${round} does not match the content hash. No cable.`); continue; }
    const moles = Object.entries(g.players).filter(([, p]) => p.team === team && p.isMole).map(([c]) => c);
    for (const code of moles) {
      if (moleCaught(g.hearing?.[team], code)) { logs.push(`The ${team.toUpperCase()} source was caught at the hearing: no cable.`); continue; }
      const ans = g.answers?.[round]?.[code];
      // Two checks must agree: the phone's hash comparison and the Host's own check with the
      // plain word (on its own or inside a sentence; punctuation ignored).
      const clean = normWord(String(ans?.report || '').replace(/[^\p{L}\p{N}\s'-]/gu, ' '));
      const hostSees = ` ${clean} `.includes(` ${normWord(word)} `);
      if (!ans?.codeWordHit || !hostSees) {
        if (ans?.codeWordHit !== hostSees) logs.push(`Code word check for the ${team.toUpperCase()} source: phone ${!!ans?.codeWordHit}, Host ${hostSees}. No cable.`);
        continue;
      }
      patch[`cables/${other(team)}/${round}`] = {
        codeWordOk: true,
        fromRound: round,
        codeWord: normWord(word),
        text: `INTERCEPTED. Our source inside the ${team.toUpperCase()} team reports the code word of their Round ${round} Classified file: ${normWord(word)}. Use it with Expose if they spin or lie.`,
      };
      logs.push(`Cable: the ${team.toUpperCase()} code word reached the ${other(team).toUpperCase()}.`);
    }
  }
  return { patch, logs };
}

// ---- end of Decide: check each Expose; India gets the campaigns without the truth level ----
async function exposesPatch(round, g) {
  const patch = {};
  const logs = [];
  const content = getRound(round);
  for (const team of SP) {
    const ex = g.exposes?.[round]?.[team];
    if (!ex?.codeWord || ex.result) continue;
    const target = other(team);
    const okWord = !!content?.classified?.[target]?.codeWordHash && (await hashWord(ex.codeWord)) === content.classified[target].codeWordHash;
    const result = exposeOutcome({ codeOk: okWord, targetTruth: g.decisions?.[round]?.[target]?.truth }, rules());
    patch[`exposes/${round}/${team}/result`] = result;
    logs.push(`Expose by ${team.toUpperCase()} on ${target.toUpperCase()}: ${result}.`);
  }
  return { patch, logs };
}

function campaignsPatch(round, g) {
  const c = {};
  for (const team of SP) {
    const d = g.decisions?.[round]?.[team];
    c[team] = d ? { media: d.media || [], audience: d.audience, technique: d.technique, headline: d.headline || '', aidOffer: !!d.aidOffer } : null;
  }
  return { patch: { [`campaigns/${round}`]: c }, logs: [] };
}

// ---- Results: calculated from the fresh room, written once (rule: only if absent) ----
function resultsPatch(round, g) {
  const calc = scoreRound({ meter: g.meter, teams: g.teams }, {
    round,
    decisions: g.decisions?.[round] || {}, india: g.india?.[round] || {},
    exposes: g.exposes?.[round] || {},
  }, rules());
  const t = calc.after.teams;
  return {
    patch: {
      [`results/${round}`]: { ...calc, at: Date.now() },
      meter: calc.after.meter,
      'teams/usa/budget': t.usa.budget, 'teams/usa/credibility': t.usa.credibility,
      'teams/ussr/budget': t.ussr.budget, 'teams/ussr/credibility': t.ussr.credibility,
      'teams/india/development': t.india.development,
    },
    logs: [`Results for Round ${round} written.`],
  };
}

// ---- Hearing: tallied once (rule: hearingResult only if absent) ----
function hearingPatch(g) {
  const patch = {};
  const logs = [];
  const calc = {};
  for (const team of SP) {
    const { accused, counts } = tallyVotes(g.hearing?.[team]?.votes);
    const moleCode = Object.entries(g.players).find(([, p]) => p.team === team && p.isMole)?.[0] || null;
    const eff = hearingEffect({ accused, moleCode, credibility: g.teams[team].credibility }, rules());
    calc[team] = { accused: accused || null, correct: eff.correct, counts, credibilityBefore: g.teams[team].credibility, credibilityAfter: eff.credibility };
    patch[`hearing/${team}/accused`] = accused || null;
    patch[`hearing/${team}/correct`] = eff.correct ?? null;
    patch[`hearing/${team}/counts`] = Object.keys(counts).length ? counts : null;
    patch[`teams/${team}/credibility`] = eff.credibility;
    logs.push(`Hearing ${team.toUpperCase()}: ${accused ? `${accused} accused, ${eff.correct ? 'correct' : 'wrong'}` : 'tie, nobody accused'}. Credibility ${g.teams[team].credibility} → ${eff.credibility}.`);
  }
  patch.hearingResult = calc;
  return { patch, logs };
}

// ---- End of the game: final meter with mole points and the winners (rule: final only if absent) ----
function finalPatch(g) {
  const f = finalOutcome({ meter: g.meter, teams: g.teams }, molesFromGame(g), rules());
  return {
    patch: { final: { ...f, at: Date.now() } },
    logs: [`Final: meter ${f.meterBefore} → ${f.meterAfter} with mole points. Winner: ${f.superpower}${f.indiaWins ? ' and India' : ''}.`],
  };
}

// Mole scoring (facilitators). Ticks are Host-only: students must not see who the mole is.
export async function tickGoal(team, goalId, on) {
  if (!canControl()) return;
  await set(R(`moleTicks/${team}/${goalId}`), on ? true : null);
}

export async function setGoals(code, goals) {
  if (!canControl()) return;
  await set(R(`secrets/${code}/goals`), goals);
}

// ---- setup (lobby) ----

export async function setMole(team, code) {
  if (!canControl()) return;
  const patch = {};
  const old = Object.entries(store.game.players).find(([, p]) => p.team === team && p.isMole);
  const goals = old?.[1]?.goals?.length ? old[1].goals : pickGoals(rules());
  for (const [c, p] of Object.entries(store.game.players)) {
    if (p.team !== team) continue;
    patch[`secrets/${c}/isMole`] = c === code;
    patch[`secrets/${c}/goals`] = c === code ? goals : null; // only the mole has sabotage goals
  }
  await update(R(''), patch);
}

export async function setJob(code, job) {
  if (!canControl()) return;
  await set(R(`players/${code}/job`), String(job).slice(0, 40));
}

// New codes, keys, PINs and moles. Only before anyone has joined (lobby).
export async function regenerate() {
  if (!canControl() || store.game.phase !== 'lobby') return;
  const fresh = freshPlayers(rules());
  await update(R(''), { players: fresh.players, secrets: fresh.secrets, keys: fresh.keys, pins: fresh.pins, claims: null, members: null, terminalClaims: null, terminals: null });
  await log('New codes, PINs and moles generated.');
}

// Free a personal code so the student can join again from another device.
export async function releaseCode(code) {
  if (!canControl()) return;
  const p = store.game.players[code];
  const patch = { [`players/${code}/uid`]: null, [`players/${code}/connected`]: false, [`claims/${code}`]: null };
  if (p?.uid) patch[`members/${p.uid}`] = null;
  await update(R(''), patch);
  await log(`${code} released: it can join from a new device.`);
}

export async function releaseTerminal(team) {
  if (!canControl()) return;
  const uidT = store.game.terminals?.[team]?.uid;
  const patch = { [`terminals/${team}`]: null, [`terminalClaims/${team}`]: null };
  if (uidT) patch[`members/${uidT}`] = null;
  await update(R(''), patch);
  await log(`${team.toUpperCase()} terminal released.`);
}

// Code words: loaded from private/codewords.json (never deployed), checked against the
// hashes in the content, then given to each team's devices through codeWords/{team}.
export async function loadCodeWords(json) {
  if (!canControl()) return { ok: 0, bad: [] };
  const roundsObj = json?.rounds || json;
  const patch = {};
  const bad = [];
  let ok = 0;
  for (const [n, teams] of Object.entries(roundsObj || {})) {
    for (const team of SP) {
      const word = typeof teams?.[team] === 'string' ? teams[team] : teams?.[team]?.codeWord;
      const hash = getRound(Number(n))?.classified?.[team]?.codeWordHash;
      if (!word || !hash) continue;
      if ((await hashWord(word)) === hash) { patch[`codeWords/${team}/${n}`] = normWord(word); ok++; } else bad.push(`R${n} ${team}`);
    }
  }
  if (ok) await update(R(''), patch);
  await log(`Code words loaded: ${ok} match the content${bad.length ? `, ${bad.length} do not (${bad.join(', ')})` : ''}.`);
  return { ok, bad };
}

// Manual mode: the Host types in a team's decision when a terminal dies.
export async function manualDecision(team, d) {
  if (!canControl()) return;
  await set(R(`decisions/${store.game.round}/${team}`), {
    media: d.media || [], audience: d.audience, technique: d.technique, truth: d.truth,
    headline: String(d.headline || '').slice(0, 90), aidOffer: !!d.aidOffer, submittedBy: 'host (manual mode)', submittedAt: serverTimestamp(),
  });
  await log(`Manual mode: ${team.toUpperCase()} decision entered by the Host.`);
}

export async function manualIndia(state) {
  if (!canControl()) return;
  const patch = { broadcast: { technique: state.technique || '', text: String(state.text || '').slice(0, 1000) } };
  if (store.game.phase === 'india') {
    patch.scores = { usa: Number(state.scoreUsa ?? 0), ussr: Number(state.scoreUssr ?? 0) };
    patch.acceptedAid = state.accept?.length ? state.accept : null;
  }
  await update(R(`india/${store.game.round}`), patch);
  await log('Manual mode: India response entered by the Host.');
}
