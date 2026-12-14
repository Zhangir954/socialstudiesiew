// DEMO DATA for building and testing screens without a database.
// Shaped exactly like games/{room}/ in the database. All texts are labelled
// placeholders: real historical content comes only from content/rounds/*.json.
//
// Open any view with ?demo&phase=decide&round=2&code=USA-4 (etc.) after the #/view part,
// e.g.  #/play?demo&phase=report&round=2&code=USSR-2
import { scoreRound } from './rules.js';

const CODES = {
  usa: ['USA-1', 'USA-2', 'USA-3', 'USA-4', 'USA-5'],
  ussr: ['USSR-1', 'USSR-2', 'USSR-3', 'USSR-4', 'USSR-5'],
  india: ['INDIA-1', 'INDIA-2', 'INDIA-3', 'INDIA-4'],
};

export function teamOfCode(code) {
  const p = String(code || '').split('-')[0].toLowerCase();
  return ['usa', 'ussr', 'india'].includes(p) ? p : null;
}

export function fakeGame(rules, { phase = 'investigate', round = 2, minutesLeft } = {}) {
  const jobs = rules.jobs;
  const players = {};
  for (const [team, codes] of Object.entries(CODES)) {
    codes.forEach((code, i) => {
      players[code] = {
        team,
        job: jobs[team][i],
        isMole: code === 'USA-4' || code === 'USSR-2',
        goals: code === 'USA-4' ? ['lie', 'film2'] : code === 'USSR-2' ? ['wrongAudience', 'enemyR3'] : null,
        uid: `demo-${code}`,
        connected: !(code === 'USSR-5' || code === 'INDIA-3'),
        lastSeen: Date.now() - (code === 'USSR-5' ? 95000 : 2000),
      };
    });
  }
  const mins = minutesLeft ?? 2.6;
  const r = Math.max(round, 1);
  const g = {
    hostLock: { uid: 'demo-host', heartbeatAt: Date.now() },
    phase,
    round,
    phaseEndsAt: Date.now() + mins * 60000,
    paused: false,
    teams: {
      usa: { budget: 7, credibility: 6, development: 0, terminalUid: 'demo-term-usa' },
      ussr: { budget: 8, credibility: 4, development: 0, terminalUid: 'demo-term-ussr' },
      india: { budget: 0, credibility: 0, development: 2, terminalUid: null },
    },
    meter: 6,
    players,
    answers: {
      [r]: {
        'USA-1': { analysis: 'Demo answer', report: '', submittedAt: Date.now() - 20000 },
        'USSR-3': { analysis: 'Demo answer', report: '', submittedAt: Date.now() - 9000 },
      },
    },
    proposals: {
      [r]: {
        usa: {
          'USA-2': { media: ['newspaper', 'voa'], audience: 'india', technique: 'hero', truth: 'spin', headline: '(demo) a student-written headline', vote: 'USA-2' },
          'USA-4': { media: ['film'], audience: 'enemy', technique: 'enemy', truth: 'lie', headline: '(demo) another proposal', vote: 'USA-4' },
          'USA-5': { vote: 'USA-2' },
        },
        ussr: {
          'USSR-1': { media: ['pravda', 'jam'], audience: 'india', technique: 'bandwagon', truth: 'truth', headline: '(demo) a student-written headline', vote: 'USSR-1' },
          'USSR-2': { vote: 'USSR-1' },
        },
        india: {
          'INDIA-2': { technique: 'omission', text: '(demo) draft broadcast text', vote: 'INDIA-2', scoreUsa: 1, scoreUssr: 2, accept: ['ussr'] },
          'INDIA-4': { vote: 'INDIA-2', scoreUsa: 0, scoreUssr: 2, accept: ['usa', 'ussr'] },
        },
      },
    },
    decisions: {},
    india: {},
    cables: {},
    exposes: {},
    hearing: {},
    // Round 1 results calculated by the real rules engine from sample orders.
    results: {
      1: scoreRound(
        { meter: rules.start.meter, teams: { usa: { budget: 10, credibility: 5 }, ussr: { budget: 10, credibility: 5 }, india: { development: 0 } } },
        {
          round: 1,
          decisions: {
            usa: { media: ['newspaper', 'voa'], audience: 'india', technique: 'hero', truth: 'spin', aidOffer: false },
            ussr: { media: ['pravda'], audience: 'india', technique: 'bandwagon', truth: 'truth', aidOffer: true },
          },
          india: { scores: { usa: 1, ussr: 2 }, acceptedAid: ['ussr'] },
        },
        rules),
    },
    moleTicks: { usa: { lie: true } },
    log: {
      a: { t: Date.now() - 300000, text: 'Game created (demo).' },
      b: { t: Date.now() - 200000, text: 'USA-3 joined.' },
      c: { t: Date.now() - 90000, text: 'USSR-5 disconnected.' },
      d: { t: Date.now() - 30000, text: 'USA terminal claimed by a laptop.' },
    },
  };
  // Rounds 2-4: the longest possible results list (both pay, Jam, both Expose, both aid),
  // so the screens are checked against the worst case.
  if (r >= 2) {
    g.results[r] = scoreRound(
      { meter: 6, teams: { usa: { budget: 10, credibility: 6 }, ussr: { budget: 10, credibility: 2 }, india: { development: 2 } } },
      {
        round: r,
        decisions: {
          usa: { media: ['voa', 'newspaper'], audience: 'india', technique: 'hero', truth: 'spin', aidOffer: true },
          ussr: { media: ['jam', 'pravda'], audience: 'enemy', technique: 'fear', truth: 'lie', aidOffer: true },
        },
        india: { scores: { usa: 2, ussr: 1 }, acceptedAid: ['usa', 'ussr'] },
        exposes: { usa: { result: 'success' }, ussr: { result: 'wrongCode' } },
      },
      rules);
  }
  if (['india', 'results', 'debrief', 'ended'].includes(phase)) {
    g.decisions[r] = {
      usa: { media: ['newspaper', 'voa'], audience: 'india', technique: 'hero', truth: 'spin', headline: '(demo) USA headline', aidOffer: true, submittedBy: 'USA-1', submittedAt: Date.now() - 60000 },
      ussr: { media: ['pravda', 'jam'], audience: 'india', technique: 'bandwagon', truth: 'truth', headline: '(demo) USSR headline', aidOffer: true, submittedBy: 'USSR-1', submittedAt: Date.now() - 50000 },
    };
  }
  if (r >= 2 && !['newsflash', 'investigate', 'report'].includes(phase)) {
    g.cables.ussr = { [r]: { codeWordOk: true, fromRound: r, text: '(demo) Intercepted cable: the code word for the USA file was received.' } };
  }
  return g;
}

