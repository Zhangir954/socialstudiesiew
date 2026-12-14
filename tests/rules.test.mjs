// Security-rule tests. Run with: npm run test:rules  (starts the Firebase emulators for you)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';

const R = 'TEST';
const P = (p) => `games/${R}/${p}`;
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-cold-war',
    database: { host: '127.0.0.1', port: 9000, rules: readFileSync('database.rules.json', 'utf8') },
  });
});
after(async () => { await env?.cleanup(); });

// A room in Round 2, Investigate. Host uid "host". USA-3 claimed by uid "p3" (loyal),
// USA-4 by "p4" (mole). USSR-1 by "s1". USA terminal by "tusa".
beforeEach(async () => {
  await env.clearDatabase();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.database().ref(`games/${R}`).set({
      createdAt: 1,
      hostLock: { uid: 'host', heartbeatAt: 1 },
      hostKeys: { HOSTKEY1: true },
      hostClaims: { host: 'HOSTKEY1' },
      phase: 'investigate', round: 2, phaseEndsAt: 5, paused: false, meter: 5,
      teams: { usa: { budget: 10, credibility: 5 }, ussr: { budget: 10, credibility: 5 }, india: { development: 0 } },
      players: {
        'USA-3': { team: 'usa', job: 'Analyst', uid: 'p3', connected: true },
        'USA-4': { team: 'usa', job: 'Editor', uid: 'p4', connected: true },
        'USA-5': { team: 'usa', job: 'Diplomat' },
        'USSR-1': { team: 'ussr', job: 'Commander', uid: 's1', connected: true },
        'INDIA-1': { team: 'india', job: "PM's Office" },
      },
      secrets: { 'USA-3': { isMole: false }, 'USA-4': { isMole: true }, 'USSR-1': { isMole: false } },
      keys: { 'USA-3': { K3A: true }, 'USA-4': { K4B: true }, 'USA-5': { K5C: true }, 'USSR-1': { S1D: true }, 'INDIA-1': { I1E: true } },
      claims: { 'USA-3': { p3: 'K3A' }, 'USA-4': { p4: 'K4B' }, 'USSR-1': { s1: 'S1D' } },
      members: { p3: { code: 'USA-3', team: 'usa' }, p4: { code: 'USA-4', team: 'usa' }, s1: { code: 'USSR-1', team: 'ussr' }, tusa: { team: 'usa', terminal: true } },
      pins: { usa: { 1111: true }, ussr: { 2222: true }, india: { 3333: true } },
      terminalClaims: { usa: { tusa: '1111' } },
      terminals: { usa: { uid: 'tusa', connected: true } },
      codeWords: { usa: { 2: 'ALPHA' }, ussr: { 2: 'BRAVO' } },
      cables: { ussr: { 2: { codeWordOk: true, fromRound: 2, text: 'x' } } },
      log: { a: { t: 1, text: 'created' } },
    });
  });
});

const db = (uid) => (uid ? env.authenticatedContext(uid).database() : env.unauthenticatedContext().database());
const setPhase = (phase) => env.withSecurityRulesDisabled((c) => c.database().ref(P('phase')).set(phase));

test('nobody signed out can read anything', async () => {
  await assertFails(db(null).ref(P('phase')).once('value'));
});

test('anyone signed in can create a new room only as its host', async () => {
  const room = { hostLock: { uid: 'newhost', heartbeatAt: 1 }, hostKeys: { K: true }, hostClaims: { newhost: 'K' }, phase: 'lobby', round: 0 };
  await assertSucceeds(db('newhost').ref('games/NEWR').set(room));
  await assertFails(db('sneaky').ref('games/OTHR').set(room)); // lock names someone else
  await assertFails(db('sneaky').ref(P('phase')).set('lobby')); // and cannot overwrite an existing room
});

test('host takeover needs the host key', async () => {
  await assertFails(db('laptop2').ref(P('')).update({ 'hostClaims/laptop2': 'WRONG', 'hostLock': { uid: 'laptop2', heartbeatAt: 2 } }));
  await assertSucceeds(db('laptop2').ref(P('')).update({ 'hostClaims/laptop2': 'HOSTKEY1', 'hostLock': { uid: 'laptop2', heartbeatAt: 2 } }));
});

