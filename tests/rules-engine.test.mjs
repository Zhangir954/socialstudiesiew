// Unit tests for src/rules.js. Run: npm test
// Every expected number below was worked out by hand from section 5 of the spec and
// content/rules.json, not by calling the engine's own formulas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  scoreRound, campaignValue, exposeOutcome, isJammed, decisionCost, checkDecision,
  tallyVotes, hearingEffect, moleCaught, pickGoals, suggestSabotage, codeWordUses, finalOutcome,
} from '../src/rules.js';

const rules = JSON.parse(readFileSync(new URL('../content/rules.json', import.meta.url), 'utf8'));

// Start of game: Budget 10, Credibility 5, meter 5, Development 0.
const start = (over = {}) => ({
  meter: over.meter ?? 5,
  teams: {
    usa: { budget: 10, credibility: 5, ...over.usa },
    ussr: { budget: 10, credibility: 5, ...over.ussr },
    india: { development: 0, ...over.india },
  },
});
const D = (media, audience, truth, extra = {}) => ({ media, audience, technique: 'hero', truth, headline: 'h', aidOffer: false, ...extra });
const run = (state, inputs) => scoreRound(state, { round: 2, ...inputs }, rules);

// ---------- campaigns ----------

test('a campaign aimed at India moves the meter toward the sender: Truth 1 + bonus 0 = 1', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'truth') } });
  assert.equal(r.after.meter, 6);
  assert.equal(r.after.teams.usa.budget, 8); // newspaper costs 2
});

test('USSR influence moves the meter toward 0', () => {
  const r = run(start(), { decisions: { ussr: D(['pravda'], 'india', 'spin') } }); // 2 + 0 = 2
  assert.equal(r.after.meter, 3);
});

test('cap: Spin 2 + India bonus 2 = 4 is capped at 2 meter points', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'spin') }, india: { scores: { usa: 2 } } });
  assert.equal(r.after.meter, 7);
  assert.ok(r.lines.some((l) => l.includes('capped at 2')));
});

test('cap: a Lie (3) alone is capped at 2', () => {
  const r = run(start(), { decisions: { ussr: D(['pravda'], 'india', 'lie') } });
  assert.equal(r.after.meter, 3);
});

test('credibility below 3: −1 influence (Truth 1 + bonus 1 − 1 = 1)', () => {
  const r = run(start({ usa: { credibility: 2 } }), { decisions: { usa: D(['newspaper'], 'india', 'truth') }, india: { scores: { usa: 1 } } });
  assert.equal(r.after.meter, 6);
});

test('credibility exactly 3 has no penalty (Truth 1 + bonus 1 = 2)', () => {
  const r = run(start({ usa: { credibility: 3 } }), { decisions: { usa: D(['newspaper'], 'india', 'truth') }, india: { scores: { usa: 1 } } });
  assert.equal(r.after.meter, 7);
});

test('the low-credibility penalty never makes influence negative (Truth 1 − 1 = 0)', () => {
  const r = run(start({ usa: { credibility: 0 } }), { decisions: { usa: D(['newspaper'], 'india', 'truth') } });
  assert.equal(r.after.meter, 5);
});

test('enemy public is worth half: Truth 1 → 0.5, the meter allows half points', () => {
  const r = run(start(), { decisions: { ussr: D(['pravda'], 'enemy', 'truth') } });
  assert.equal(r.after.meter, 4.5);
});

test('enemy public half is taken before the cap: Lie 3 + bonus 2 = 5, half = 2.5, capped at 2', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'enemy', 'lie') }, india: { scores: { usa: 2 } } });
  assert.equal(r.after.meter, 7);
});

test('home public: Credibility +1, no meter movement', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'home', 'spin') } });
  assert.equal(r.after.meter, 5);
  assert.equal(r.after.teams.usa.credibility, 6);
});

test('home public at Credibility 10 stays at 10', () => {
  const r = run(start({ usa: { credibility: 10 } }), { decisions: { usa: D(['newspaper'], 'home', 'truth') } });
  assert.equal(r.after.teams.usa.credibility, 10);
});