// Placeholder round content in the same shape as content/rounds/roundN.json.
// Every text here is a labelled placeholder, never a historical claim.
export function fakeRound(n, rules) {
  const meta = rules.rounds.find((r) => r.n === n) || { n, title: '?', date: '' };
  const item = (team, i, type) => ({
    title: `[Placeholder] ${team.toUpperCase()} archive item ${i}`,
    type,
    file: `media/${team}/r${n}-placeholder-${i}.${type === 'video' ? 'mp4' : 'jpg'}`,
    excerpt: 'Placeholder excerpt. The real excerpt (max ~150 words, copied from the source page) is added in Phase B.',
    citation: { archive: 'Archive name', item: 'Item title', date: 'Date', url: 'https://example.org/placeholder' },
    verify: false,
  });
  return {
    n,
    title: meta.title,
    date: meta.date,
    newsflash: `[Placeholder news flash for Round ${n}: ${meta.title}, ${meta.date}. Real bulletin text comes from content/rounds/round${n}.json in Phase B.]`,
    archive: {
      usa: [item('usa', 1, 'image'), item('usa', 2, 'text')],
      ussr: [item('ussr', 1, 'image'), item('ussr', 2, 'text')],
      india: [item('india', 1, 'image'), item('india', 2, 'text')],
    },
    classified: meta.tutorial ? null : {
      usa: { text: '[Placeholder classified secret for the USA team.]', codeWordHash: null, verify: true },
      ussr: { text: '[Placeholder classified secret for the USSR team.]', codeWordHash: null, verify: true },
    },
    aidOffers: {
      usa: { title: '[Placeholder] US aid offer', text: 'Placeholder. Real offer text is checked in Phase B.', verify: true },
      ussr: { title: '[Placeholder] Soviet aid offer', text: 'Placeholder. Real offer text is checked in Phase B.', verify: true },
    },
    question: `[Placeholder analysis question for Round ${n}]`,
    whatHappened: {
      text: '[Placeholder] One sentence about the real effect, with a citation, comes in Phase B.',
      item: item('usa', 9, 'image'),
    },
  };
}

export function parseDemoParams(query) {
  const p = new URLSearchParams(query);
  return {
    demo: p.has('demo'),
    phase: p.get('phase') || undefined,
    round: p.has('round') ? Number(p.get('round')) : undefined,
    code: p.get('code') || undefined,
    team: p.get('team') || undefined,
    room: p.get('room') || undefined,
    paused: p.has('paused'),
  };
}

export { CODES };
