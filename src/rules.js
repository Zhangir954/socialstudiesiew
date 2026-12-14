// Rules engine: every game calculation, as pure functions. No database, no DOM, no clock,
// no randomness unless passed in. Every number comes from content/rules.json (`rules`).
// Unit tests: tests/rules-engine.test.mjs  (npm test)
//
// ORDER OF A ROUND'S RESULTS (scoreRound). Section 5 of the spec does not fix these details;
// the choices below are the plain reading, agreed or reported to the group:
//   0. Check each order (checkDecision): more than 2 media, over Budget, or a Lie in Round 1
//      means the order is not counted at all (the Host is the referee, not the form).
//   1. Costs. Each superpower pays for its media, plus aid (3) if it offered aid, even if
//      India refuses it. Budget never goes below 0. A team that sent no order pays nothing.
//   2. Jam. If the USSR bought "Jam enemy broadcast", a USA campaign whose only media are
//      radio (Voice of America) is cancelled. A USA campaign with any other medium still runs.
//      Jam is not a campaign medium: a USSR order of Jam alone makes no campaign.
//   3. Campaigns. One Decision Order = one campaign (group decision, 14 Dec 2026).
//      value = truth value + India's bonus (0-2) - 1 if Credibility was below 3 at the START
//      of the round; never below 0. Enemy public: half of that. India: all of it.
//      Home public: no meter movement, Credibility +1 (max 10).
//      The cap (2 meter points per team per round) applies to campaign influence only.
//   4. Expose. A successful Expose (valid code word, target chose Spin or Lie): target
//      Credibility -3, meter 2 back from the target and 1 toward the exposer. Outside the cap.
//      A wrong code word or a target that told the truth: nothing happens.
//   5. Aid. Each accepted offer: India Development +2, meter 1 toward the giver. Outside the cap.
//      Aid from both sides: India +4 Development, the two meter moves cancel out.
//   6. Sputnik shock: after Round 1 the USA gets +3 Budget.
//   7. Clamp once at the end: meter 0-10, Credibility 0-10, Budget >= 0.
// Meter: 0 = fully pro-USSR, 10 = fully pro-USA. Half points are allowed (group decision).

export const SUPERPOWERS = ['usa', 'ussr'];
export const other = (t) => (t === 'usa' ? 'ussr' : 'usa');
const toward = (t) => (t === 'usa' ? 1 : -1); // meter direction that helps team t
const NAME = { usa: 'USA', ussr: 'USSR', india: 'India' };
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const tidy = (x) => Math.round(x * 100) / 100; // no floating-point noise like 5.499999
const fmt = (x) => String(tidy(x));
const signed = (x) => (x > 0 ? `+${fmt(x)}` : fmt(x));

// ---------- lookups ----------

export function mediaItem(rules, team, id) {
  return rules.media[team]?.find((m) => m.id === id) || null;
}

export function decisionCost(rules, team, d) {
  if (!d) return 0;
  const media = (d.media || []).reduce((s, id) => s + (mediaItem(rules, team, id)?.cost || 0), 0);
  return media + (d.aidOffer ? rules.aid.cost : 0);
}

// The same checks the Decision Order form makes. Returns a list of problems (empty = fine).
export function checkDecision(rules, team, round, d, budget) {
  const errors = [];
  const media = d?.media || [];
  if (!media.length) errors.push('Pick at least one medium.');
  if (media.length > rules.media.maxPerRound) errors.push(`At most ${rules.media.maxPerRound} media.`);
  for (const id of media) {
    const m = mediaItem(rules, team, id);
    if (!m) errors.push(`Unknown medium: ${id}.`);
    else if (m.fromRound && round < m.fromRound) errors.push(`${m.label} is not available yet.`);
  }
  if (decisionCost(rules, team, d) > budget) errors.push('Not enough Budget.');
  if (!d?.audience || !d?.technique || !d?.truth) errors.push('Choose audience, technique and truth level.');
  const truth = rules.truth.find((t) => t.id === d?.truth);
  if (truth?.notInRounds?.includes(round)) errors.push(`${truth.label} is not allowed in Round ${round}.`);
  return errors;
}

// Media that carry a campaign (Jam does not).
function campaignMedia(rules, team, d) {
  return (d?.media || []).map((id) => mediaItem(rules, team, id)).filter((m) => m && !m.jam);
}

export function isJammed(rules, decisions) {
  const ussrJams = (decisions?.ussr?.media || []).some((id) => mediaItem(rules, 'ussr', id)?.jam);
  if (!ussrJams) return false;
  const usaMedia = campaignMedia(rules, 'usa', decisions?.usa);
  return usaMedia.length > 0 && usaMedia.every((m) => m.radio);
}