test('both campaigns: USA +2 and USSR −2 leave the meter at 5', () => {
  const r = run(start(), {
    decisions: { usa: D(['newspaper'], 'india', 'spin'), ussr: D(['pravda'], 'india', 'truth') },
    india: { scores: { usa: 1, ussr: 1 } }, // USA 2+1=3 → 2; USSR 1+1=2
  });
  assert.equal(r.after.meter, 5);
});

test('India bonus is limited to 0..2', () => {
  assert.equal(campaignValue({ truth: 'truth', bonus: 7, credibility: 5, audience: 'india' }, rules).value, 3);
  assert.equal(campaignValue({ truth: 'truth', bonus: -4, credibility: 5, audience: 'india' }, rules).value, 1);
});

test('two media are one campaign: influence is not doubled', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper', 'poster'], 'india', 'truth') } });
  assert.equal(r.after.meter, 6);
  assert.equal(r.after.teams.usa.budget, 6); // 2 + 2
});

test('no orders at all: nothing changes', () => {
  const r = run(start(), {});
  assert.equal(r.after.meter, 5);
  assert.deepEqual(r.after.teams, start().teams);
});

// ---------- Jam ----------

test('Jam cancels a USA campaign whose only medium is radio (VOA); the USA still pays', () => {
  const r = run(start(), {
    decisions: { usa: D(['voa'], 'india', 'spin'), ussr: D(['jam', 'pravda'], 'india', 'truth') },
    india: { scores: { usa: 2 } },
  });
  // USA cancelled. USSR: Truth 1 + bonus 0 = 1 toward USSR.
  assert.equal(r.after.meter, 4);
  assert.equal(r.after.teams.usa.budget, 7); // VOA 3
  assert.equal(r.after.teams.ussr.budget, 6); // Jam 2 + Pravda 2
});

test('Jam does not cancel a USA campaign that also uses a non-radio medium', () => {
  const r = run(start(), {
    decisions: { usa: D(['voa', 'newspaper'], 'india', 'spin'), ussr: D(['jam', 'pravda'], 'india', 'truth') },
  });
  assert.equal(r.after.meter, 6); // USA +2, USSR −1
});

test('Jam alone is not a campaign; a USA campaign without radio is not affected', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'truth'), ussr: D(['jam'], 'india', 'lie') } });
  assert.equal(r.after.meter, 6);
  assert.equal(r.after.teams.ussr.budget, 8);
  assert.equal(isJammed(rules, { usa: D(['newspaper'], 'india', 'truth'), ussr: D(['jam'], 'india', 'lie') }), false);
});

// ---------- Expose ----------

test('exposeOutcome: wrong code, target told the truth, success', () => {
  assert.equal(exposeOutcome({ codeOk: false, targetTruth: 'lie' }, rules), 'wrongCode');
  assert.equal(exposeOutcome({ codeOk: true, targetTruth: 'truth' }, rules), 'notLying');
  assert.equal(exposeOutcome({ codeOk: true, targetTruth: 'spin' }, rules), 'success');
  assert.equal(exposeOutcome({ codeOk: true, targetTruth: 'lie' }, rules), 'success');
});

test('successful Expose: target −3 Credibility, meter 2 back plus 1 toward the exposer', () => {
  const r = run(start(), {
    decisions: { usa: D(['newspaper'], 'india', 'spin') }, // +2 → 7
    exposes: { ussr: { result: 'success' } }, // 3 toward USSR → 4
  });
  assert.equal(r.after.meter, 4);
  assert.equal(r.after.teams.usa.credibility, 2);
});

test('Expose with an invalid code word changes nothing', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'spin') }, exposes: { ussr: { result: 'wrongCode' } } });
  assert.equal(r.after.meter, 7);
  assert.equal(r.after.teams.usa.credibility, 5);
});

test('Expose against a campaign that told the truth changes nothing', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'truth') }, exposes: { ussr: { result: 'notLying' } } });
  assert.equal(r.after.meter, 6);
  assert.equal(r.after.teams.usa.credibility, 5);
});

