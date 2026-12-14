// Shared blocks that render round content (news flash, classified file, briefing, "What really happened").
// Used by the Host, terminal, player and print views so every screen shows the same text and citations.
import { h } from './dom.js';
import { mediaBox, citation } from './retro.js';
import { store } from '../store.js';

// The analysis question can be one string or one per team.
export function questionFor(r, team) {
  if (!r?.question) return '';
  return typeof r.question === 'string' ? r.question : r.question[team] || '';
}

export function newsflashBlock(r, { big = false } = {}) {
  if (!r) return null;
  return h('div.newsflash-block',
    h(`p.typewriter${big ? '.big-type' : ''}`, r.newsflash),
    r.newsflashCitation ? h('div.newsflash-cite', citation(r.newsflashCitation)) : null);
}

// The plain code word never sits in the content JSON (only its SHA-256 hash).
// The Host hands it out at game time; until then a neutral placeholder shows.
export function codeWordFor(round, team) {
  return store.game?.codeWords?.[team]?.[round] || null;
}

function fillCodeWord(text, word) {
  return text.replace('{{CODEWORD}}', word || '(the Host fills this in when the game starts)');
}

export function classifiedBlock(file, { round, team, codeWord } = {}) {
  if (!file) return h('p', 'No classified file this round.');
  const word = codeWord ?? codeWordFor(round, team);
  return h('div.classified',
    h('div.stamp', 'TOP SECRET'),
    h('h3', file.title || 'Classified file'),
    file.text.split(/\n\n+/).map((p) => h('p.typewriter', fillCodeWord(p, word))),
    file.verify ? h('p.verify', '[VERIFY] Part of this file is not fully checked yet.') : null,
    file.item ? h('div.classified-item', mediaBox(file.item)) : null,
    (file.sources || []).length ? h('div', file.sources.map(citation)) : null,
    file.noCodeWord ? h('div.no-codeword',
      h('div.stamp', 'EYES ONLY'),
      h('h3', file.noCodeWord.title),
      h('p.typewriter', file.noCodeWord.text),
      file.noCodeWord.item ? mediaBox(file.noCodeWord.item) : null) : null);
}

export function whatHappenedBlock(wh, { small = true } = {}) {
  if (!wh) return null;
  return h('div.what-happened',
    h('h3', 'What really happened', wh.verify ? h('span.verify', ' [VERIFY]') : null),
    h('p', wh.text),
    wh.item ? mediaBox(wh.item, { small }) : null,
    (wh.citations || []).length ? h('div.wh-cite', wh.citations.map(citation)) : null,
    wh.verifyNote ? h('p.media-note.verify-note', '[VERIFY] ', wh.verifyNote) : null);
}

export function briefingBlock(b) {
  if (!b) return h('p', 'Briefing not loaded.');
  return h('div.briefing',
    h('p.summary', b.summary),
    h('div.briefing-grid', b.items.map((it) => mediaBox(it))));
}

export function aidOfferCitation(offer) {
  if (!offer) return null;
  return h('div',
    offer.citation ? citation(offer.citation) : h('p.media-note.warn', 'No source opened yet.'),
    offer.verify ? h('p.media-note.verify-note', '[VERIFY] ', offer.verifyNote || 'Not fully checked.') : null);
}
