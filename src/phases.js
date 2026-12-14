// The phase table: what each phase is called, what the Host's "Next phase" button
// will do, and which screen each kind of device shows. Rejoining after a refresh
// works because every screen is chosen from this table and the current phase.

export const PHASES = [
  'lobby', 'briefing', 'newsflash', 'investigate', 'report', 'decide',
  'india', 'results', 'hearing', 'debrief', 'ended',
];

export const PHASE_INFO = {
  lobby: { label: 'Lobby', short: 'Students join with their codes.' },
  briefing: { label: 'Opening briefing', short: 'Everyone reads the opening briefing.' },
  newsflash: { label: 'News flash', short: 'The Host shows the bulletin. Folders unlock.' },
  investigate: { label: 'Investigate', short: 'Read the Archive and the Classified file.' },
  report: { label: 'Report', short: 'Every player submits the Report screen.' },
  decide: { label: 'Decide', short: 'Teams propose, vote and send the Decision Order.' },
  india: { label: 'India responds', short: 'India scores both campaigns and picks aid.' },
  results: { label: 'Results', short: 'New scores, then "What really happened".' },
  hearing: { label: 'Loyalty hearing', short: 'Each superpower team votes on who the mole is.' },
  debrief: { label: 'Debrief', short: 'Reveal the moles and every secret. Discuss.' },
  ended: { label: 'Game over', short: 'Thanks for playing.' },
};

const ROUND_STEPS = ['newsflash', 'investigate', 'report', 'decide', 'india', 'results'];

export function isTutorial(round, rules) {
  return !!rules?.rounds?.find((r) => r.n === round)?.tutorial;
}

export function stepsFor(round, rules) {
  return isTutorial(round, rules) ? ROUND_STEPS.filter((p) => p !== 'report') : ROUND_STEPS;
}

// Where "Next phase" goes from (phase, round). Pure: used by the Host and by tests.
export function nextPhase(phase, round, rules) {
  const lastRound = rules?.rounds?.length ?? 4;
  if (phase === 'lobby') return { phase: 'briefing', round: 0 };
  if (phase === 'briefing') return { phase: 'newsflash', round: 1 };
  if (phase === 'hearing') return { phase: 'newsflash', round: 3 };
  if (phase === 'debrief') return { phase: 'ended', round };
  if (phase === 'ended') return null;
  const steps = stepsFor(round, rules);
  const i = steps.indexOf(phase);
  if (i >= 0 && i < steps.length - 1) return { phase: steps[i + 1], round };
  if (phase === 'results') {
    if (round === 2) return { phase: 'hearing', round }; // hearing opens Day 2
    if (round >= lastRound) return { phase: 'debrief', round };
    return { phase: 'newsflash', round: round + 1 };
  }
  return null;
}

export function phaseMinutes(phase, round, rules) {
  const pm = rules?.phaseMinutes;
  if (!pm) return 0;
  if (phase === 'briefing' || phase === 'hearing' || phase === 'debrief') return pm[phase] || 0;
  const table = isTutorial(round, rules) ? pm.tutorial : pm.round;
  return table?.[phase] || 0;
}

// One line for the Host's button: what pressing Next will do.
export function describeNext(phase, round, rules) {
  const n = nextPhase(phase, round, rules);
  if (!n) return 'The game is over.';
  const r = rules?.rounds?.find((x) => x.n === n.round);
  const mins = phaseMinutes(n.phase, n.round, rules);
  const roundTxt = n.round !== round && r ? ` Round ${r.n}: ${r.title}.` : '';
  const extra = {
    report: ' Correct code words become cables at the end of this phase.',
    india: ' Decision Orders lock now.',
    results: ' The Host calculates the round (written once).',
    hearing: ' Day 2 begins.',
  }[n.phase] || '';
  return `Go to ${PHASE_INFO[n.phase].label}${mins ? ` (${mins} min)` : ''}.${roundTxt} ${PHASE_INFO[n.phase].short}${extra}`;
}

// Which terminal icons are unlocked. Returns a Set of icon ids.
export function unlockedIcons(phase, round, team, rules, game) {
  const sp = team !== 'india';
  const open = new Set(['telegrams']);
  const inRound = ROUND_STEPS.includes(phase);
  if (inRound || phase === 'hearing' || phase === 'debrief' || phase === 'ended') {
    open.add('archive');
    if (sp && !isTutorial(round, rules) && inRound) open.add('classified');
  }
  if (sp && phase === 'decide') { open.add('decision'); open.add('expose'); }
  if (!sp && (phase === 'decide' || phase === 'india')) open.add('indiaDesk');
  if (sp && game?.cables?.[team] && Object.keys(game.cables[team]).length) open.add('cables');
  if (phase === 'results' || (round > 1 && inRound) || phase === 'hearing' || phase === 'debrief') open.add('results');
  return open;
}

// Which main screen a player's phone shows.
export function playerScreen(phase, team) {
  const sp = team !== 'india';
  switch (phase) {
    case 'lobby': return 'waiting';
    case 'briefing': return 'briefing';
    case 'newsflash': return 'newsflash';
    case 'investigate': return 'archive';
    case 'report': return 'report';
    case 'decide': return 'decide';
    case 'india': return sp ? 'waitIndia' : 'indiaScore';
    case 'results': return 'results';
    case 'hearing': return sp ? 'hearing' : 'waitHearing';
    case 'debrief': return 'debrief';
    default: return 'ended';
  }
}