test('Credibility never goes below 0 after an Expose', () => {
  const r = run(start({ usa: { credibility: 1 } }), { decisions: { usa: D(['newspaper'], 'india', 'lie') }, exposes: { ussr: { result: 'success' } } });
  assert.equal(r.after.teams.usa.credibility, 0);
});

test('this round\'s Expose does not change this round\'s low-credibility penalty', () => {
  // USSR is at 5 at the start of the round, so no penalty this round even though it ends at 2.
  const r = run(start(), { decisions: { ussr: D(['pravda'], 'india', 'truth') }, india: { scores: { ussr: 1 } }, exposes: { usa: { result: 'success' } } });
  // USSR 1 + 1 = 2 → 3; Expose 3 toward USA → 6.
  assert.equal(r.after.meter, 6);
});

// ---------- aid ----------

test('aid accepted from both sides: India +4 Development, meter moves cancel, both pay 3', () => {
  const r = run(start(), {
    decisions: { usa: D(['newspaper'], 'home', 'truth', { aidOffer: true }), ussr: D(['pravda'], 'home', 'truth', { aidOffer: true }) },
    india: { acceptedAid: ['usa', 'ussr'] },
  });
  assert.equal(r.after.teams.india.development, 4);
  assert.equal(r.after.meter, 5);
  assert.equal(r.after.teams.usa.budget, 5); // 10 − 2 − 3
  assert.equal(r.after.teams.ussr.budget, 5);
});

test('aid accepted from one side: meter 1 toward the giver', () => {
  const r = run(start(), { decisions: { ussr: D(['pravda'], 'home', 'truth', { aidOffer: true }) }, india: { acceptedAid: ['ussr'] } });
  assert.equal(r.after.meter, 4);
  assert.equal(r.after.teams.india.development, 2);
});

test('refused aid still costs the giver 3 Budget', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'home', 'truth', { aidOffer: true }) }, india: { acceptedAid: [] } });
  assert.equal(r.after.teams.usa.budget, 5);
  assert.equal(r.after.teams.india.development, 0);
});

test('India cannot accept aid that was not offered', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'home', 'truth') }, india: { acceptedAid: ['usa'] } });
  assert.equal(r.after.teams.india.development, 0);
  assert.equal(r.after.meter, 5);
});

test('aid moves the meter outside the campaign cap', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'lie', { aidOffer: true }) }, india: { acceptedAid: ['usa'] } });
  assert.equal(r.after.meter, 8); // campaign 2 (capped) + aid 1
});

// ---------- budget, Sputnik, limits ----------

test('Sputnik shock: after Round 1 the USA gets +3 Budget', () => {
  const r = scoreRound(start(), { round: 1, decisions: { usa: D(['newspaper'], 'india', 'truth') } }, rules);
  assert.equal(r.after.teams.usa.budget, 11); // 10 − 2 + 3
  const r2 = scoreRound(start(), { round: 2, decisions: { usa: D(['newspaper'], 'india', 'truth') } }, rules);
  assert.equal(r2.after.teams.usa.budget, 8);
});

test('an order over Budget is not counted: no cost, no campaign', () => {
  const r = run(start({ usa: { budget: 1 } }), { decisions: { usa: D(['film'], 'india', 'truth') } });
  assert.equal(r.after.teams.usa.budget, 1);
  assert.equal(r.after.meter, 5);
  assert.ok(r.lines.some((l) => l.includes('not counted') && l.includes('Not enough Budget')));
});

test('an order with 3 media, or a Lie in Round 1, is not counted', () => {
  const three = run(start(), { decisions: { usa: D(['newspaper', 'poster', 'tv'], 'india', 'truth') } });
  assert.equal(three.after.meter, 5);
  assert.equal(three.after.teams.usa.budget, 10);
  const lieR1 = scoreRound(start(), { round: 1, decisions: { ussr: D(['pravda'], 'india', 'lie') } }, rules);
  assert.equal(lieR1.after.meter, 5);
  assert.equal(lieR1.after.teams.ussr.budget, 10);
});

