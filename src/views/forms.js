// Forms shared by the command terminal, the player phone (proposals) and the
// Host's manual mode: the Decision Order and the India Desk.
import { h } from '../ui/dom.js';
import { loadDraft, saveDraft } from '../ui/drafts.js';
import { TEAM_NAMES } from '../ui/retro.js';
import { aidOfferCitation } from '../ui/content-views.js';

// Decision Order for a superpower. `draftKey` = [room, who, round].
export function decisionForm({ rules, team, round, budget, draftKey, submitLabel = 'Send Decision Order', onSubmit, compact = false }) {
  const tutorial = rules.rounds.find((r) => r.n === round)?.tutorial;
  const menu = rules.media[team].filter((m) => !m.fromRound || round >= m.fromRound);
  const saved = draftKey ? loadDraft(...draftKey, 'decision', {}) : {};
  const state = { media: [], audience: '', technique: '', truth: '', headline: '', aidOffer: false, ...saved };

  const costLine = h('p.cost-line');
  const err = h('p.error', { role: 'alert' });
  const save = () => { if (draftKey) saveDraft(...draftKey, 'decision', state); update(); };

  const mediaBoxes = menu.map((m) => {
    const cb = h('input', { type: 'checkbox', value: m.id, checked: state.media.includes(m.id) });
    cb.addEventListener('change', () => {
      state.media = cb.checked ? [...state.media, m.id] : state.media.filter((x) => x !== m.id);
      save();
    });
    return h('label.opt', cb, h('span', m.label), h('span.cost', `${m.cost}`));
  });

  const radios = (name, list, disabled = () => false) => h('div.opt-grid', list.map((o) => {
    const rb = h('input', { type: 'radio', name: `${name}-${team}-${compact ? 'p' : 't'}`, value: o.id, checked: state[name] === o.id, disabled: disabled(o) });
    rb.addEventListener('change', () => { state[name] = o.id; save(); });
    return h(`label.opt${disabled(o) ? '.disabled' : ''}`, rb, h('span', o.label), o.influence ? h('span.cost', `+${o.influence}`) : null);
  }));

  const headline = h('input.headline', { type: 'text', maxLength: 90, placeholder: 'Your headline (write your own)', value: state.headline, 'aria-label': 'Headline' });
  headline.addEventListener('input', () => { state.headline = headline.value; save(); });
  const aid = h('input', { type: 'checkbox', checked: state.aidOffer });
  aid.addEventListener('change', () => { state.aidOffer = aid.checked; save(); });

  function cost() {
    const m = state.media.reduce((s, id) => s + (menu.find((x) => x.id === id)?.cost || 0), 0);
    return m + (state.aidOffer ? rules.aid.cost : 0);
  }
  function update() {
    const c = cost();
    costLine.textContent = `Cost ${c} of Budget ${budget}${state.media.length > rules.media.maxPerRound ? ` · max ${rules.media.maxPerRound} media` : ''}`;
    costLine.classList.toggle('over', c > budget || state.media.length > rules.media.maxPerRound);
    for (const lab of mediaBoxes) {
      const cb = lab.querySelector('input');
      cb.disabled = !cb.checked && state.media.length >= rules.media.maxPerRound;
    }
  }

  const form = h(`form.decision-form${compact ? '.compact' : ''}`, {
    onSubmit: (e) => {
      e.preventDefault();
      err.textContent = '';
      if (!state.media.length) return (err.textContent = 'Pick at least one medium.');
      if (state.media.length > rules.media.maxPerRound) return (err.textContent = `At most ${rules.media.maxPerRound} media.`);
      if (cost() > budget) return (err.textContent = 'Not enough Budget.');
      if (!state.audience || !state.technique || !state.truth) return (err.textContent = 'Choose audience, technique and truth level.');
      onSubmit?.({ ...state });
    },
  },
  h('fieldset', h('legend', `Media (max ${rules.media.maxPerRound})`), h('div.opt-grid', mediaBoxes)),
  h('fieldset', h('legend', 'Audience'), radios('audience', rules.audiences)),
  h('fieldset', h('legend', 'Technique'), radios('technique', rules.techniques)),
  h('fieldset', h('legend', 'Truth level'), radios('truth', rules.truth, (o) => tutorial && o.notInRounds?.includes(round))),
  h('fieldset', h('legend', 'Headline'), headline),
  h('fieldset', h('legend', 'Aid offer to India'), h('label.opt', aid, h('span', `Offer aid (costs ${rules.aid.cost} Budget)`))),
  costLine, err,
  h('button.primary.big', { type: 'submit' }, submitLabel));
  update();
  return form;
}