// Value of one campaign before the cap.
export function campaignValue({ truth, bonus = 0, credibility, audience }, rules) {
  const t = rules.truth.find((x) => x.id === truth);
  const a = rules.audiences.find((x) => x.id === audience);
  const truthValue = t?.influence || 0;
  const b = clamp(Number(bonus) || 0, rules.influence.indiaBonusMin, rules.influence.indiaBonusMax);
  const base = truthValue + b;
  const penalty = credibility < rules.influence.lowCredibilityThreshold ? rules.influence.lowCredibilityPenalty : 0;
  const raw = Math.max(0, base - penalty);
  let value = raw * (a?.meterFactor ?? 0);
  if (!rules.influence.halfPoints) value = Math.floor(value);
  return { truthValue, bonus: b, base, penalty, factor: a?.meterFactor ?? 0, value: tidy(value) };
}

export function exposeOutcome({ codeOk, targetTruth }, rules) {
  if (!codeOk) return 'wrongCode';
  return rules.expose.targetTruthLevels.includes(targetTruth) ? 'success' : 'notLying';
}

// ---------- one round ----------

// state:  { meter, teams: { usa: {budget, credibility}, ussr: {...}, india: {development} } }
// inputs: { round, decisions: {usa, ussr}, india: {scores: {usa, ussr}, acceptedAid: ['usa'|'ussr']},
//           exposes: {usa: {result}, ussr: {result}} }   (result from exposeOutcome)
// returns { round, before, after, lines[], detail }. `lines` are shown to students: they never
// mention moles.
export function scoreRound(state, inputs, rules) {
  const { round, india = {}, exposes = {} } = inputs;
  const before = { meter: state.meter, teams: structuredClone(state.teams) };
  const lines = [];
  const invalid = {};
  // 0. Orders that break the rules are not counted.
  const decisions = {};
  for (const team of SUPERPOWERS) {
    const d = inputs.decisions?.[team];
    if (!d) continue;
    const errors = checkDecision(rules, team, round, d, state.teams[team].budget);
    if (errors.length) { invalid[team] = errors; lines.push(`${NAME[team]} order not counted: ${errors.join(' ')}`); } else decisions[team] = d;
  }
  const t = structuredClone(state.teams);
  let meter = state.meter;
  const detail = {};
  const credMax = rules.start.credibilityMax;

  // 1. Costs
  for (const team of SUPERPOWERS) {
    const d = decisions[team];
    detail[team] = { cost: 0, campaign: 0, credibility: 0, invalid: invalid[team] || null };
    if (!d) { if (!invalid[team]) lines.push(`${NAME[team]} sent no order.`); continue; }
    const cost = decisionCost(rules, team, d);
    const paid = Math.min(cost, t[team].budget);
    t[team].budget -= paid;
    detail[team].cost = paid;
    lines.push(`${NAME[team]} spent ${paid} Budget${d.aidOffer ? ` (${rules.aid.cost} on aid)` : ''}.`);
  }

  // 2. Jam
  const jammed = isJammed(rules, decisions);
  if (jammed) lines.push('USSR jammed the USA radio: the USA campaign was cancelled.');

  // 3. Campaigns
  for (const team of SUPERPOWERS) {
    const d = decisions[team];
    if (!d) continue;
    if (team === 'usa' && jammed) { detail.usa.jammed = true; continue; }
    if (!campaignMedia(rules, team, d).length) { lines.push(`${NAME[team]} ran no campaign (Jam only).`); continue; }
    const aud = rules.audiences.find((a) => a.id === d.audience);
    if (aud?.credibilityGain) {
      const gain = Math.min(aud.credibilityGain, credMax - t[team].credibility);
      t[team].credibility += Math.max(0, gain);
      detail[team].credibility += Math.max(0, gain);
      lines.push(`${NAME[team]} → home public: Credibility ${signed(Math.max(0, gain))}${gain <= 0 ? ' (already at the maximum)' : ''}.`);
      continue;
    }
    const v = campaignValue({ truth: d.truth, bonus: india.scores?.[team], credibility: before.teams[team].credibility, audience: d.audience }, rules);
    const capped = Math.min(v.value, rules.influence.meterCapPerTeamPerRound);
    meter += toward(team) * capped;
    detail[team].campaign = capped;
    let txt = `${NAME[team]} → ${aud?.label || d.audience}: ${rules.truth.find((x) => x.id === d.truth)?.label || d.truth} ${v.truthValue} + India bonus ${v.bonus}`;
    if (v.penalty) txt += ` − ${v.penalty} (low Credibility)`;
    txt += v.factor !== 1 ? `, half = ${fmt(v.value)}` : ` = ${fmt(v.value)}`;
    if (capped < v.value) txt += `, capped at ${fmt(capped)}`;
    lines.push(`${txt}. Meter ${fmt(capped)} toward ${NAME[team]}.`);
  }

  // 4. Expose
  for (const team of SUPERPOWERS) {
    const result = exposes[team]?.result;
    if (!result) continue;
    const target = other(team);
    if (result === 'success') {
      t[target].credibility += rules.expose.targetCredibility;
      meter += toward(team) * (-rules.expose.targetInfluence + rules.expose.exposerInfluence);
      detail[target].credibility += rules.expose.targetCredibility;
      detail[team].expose = 'success';
      lines.push(`${NAME[team]} exposed the ${NAME[target]}: ${NAME[target]} Credibility ${rules.expose.targetCredibility}, meter ${-rules.expose.targetInfluence + rules.expose.exposerInfluence} toward ${NAME[team]}.`);
    } else if (result === 'wrongCode') {
      detail[team].expose = 'wrongCode';
      lines.push(`${NAME[team]} Expose failed: wrong code word.`);
    } else if (result === 'notLying') {
      detail[team].expose = 'notLying';
      lines.push(`${NAME[team]} Expose failed: the ${NAME[target]} told the truth.`);
    }
  }

  // 5. Aid
  const accepted = Array.isArray(india.acceptedAid) ? india.acceptedAid : Object.values(india.acceptedAid || {});
  for (const team of SUPERPOWERS) {
    if (!decisions[team]?.aidOffer) continue;
    if (accepted.includes(team)) {
      t.india.development += rules.aid.indiaDevelopment;
      meter += toward(team) * rules.aid.meterTowardGiver;
      detail[team].aid = 'accepted';
      lines.push(`India took ${NAME[team]} aid: Development +${rules.aid.indiaDevelopment}, meter ${rules.aid.meterTowardGiver} toward ${NAME[team]}.`);
    } else {
      detail[team].aid = 'refused';
      lines.push(`India refused ${NAME[team]} aid.`);
    }
  }

  // 6. Sputnik shock
  const shock = rules.sputnikShock;
  if (shock && round === shock.afterRound) {
    t[shock.team].budget += shock.budget;
    lines.push(`Sputnik shock: ${NAME[shock.team]} +${shock.budget} Budget next round.`);
  }

  // 7. Clamp
  meter = tidy(clamp(meter, rules.start.meterMin, rules.start.meterMax));
  for (const team of SUPERPOWERS) {
    t[team].credibility = clamp(t[team].credibility, 0, credMax);
    t[team].budget = Math.max(0, t[team].budget);
  }
  // The summary goes first: on the projector it must never fall below the fold.
  const dm = tidy(meter - before.meter);
  lines.unshift(`Meter ${fmt(before.meter)} → ${fmt(meter)}${dm ? ` (${fmt(Math.abs(dm))} toward ${dm > 0 ? 'USA' : 'USSR'})` : ''}.`);

  return { round, before, after: { meter, teams: t }, lines, detail };
}