test('a player claims a code only with its secret key, and only if unclaimed', async () => {
  const claim = (uid, code, key) => db(uid).ref(P('')).update({
    [`claims/${code}/${uid}`]: key, [`players/${code}/uid`]: uid, [`players/${code}/connected`]: true,
    [`members/${uid}`]: { code, team: code.split('-')[0].toLowerCase() },
  });
  await assertFails(claim('kid', 'USA-5', 'NOPE'));
  await assertFails(claim('kid', 'USA-4', 'K4B')); // already claimed by p4: the mole cannot be stolen
  await assertSucceeds(claim('kid', 'USA-5', 'K5C'));
  await assertSucceeds(claim('kid', 'USA-5', 'K5C')); // rejoin after refresh
});

test('a member can read the roster; an outsider cannot', async () => {
  await assertSucceeds(db('p3').ref(P('players')).once('value'));
  await assertSucceeds(db('p3').ref(P('phase')).once('value'));
  await assertFails(db('outsider').ref(P('players')).once('value'));
});

test("a player cannot read another player's isMole, but can read their own", async () => {
  await assertSucceeds(db('p4').ref(P('secrets/USA-4')).once('value'));
  await assertFails(db('p3').ref(P('secrets/USA-4')).once('value'));
  await assertFails(db('p3').ref(P('secrets')).once('value'));
});

test('students cannot read keys, PINs, claims, the log, or the whole room', async () => {
  for (const path of ['keys', 'pins', 'claims', 'terminalClaims', 'hostKeys', 'log', 'moleTicks', 'hearingResult', 'final', '']) {
    await assertFails(db('p3').ref(P(path)).once('value'));
    await assertFails(db('tusa').ref(P(path)).once('value'));
  }
});

test("code words: own team only", async () => {
  await assertSucceeds(db('p3').ref(P('codeWords/usa')).once('value'));
  await assertSucceeds(db('tusa').ref(P('codeWords/usa')).once('value'));
  await assertFails(db('p3').ref(P('codeWords/ussr')).once('value'));
  await assertFails(db('s1').ref(P('codeWords/usa')).once('value'));
});

test('students cannot change phase, scores, meter, results or cables', async () => {
  for (const [path, val] of [['phase', 'results'], ['round', 4], ['meter', 10], ['teams/usa/credibility', 10], ['results/2', { x: 1 }], ['cables/usa/2', { codeWordOk: true }], ['secrets/USA-3/isMole', true]]) {
    await assertFails(db('p3').ref(P(path)).set(val));
    await assertFails(db('tusa').ref(P(path)).set(val));
  }
  await assertSucceeds(db('host').ref(P('meter')).set(6));
});

test('answers: own code, current round, Investigate/Report only; private', async () => {
  const a = { analysis: 'x', report: 'y', submittedAt: 1 };
  await assertSucceeds(db('p3').ref(P('answers/2/USA-3')).set(a));
  await assertFails(db('p3').ref(P('answers/2/USA-4')).set(a)); // someone else's
  await assertFails(db('p3').ref(P('answers/3/USA-3')).set(a)); // wrong round
  await assertFails(db('p4').ref(P('answers/2/USA-3')).once('value')); // cannot read others' reports
  await setPhase('decide');
  await assertFails(db('p3').ref(P('answers/2/USA-3')).set(a)); // phase over
});

test('proposals: own team, own code, during Decide; other team cannot read them', async () => {
  await setPhase('decide');
  await assertSucceeds(db('p3').ref(P('proposals/2/usa/USA-3')).set({ technique: 'hero', vote: 'USA-3' }));
  await assertFails(db('p3').ref(P('proposals/2/usa/USA-4')).set({ vote: 'USA-3' }));
  await assertFails(db('p3').ref(P('proposals/2/ussr/USA-3')).set({ vote: 'USA-3' }));
  await assertSucceeds(db('p4').ref(P('proposals/2/usa')).once('value'));
  await assertFails(db('s1').ref(P('proposals/2/usa')).once('value'));
});

test("decisions: only the team's terminal, only in Decide; players and the other team cannot", async () => {
  const d = { media: ['newspaper'], audience: 'india', technique: 'hero', truth: 'spin', headline: 'h' };
  await assertFails(db('tusa').ref(P('decisions/2/usa')).set(d)); // still Investigate
  await setPhase('decide');
  await assertSucceeds(db('tusa').ref(P('decisions/2/usa')).set(d));
  await assertFails(db('p3').ref(P('decisions/2/usa')).set(d)); // a player, not the terminal
  await assertFails(db('tusa').ref(P('decisions/2/ussr')).set(d)); // another team's decision
  await assertFails(db('s1').ref(P('decisions/2/usa')).once('value')); // other team cannot peek
  await assertSucceeds(db('host').ref(P('decisions/2/ussr')).set(d)); // manual mode
});