// India Desk: scoring card, aid offers and the All India Radio broadcast.
export function indiaDeskForm({ rules, round, phase, draftKey, decisions, aidOffers, onSubmit, compact = false, tab: startTab }) {
  const saved = draftKey ? loadDraft(...draftKey, 'india', {}) : {};
  const state = { scoreUsa: null, scoreUssr: null, accept: [], technique: '', text: '', ...saved };
  const save = () => draftKey && saveDraft(...draftKey, 'india', state);
  const nm = compact ? 'p' : 't';

  const scoreRow = (team, key) => h('div.score-row',
    h('h4', `${TEAM_NAMES[team]} campaign`),
    decisions?.[team]
      ? h('p.campaign', `“${decisions[team].headline}” · ${summarizeDecision(rules, team, decisions[team])}`)
      : h('p.muted', 'Not received yet.'),
    h('div.opt-grid.three', [0, 1, 2].map((v) => {
      const rb = h('input', { type: 'radio', name: `${key}-${nm}`, value: v, checked: state[key] === v });
      rb.addEventListener('change', () => { state[key] = v; save(); });
      return h('label.opt', rb, h('span', `+${v}`));
    })));

  const scoring = h('div.tab-panel',
    h('p', 'Score each campaign by Indian priorities: does it respect non-alignment, help development and tell the truth? 0, 1 or 2 bonus.'),
    scoreRow('usa', 'scoreUsa'), scoreRow('ussr', 'scoreUssr'));

  const aid = h('div.tab-panel',
    ['usa', 'ussr'].map((t) => {
      const offered = decisions?.[t]?.aidOffer;
      const cb = h('input', { type: 'checkbox', checked: state.accept.includes(t), disabled: !offered && phase === 'india' });
      cb.addEventListener('change', () => { state.accept = cb.checked ? [...state.accept, t] : state.accept.filter((x) => x !== t); save(); });
      return h('div.aid-offer', h('h4', aidOffers?.[t]?.title || `${TEAM_NAMES[t]} aid`),
        h('p', aidOffers?.[t]?.text || ''),
        aidOfferCitation(aidOffers?.[t]),
        h('label.opt', cb, h('span', offered ? 'Accept this aid' : 'Not offered this round')));
    }),
    h('p.muted', `Each accepted offer: Development +${rules.aid.indiaDevelopment}, meter moves ${rules.aid.meterTowardGiver} toward the giver.`));

  const text = h('textarea', { rows: compact ? 4 : 6, placeholder: 'Write your All India Radio broadcast', 'aria-label': 'Broadcast text', value: state.text });
  text.addEventListener('input', () => { state.text = text.value; save(); });
  const broadcast = h('div.tab-panel',
    h('fieldset', h('legend', 'Technique'), h('div.opt-grid', rules.techniques.map((o) => {
      const rb = h('input', { type: 'radio', name: `btech-${nm}`, value: o.id, checked: state.technique === o.id });
      rb.addEventListener('change', () => { state.technique = o.id; save(); });
      return h('label.opt', rb, h('span', o.label));
    }))),
    h('fieldset', h('legend', 'Broadcast'), text));

  const panels = { scoring, aid, broadcast };
  const labels = { scoring: 'Scoring Card', aid: 'Aid Offers', broadcast: 'Broadcast' };
  const tabs = h('menu.tabs', { role: 'tablist' });
  const body = h('div.tab-body');
  const show = (id) => {
    for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.id === id));
    body.replaceChildren(panels[id]);
  };
  for (const id of Object.keys(panels)) tabs.append(h('li', { role: 'tab', 'data-id': id, onClick: () => show(id) }, h('a', { href: '#', onClick: (e) => e.preventDefault() }, labels[id])));
  show(startTab || (phase === 'india' ? 'scoring' : 'broadcast'));

  return h(`form.india-form${compact ? '.compact' : ''}`, {
    onSubmit: (e) => { e.preventDefault(); onSubmit?.({ ...state }); },
  }, tabs, h('div.window.tab-window', h('div.window-body', body)),
  h('button.primary.big', { type: 'submit' }, phase === 'india' ? 'Send India’s response' : 'Send broadcast'));
}

// "Newspaper + Voice of America broadcast → India · Hero image · Spin · aid offered"
export function summarizeDecision(rules, team, d) {
  const lab = (list, id) => list.find((x) => x.id === id)?.label || id || '?';
  const media = (d.media || []).map((id) => lab(rules.media[team] || [], id)).join(' + ') || '?';
  const truth = d.truth === undefined ? '' : ` · ${lab(rules.truth, d.truth)}`; // India sees campaigns without the truth level
  return `${media} → ${lab(rules.audiences, d.audience)} · ${lab(rules.techniques, d.technique)}${truth}${d.aidOffer ? ' · aid offered' : ''}`;
}
