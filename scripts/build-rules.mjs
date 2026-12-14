// Builds database.rules.json (Firebase Realtime Database security rules).
// The rules file is long and repetitive, so it is generated from the readable helpers below.
// Run: node scripts/build-rules.mjs   (npm run rules)
//
// Who may do what (see README "Security rules"):
//   Host       = the uid in games/{room}/hostLock. Writes phase, scores, results, cables, setup.
//   Player     = the uid that claimed players/{code} with the code's secret key.
//                Writes only its own answers, proposals, hearing vote and presence.
//   Terminal   = the uid in terminals/{team}, claimed with the team PIN.
//                Writes only its team's decision, expose and (India) india/{round}.
//   Secrets (moles, PINs, player keys, host keys, code words of the other team) are never
//   readable by students. Rules cannot hide one field inside a readable node, so secrets
//   live in their own nodes (secrets/, keys/, pins/, claims/, codeWords/).
import { writeFileSync } from 'node:fs';

const G = (path) => `root.child('games/' + $room + '/${path}')`;
const GV = (expr) => `root.child('games/' + $room + '/' + ${expr})`; // dynamic path
const host = `${G('hostLock/uid')}.val() === auth.uid`;
const member = `(auth != null && ${GV(`'members/' + auth.uid`)}.exists())`;
const memberOf = (teamVar) => `${GV(`'members/' + auth.uid + '/team'`)}.val() === ${teamVar}`;
const isPlayer = (codeVar) => `${GV(`'players/' + ${codeVar} + '/uid'`)}.val() === auth.uid`;
const playerTeam = (codeVar, teamVar) => `${GV(`'players/' + ${codeVar} + '/team'`)}.val() === ${teamVar}`;
const terminalOf = (teamVar) => `${GV(`'terminals/' + ${teamVar} + '/uid'`)}.val() === auth.uid`;
const roundIs = `${G('round')}.val() + '' === $round`;
const phaseIn = (...ps) => `(${ps.map((p) => `${G('phase')}.val() === '${p}'`).join(' || ')})`;
const or = (...a) => `(${a.join(') || (')})`;
const and = (...a) => `(${a.join(') && (')})`;
const str = (max) => `newData.isString() && newData.val().length <= ${max}`;
const hostOnly = { '.write': host };
const publicRead = { '.read': member, '.write': host };

const PHASES = ['lobby', 'briefing', 'newsflash', 'investigate', 'report', 'decide', 'india', 'results', 'hearing', 'debrief', 'ended'];