test('Budget never goes below 0', () => {
  // Valid orders cannot overspend, so check the floor through the clamp: 2 left, newspaper 2 = 0.
  const r = run(start({ usa: { budget: 2 } }), { decisions: { usa: D(['newspaper'], 'india', 'truth') } });
  assert.equal(r.after.teams.usa.budget, 0);
});

test('the meter summary is the first line', () => {
  const r = run(start(), { decisions: { usa: D(['newspaper'], 'india', 'truth') } });
  assert.equal(r.lines[0], 'Meter 5 → 6 (1 toward USA).');
});

test('unspent Budget carries over (nothing resets it)', () => {
  const r = run(start({ ussr: { budget: 13 } }), { decisions: { ussr: D(['pravda'], 'india', 'truth') } });
  assert.equal(r.after.teams.ussr.budget, 11);
});

test('the meter stays within 0..10', () => {
  assert.equal(run(start({ meter: 9.5 }), { decisions: { usa: D(['newspaper'], 'india', 'spin') } }).after.meter, 10);
  assert.equal(run(start({ meter: 0.5 }), { decisions: { ussr: D(['pravda'], 'india', 'spin') } }).after.meter, 0);
});

test('decisionCost and checkDecision', () => {
  assert.equal(decisionCost(rules, 'usa', D(['film', 'tv'], 'india', 'truth', { aidOffer: true })), 12); // 5 + 4 + 3
  assert.deepEqual(checkDecision(rules, 'usa', 2, D(['newspaper'], 'india', 'truth'), 10), []);
  assert.ok(checkDecision(rules, 'usa', 1, D(['newspaper'], 'india', 'lie'), 10).some((e) => e.includes('not allowed in Round 1')));
  assert.ok(checkDecision(rules, 'usa', 2, D(['film', 'tv'], 'india', 'truth'), 8).includes('Not enough Budget.'));
  assert.ok(checkDecision(rules, 'usa', 2, D(['film', 'tv', 'poster'], 'india', 'truth'), 20).some((e) => e.startsWith('At most 2')));
});

test('results lines shown to students never mention moles', () => {
  const r = run(start(), {
    decisions: { usa: D(['voa'], 'india', 'spin', { aidOffer: true }), ussr: D(['jam', 'film'], 'enemy', 'lie') },
    india: { scores: { usa: 2, ussr: 1 }, acceptedAid: ['usa'] }, exposes: { usa: { result: 'success' }, ussr: { result: 'wrongCode' } },
  });
  assert.ok(r.lines.length > 3);
  assert.ok(r.lines.every((l) => !/mole|code word used|sabotage/i.test(l)));
});

// ---------- hearing ----------

test('hearing: most votes is accused; a tie or no votes means nobody', () => {
  assert.equal(tallyVotes({ 'USA-1': 'USA-4', 'USA-2': 'USA-4', 'USA-3': 'USA-1' }).accused, 'USA-4');
  assert.equal(tallyVotes({ 'USA-1': 'USA-4', 'USA-2': 'USA-3' }).accused, null);
  assert.equal(tallyVotes({ 'USA-1': 'USA-4', 'USA-2': 'USA-4', 'USA-3': 'USA-2', 'USA-5': 'USA-2' }).accused, null);
  assert.equal(tallyVotes({}).accused, null);
  assert.equal(tallyVotes(undefined).accused, null);
});

test('hearing: correct accusation +1 Credibility, wrong −2, tie changes nothing', () => {
  assert.deepEqual(hearingEffect({ accused: 'USA-4', moleCode: 'USA-4', credibility: 5 }, rules), { correct: true, delta: 1, credibility: 6 });
  assert.deepEqual(hearingEffect({ accused: 'USA-2', moleCode: 'USA-4', credibility: 5 }, rules), { correct: false, delta: -2, credibility: 3 });
  assert.deepEqual(hearingEffect({ accused: null, moleCode: 'USA-4', credibility: 5 }, rules), { correct: null, delta: 0, credibility: 5 });
  assert.equal(hearingEffect({ accused: 'USA-4', moleCode: 'USA-4', credibility: 10 }, rules).credibility, 10);
  assert.equal(hearingEffect({ accused: 'USA-2', moleCode: 'USA-4', credibility: 1 }, rules).credibility, 0);
});