test('a terminal claim needs the right team PIN', async () => {
  const claim = (uid, team, pin) => db(uid).ref(P('')).update({
    [`terminalClaims/${team}/${uid}`]: pin, [`terminals/${team}/uid`]: uid, [`members/${uid}`]: { team, terminal: true },
  });
  await assertFails(claim('lap', 'ussr', '9999'));
  await assertFails(claim('lap', 'ussr', '1111')); // the USA PIN does not open the USSR terminal
  await assertSucceeds(claim('lap', 'ussr', '2222'));
});

test('expose: the terminal writes the code word, only the Host writes the result', async () => {
  await setPhase('decide');
  await env.withSecurityRulesDisabled((c) => c.database().ref(P('')).update({ 'terminalClaims/ussr/tussr': '2222', 'terminals/ussr/uid': 'tussr', 'members/tussr': { team: 'ussr', terminal: true } }));
  await assertSucceeds(db('tussr').ref(P('exposes/2/ussr')).update({ codeWord: 'ALPHA', target: 'usa', submittedAt: 1 }));
  await assertFails(db('tussr').ref(P('exposes/2/ussr/result')).set('success'));
  await assertFails(db('tusa').ref(P('exposes/2/ussr/codeWord')).set('x'));
});

test('cables: own team only', async () => {
  await assertSucceeds(db('s1').ref(P('cables/ussr')).once('value'));
  await assertFails(db('p3').ref(P('cables/ussr')).once('value'));
});

test('hearing votes: own code, own team, Hearing phase only', async () => {
  await assertFails(db('p3').ref(P('hearing/usa/votes/USA-3')).set('USA-4'));
  await setPhase('hearing');
  await assertSucceeds(db('p3').ref(P('hearing/usa/votes/USA-3')).set('USA-4'));
  await assertFails(db('p3').ref(P('hearing/usa/votes/USA-3')).set('USSR-1')); // must accuse a teammate
  await assertFails(db('p3').ref(P('hearing/usa/votes/USA-4')).set('USA-3')); // not your vote
  await assertFails(db('p3').ref(P('hearing/usa/accused')).set('USA-4'));
});

test("india/{round}: only India's terminal (or the Host)", async () => {
  await setPhase('india');
  await env.withSecurityRulesDisabled((c) => c.database().ref(P('')).update({ 'terminalClaims/india/tind': '3333', 'terminals/india/uid': 'tind', 'members/tind': { team: 'india', terminal: true } }));
  await assertSucceeds(db('tind').ref(P('india/2/scores')).set({ usa: 1, ussr: 2 }));
  await assertFails(db('tusa').ref(P('india/2/scores')).set({ usa: 2, ussr: 0 }));
});

test('mole scoring ticks, the hearing tally and the final result: Host only', async () => {
  for (const [path, val] of [['moleTicks/usa/lie', true], ['hearingResult', { usa: { accused: 'USA-4' } }], ['final', { superpower: 'usa' }]]) {
    await assertFails(db('p3').ref(P(path)).set(val));
    await assertFails(db('tusa').ref(P(path)).set(val));
    await assertSucceeds(db('host').ref(P(path)).set(val));
  }
});

test("sabotage goals sit in the mole's own secrets: nobody else can read them", async () => {
  await env.withSecurityRulesDisabled((c) => c.database().ref(P('secrets/USA-4/goals')).set(['lie', 'film2']));
  await assertSucceeds(db('p4').ref(P('secrets/USA-4/goals')).once('value'));
  await assertFails(db('p3').ref(P('secrets/USA-4/goals')).once('value'));
  await assertFails(db('p4').ref(P('secrets/USA-4/goals')).set(['lie']));
});

test('results, the hearing tally and the final result are write-once, even for the Host', async () => {
  await assertSucceeds(db('host').ref(P('results/3')).set({ lines: ['a'] }));
  await assertFails(db('host').ref(P('results/3')).set({ lines: ['b'] }));
  await assertFails(db('host').ref(P('')).update({ 'results/3': { lines: ['c'] }, phase: 'results' })); // all or nothing
  await assertSucceeds(db('host').ref(P('hearingResult')).set({ usa: { accused: 'USA-4' } }));
  await assertFails(db('host').ref(P('hearingResult')).set({ usa: { accused: 'USA-3' } }));
  await assertSucceeds(db('host').ref(P('final')).set({ superpower: 'usa' }));
  await assertFails(db('host').ref(P('final')).set({ superpower: 'ussr' }));
});