// ---------- hearing ----------

// Most votes is accused; a tie (or no votes) means nobody is accused.
export function tallyVotes(votes = {}) {
  const counts = {};
  for (const accused of Object.values(votes || {})) if (accused) counts[accused] = (counts[accused] || 0) + 1;
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!sorted.length || (sorted[1] && sorted[1][1] === sorted[0][1])) return { accused: null, counts };
  return { accused: sorted[0][0], counts };
}

// { accused, moleCode, credibility } -> { correct, delta, credibility }
export function hearingEffect({ accused, moleCode, credibility }, rules) {
  if (!accused) return { correct: null, delta: 0, credibility };
  const correct = accused === moleCode;
  const delta = correct ? rules.hearing.correctCredibility : rules.hearing.wrongCredibility;
  return { correct, delta, credibility: clamp(credibility + delta, 0, rules.start.credibilityMax) };
}

// A mole caught at the hearing can no longer pass code words (they still play).
export function moleCaught(hearingForTeam, moleCode) {
  return !!hearingForTeam?.correct && hearingForTeam?.accused === moleCode;
}

// ---------- moles and the end of the game ----------

// Two sabotage goals per mole, picked at setup. `rnd` returns a number in [0, 1).
export function pickGoals(rules, rnd = Math.random) {
  const ids = rules.mole.sabotageGoals.map((g) => g.id);
  const out = [];
  while (out.length < Math.min(rules.mole.goalsPerMole, ids.length)) {
    const id = ids[Math.floor(rnd() * ids.length)];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

// Hints for the facilitators' Mole scoring dialog. true/false where the decisions show it;
// null where only a facilitator can judge ("wrong audience").
export function suggestSabotage(team, decisionsByRound = {}) {
  const ds = Object.entries(decisionsByRound || {}).map(([n, byTeam]) => [Number(n), byTeam?.[team]]).filter(([, d]) => d);
  return {
    lie: ds.some(([, d]) => d.truth === 'lie'),
    film2: ds.filter(([, d]) => (d.media || []).includes('film')).length >= 2,
    enemyR3: ds.some(([n, d]) => n === 3 && d.technique === 'enemy'),
    wrongAudience: null,
  };
}

// A mole's code word is "used" when their real side makes a successful Expose against the
// mole's own team with a code word that reached it by Intercepted cable (group decision).
export function codeWordUses(moleTeam, { exposes = {}, cables = {} }) {
  const realSide = other(moleTeam);
  let n = 0;
  for (const [round, byTeam] of Object.entries(exposes || {})) {
    if (byTeam?.[realSide]?.result === 'success' && cables?.[realSide]?.[round]) n++;
  }
  return n;
}

// moles: [{ code, team, goalsTicked, codeWordUses }]  (team = the team the mole sits on)
// Mole points move the final meter toward each mole's real side before the winner is
// announced (group decision), unless rules.mole.pointsMoveMeter is false.
export function finalOutcome({ meter, teams }, moles, rules) {
  const lines = [];
  let m = meter;
  const points = [];
  for (const mole of moles) {
    const real = other(mole.team);
    const p = (mole.codeWordUses || 0) * rules.mole.influencePerCodeWordUsed
      + (mole.goalsTicked || 0) * rules.mole.influencePerSabotageGoal;
    points.push({ code: mole.code, team: mole.team, realSide: real, points: p });
    lines.push(`${mole.code} (mole on the ${NAME[mole.team]} team, working for the ${NAME[real]}): ${mole.codeWordUses || 0} code word${mole.codeWordUses === 1 ? '' : 's'} used, ${mole.goalsTicked || 0} sabotage goal${mole.goalsTicked === 1 ? '' : 's'} = ${p} point${p === 1 ? '' : 's'} for the ${NAME[real]}.`);
    if (rules.mole.pointsMoveMeter !== false) m += toward(real) * p;
  }
  m = tidy(clamp(m, rules.start.meterMin, rules.start.meterMax));
  const mid = (rules.start.meterMin + rules.start.meterMax) / 2;
  let superpower;
  let tieBreak = false;
  if (m > mid) superpower = 'usa';
  else if (m < mid) superpower = 'ussr';
  else {
    tieBreak = true;
    const cu = teams.usa.credibility;
    const cs = teams.ussr.credibility;
    superpower = cu > cs ? 'usa' : cs > cu ? 'ussr' : 'draw';
  }
  const w = rules.win;
  const indiaWins = m >= w.indiaMeterMin && m <= w.indiaMeterMax && teams.india.development >= w.indiaDevelopmentMin;
  lines.push(`Meter after Round 4: ${fmt(meter)}. With the mole points: ${fmt(m)}.`);
  lines.push(superpower === 'draw'
    ? 'The superpowers draw: the meter is in the middle and Credibility is equal.'
    : `${NAME[superpower]} wins${tieBreak ? ' on Credibility (the meter is exactly in the middle)' : ''}.`);
  lines.push(indiaWins
    ? `India wins too: the meter is between ${w.indiaMeterMin} and ${w.indiaMeterMax} and Development is ${teams.india.development}.`
    : `India does not win (needs the meter between ${w.indiaMeterMin} and ${w.indiaMeterMax} and Development ${w.indiaDevelopmentMin} or more; Development is ${teams.india.development}).`);
  return { meterBefore: meter, meterAfter: m, molePoints: points, superpower, tieBreak, indiaWins, lines };
}

// Mole list for finalOutcome, read from the game record (the shape the Host mirrors).
// Only goals the mole was given count, ticked by the facilitators in Mole scoring.
export function molesFromGame(g) {
  return Object.entries(g.players || {}).filter(([, p]) => p.isMole && SUPERPOWERS.includes(p.team)).map(([code, p]) => {
    const ticks = g.moleTicks?.[p.team] || {};
    const goals = p.goals || [];
    return { code, team: p.team, goals, goalsTicked: goals.filter((id) => ticks[id]).length, codeWordUses: codeWordUses(p.team, g) };
  });
}