test('a caught mole can no longer pass code words; a wrongly accused team does not catch them', () => {
  assert.equal(moleCaught({ accused: 'USA-4', correct: true }, 'USA-4'), true);
  assert.equal(moleCaught({ accused: 'USA-2', correct: false }, 'USA-4'), false);
  assert.equal(moleCaught({ accused: null, correct: null }, 'USA-4'), false);
  assert.equal(moleCaught(undefined, 'USA-4'), false);
});

// ---------- moles and winning ----------

test('pickGoals: two different goals from the list', () => {
  const seq = [0.1, 0.1, 0.9];
  const goals = pickGoals(rules, () => seq.shift());
  assert.deepEqual(goals, ['lie', 'enemyR3']);
});

test('suggestSabotage reads the decisions; "wrong audience" is left to the facilitators', () => {
  const ds = {
    1: { usa: D(['film'], 'india', 'truth') },
    2: { usa: D(['film', 'poster'], 'india', 'lie') },
    3: { usa: { ...D(['newspaper'], 'india', 'spin'), technique: 'enemy' } },
  };
  assert.deepEqual(suggestSabotage('usa', ds), { lie: true, film2: true, enemyR3: true, wrongAudience: null });
  assert.deepEqual(suggestSabotage('ussr', ds), { lie: false, film2: false, enemyR3: false, wrongAudience: null });
});

test('a code word counts as used only for a successful Expose after an Intercepted cable', () => {
  const exposes = { 2: { ussr: { result: 'success' } }, 3: { ussr: { result: 'success' } }, 4: { ussr: { result: 'wrongCode' } } };
  const cables = { ussr: { 2: { codeWordOk: true }, 4: { codeWordOk: true } } };
  assert.equal(codeWordUses('usa', { exposes, cables }), 1); // round 3 had no cable, round 4 failed
  assert.equal(codeWordUses('ussr', { exposes, cables }), 0);
});

test('a caught mole still scores sabotage goals', () => {
  const f = finalOutcome(start({ india: { development: 0 } }), [{ code: 'USA-4', team: 'usa', goalsTicked: 2, codeWordUses: 0 }], rules);
  assert.equal(f.molePoints[0].points, 2);
  assert.equal(f.meterAfter, 3); // the USA mole works for the USSR
});

test('mole points move the final meter before the winner is decided', () => {
  // Meter 5.5 would be a USA win; the USA mole's 1 point moves it to 4.5: USSR wins.
  const f = finalOutcome(start({ meter: 5.5 }), [
    { code: 'USA-4', team: 'usa', goalsTicked: 0, codeWordUses: 1 },
    { code: 'USSR-2', team: 'ussr', goalsTicked: 0, codeWordUses: 0 },
  ], rules);
  assert.equal(f.meterBefore, 5.5);
  assert.equal(f.meterAfter, 4.5);
  assert.equal(f.superpower, 'ussr');
});

test('win: meter exactly 5 is decided by Credibility; equal Credibility is a draw', () => {
  assert.equal(finalOutcome(start({ usa: { credibility: 6 }, ussr: { credibility: 4 } }), [], rules).superpower, 'usa');
  assert.equal(finalOutcome(start({ usa: { credibility: 2 }, ussr: { credibility: 4 } }), [], rules).superpower, 'ussr');
  const draw = finalOutcome(start(), [], rules);
  assert.equal(draw.superpower, 'draw');
  assert.equal(draw.tieBreak, true);
});

test('India wins with the meter between 4 and 6 (inclusive) and Development 6 or more, even alongside a superpower', () => {
  const at = (meter, development) => finalOutcome(start({ meter, india: { development } }), [], rules);
  assert.equal(at(4, 6).indiaWins, true);
  assert.equal(at(6, 6).indiaWins, true);
  assert.equal(at(6, 6).superpower, 'usa'); // both win
  assert.equal(at(4, 8).superpower, 'ussr');
  assert.equal(at(6.5, 6).indiaWins, false);
  assert.equal(at(3.5, 9).indiaWins, false);
  assert.equal(at(5, 5).indiaWins, false);
});