const room = {
  // Anyone signed in may create a room that does not exist yet, but only with themselves as host.
  '.write': and('!data.exists()', 'auth != null',
    "newData.child('hostLock/uid').val() === auth.uid",
    "newData.child('hostKeys/' + newData.child('hostClaims/' + auth.uid).val()).exists()"),
  '.read': host,
  '.validate': '$room.matches(/^[A-Z]{4}$/)',

  createdAt: publicRead,
  // Host lock: readable by any signed-in device, so a second Host tab can show "Take over".
  hostLock: {
    '.read': 'auth != null',
    '.write': and("newData.child('uid').val() === auth.uid",
      or("data.child('uid').val() === auth.uid", "newData.parent().child('hostClaims/' + auth.uid).exists()")),
    '.validate': "newData.hasChildren(['uid', 'heartbeatAt'])",
  },
  hostKeys: { '.write': false }, // set only when the room is created
  hostClaims: {
    $uid: {
      '.write': '$uid === auth.uid',
      '.validate': "newData.parent().parent().child('hostKeys/' + newData.val()).exists()",
    },
  },

  // Copy of phase/round/timer for phones (one listener, so they always arrive together).
  // The rules below check the top-level fields, never this copy.
  clock: publicRead,
  phase: { ...publicRead, '.validate': `newData.isString() && newData.val().matches(/^(${PHASES.join('|')})$/)` },
  round: { ...publicRead, '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 4' },
  phaseEndsAt: { ...publicRead, '.validate': 'newData.isNumber()' },
  paused: { ...publicRead, '.validate': 'newData.isBoolean()' },
  pausedRemaining: { ...publicRead, '.validate': 'newData.isNumber()' },
  meter: { ...publicRead, '.validate': 'newData.isNumber() && newData.val() >= 0 && newData.val() <= 10' },
  teams: publicRead,
  // Write-once: results for a round, the hearing tally and the final result can be written
  // only if absent, so a repeated phase change can never apply them twice.
  results: { '.read': member, $round: { '.write': and(host, '!data.exists()') } },
  campaigns: publicRead, // India's view of each Decision Order (without the truth level)
  log: hostOnly,
  moleTicks: hostOnly, // moleTicks/{team}/{goalId}: true. Facilitators' sabotage ticks.
  hearingResult: { '.write': and(host, '!data.exists()') }, // the hearing tally, written once
  final: { '.write': and(host, '!data.exists()') }, // final meter with mole points and the winners, written once
  secrets: { ...hostOnly, $code: { '.read': isPlayer('$code') } }, // { isMole, goals[] (mole only) }
  keys: hostOnly, // keys/{code}/{key}: true. The secret half of each personal code.
  pins: hostOnly, // pins/{team}/{pin}: true
  codeWords: { ...hostOnly, $team: { '.read': memberOf('$team') } },

  players: {
    ...publicRead,
    $code: {
      uid: {
        // Claim a code: only if unclaimed (or already yours) and you wrote a valid key to claims/.
        '.write': and('newData.val() === auth.uid',
          `!data.exists() || data.val() === auth.uid`,
          "newData.parent().parent().parent().child('claims/' + $code + '/' + auth.uid).exists()"),
      },
      connected: { '.write': "newData.parent().child('uid').val() === auth.uid", '.validate': 'newData.isBoolean()' },
      lastSeen: { '.write': "newData.parent().child('uid').val() === auth.uid", '.validate': 'newData.isNumber()' },
    },
  },
  claims: {
    '.write': host, // the Host can release a code
    $code: {
      $uid: {
        '.write': '$uid === auth.uid',
        '.validate': GV(`'keys/' + $code + '/' + newData.val()`) + '.exists()',
      },
    },
  },
  members: {
    '.write': host,
    $uid: {
      '.read': '$uid === auth.uid',
      '.write': or('$uid === auth.uid', host),
      // A membership must match a claimed player code or a claimed terminal of the same team.
      '.validate': and("newData.child('team').isString()",
        or(
          and("newData.child('code').isString()",
            "newData.parent().parent().child('players/' + newData.child('code').val() + '/uid').val() === $uid",
            "newData.parent().parent().child('players/' + newData.child('code').val() + '/team').val() === newData.child('team').val()"),
          and("newData.child('terminal').val() === true",
            "newData.parent().parent().child('terminals/' + newData.child('team').val() + '/uid').val() === $uid"))),
    },
  },
  terminalClaims: {
    '.write': host,
    $team: {
      $uid: {
        '.write': '$uid === auth.uid',
        '.validate': GV(`'pins/' + $team + '/' + newData.val()`) + '.exists()',
      },
    },
  },
  terminals: {
    ...publicRead,
    $team: {
      uid: {
        '.write': and('newData.val() === auth.uid',
          "newData.parent().parent().parent().child('terminalClaims/' + $team + '/' + auth.uid).exists()"),
      },
      connected: { '.write': "newData.parent().child('uid').val() === auth.uid", '.validate': 'newData.isBoolean()' },
      at: { '.write': "newData.parent().child('uid').val() === auth.uid", '.validate': 'newData.isNumber()' },
    },
  },

  answers: {
    ...hostOnly,
    $round: {
      $code: {
        '.read': isPlayer('$code'),
        '.write': and(isPlayer('$code'), roundIs, phaseIn('investigate', 'report')),
        '.validate': "newData.hasChildren(['submittedAt'])",
        analysis: { '.validate': str(2000) },
        report: { '.validate': str(500) },
        codeWordHit: { '.validate': 'newData.isBoolean()' },
        submittedAt: { '.validate': 'newData.isNumber()' },
        $other: { '.validate': false },
      },
    },
  },
  proposals: {
    ...hostOnly,
    $round: {
      $team: {
        '.read': memberOf('$team'),
        $code: {
          '.write': and(isPlayer('$code'), playerTeam('$code', '$team'), roundIs, phaseIn('decide', 'india')),
          headline: { '.validate': str(90) },
          text: { '.validate': str(1000) },
        },
      },
    },
  },
  decisions: {
    ...hostOnly,
    $round: {
      $team: {
        '.read': memberOf('$team'),
        '.write': or(and(terminalOf('$team'), roundIs, phaseIn('decide'), "$team !== 'india'"), host),
        headline: { '.validate': str(90) },
      },
    },
  },
  india: {
    ...publicRead,
    $round: {
      '.write': or(and(terminalOf("'india'"), roundIs, phaseIn('decide', 'india')), host),
    },
  },
  cables: { ...hostOnly, $team: { '.read': memberOf('$team') } },
  exposes: {
    ...hostOnly,
    $round: {
      $team: {
        '.read': memberOf('$team'),
        codeWord: { '.write': and(terminalOf('$team'), roundIs, phaseIn('decide')), '.validate': str(60) },
        target: { '.write': and(terminalOf('$team'), roundIs, phaseIn('decide')), '.validate': "newData.val() === 'usa' || newData.val() === 'ussr'" },
        submittedAt: { '.write': and(terminalOf('$team'), roundIs, phaseIn('decide')), '.validate': 'newData.isNumber()' },
        // result: written by the Host only (inherited hostOnly)
      },
    },
  },
  hearing: {
    ...hostOnly,
    $team: {
      '.read': memberOf('$team'),
      votes: {
        $code: {
          '.write': and(isPlayer('$code'), playerTeam('$code', '$team'), phaseIn('hearing')),
          '.validate': and('newData.isString()', `${GV(`'players/' + newData.val() + '/team'`)}.val() === $team`),
        },
      },
    },
  },
};

const rules = { rules: { '.read': false, '.write': false, games: { $room: room } } };
writeFileSync(new URL('../database.rules.json', import.meta.url), JSON.stringify(rules, null, 2) + '\n');
console.log('database.rules.json written');
