// Shared retro UI pieces: window frames, media cards, meters, countdowns, icons.
import { h, fmtClock } from './dom.js';
import { timeLeft, store } from '../store.js';

export const TEAM_NAMES = { usa: 'USA', ussr: 'USSR', india: 'India' };

export function win(title, body, { cls = '', controls = [], id } = {}) {
  return h('div.window', { id, class: cls || undefined },
    h('div.title-bar',
      h('div.title-bar-text', title),
      controls.length ? h('div.title-bar-controls', controls) : null),
    h('div.window-body', body));
}

export function teamBadge(team, text) {
  return h(`span.badge.badge-${team}`, text ?? TEAM_NAMES[team]);
}

// A media card. If the file is missing or fails to load, show the plain
// "MEDIA MISSING" box: never a substitute picture.
export function mediaBox(item, { small = false } = {}) {
  if (!item) return null;
  const missing = () => h('div.media-missing', `MEDIA MISSING: ${item.file || item.title}`);
  const note = (text, cls = '') => (text ? h(`p.media-note${cls}`, text) : null);
  let media = null;
  const transcript = () => (item.transcript
    ? h('details.transcript', h('summary', 'Transcript'), ...item.transcript.split(/\n\n+/).map((p) => h('p', p)))
    : h('p.warn', item.transcriptNote || 'Transcript missing.'));
  if (item.external) {
    // Rights not cleared for a public website: show a still (if allowed) and send the
    // reader to the archive's own copy. See MEDIA_TODO.md, "Rights decisions".
    const x = item.external;
    let still = null;
    if (x.still) {
      still = h(`img.media-img${item.small ? '.img-small' : ''}`, { src: x.still, alt: x.stillAlt || item.alt || item.title, loading: 'lazy' });
      still.addEventListener('error', () => still.replaceWith(missing()), { once: true });
    }
    media = h('div.external-media',
      still,
      h('a.archive-link', { href: x.url, target: '_blank', rel: 'noopener' }, `${x.label} ↗`),
      x.note ? h('p.media-note', x.note) : null,
      item.type === 'video' || item.type === 'audio' ? transcript() : null);
  } else if (item.pending && (item.file || item.type !== 'text')) {
    media = missing();
  } else if (item.type === 'image' || (item.type === 'text' && item.file)) {
    if (item.file) {
      const img = h(`img.media-img${item.small ? '.img-small' : ''}`, { src: item.file, alt: item.alt || item.title, loading: 'lazy' });
      img.addEventListener('error', () => img.replaceWith(missing()), { once: true });
      media = img;
    } else media = missing();
  } else if ((item.type === 'video' || item.type === 'audio') && item.file) {
    // Never autoplay. Transcript is always offered below.
    const el = h(item.type === 'video' ? 'video.media-av' : 'audio.media-av',
      { src: item.file, controls: true, preload: 'none', poster: item.poster || undefined });
    el.addEventListener('error', () => el.replaceWith(missing()), { once: true });
    media = h('div', el, transcript());
  } else if (item.type !== 'text') {
    media = missing();
  }
  const pendingText = item.pending && item.type === 'text' && !item.excerpt
    ? h('div.media-missing', `MEDIA MISSING: excerpt from "${item.title}"`) : null;
  return h(`article.media-card${small ? '.small' : ''}`,
    item.label ? h('p.media-label', item.label) : null,
    h('h3.media-title', item.title, item.verify ? h('span.verify', ' [VERIFY]') : null),
    media, pendingText,
    item.excerpt ? h('blockquote.excerpt', item.excerpt) : null,
    item.translation ? h('p.translation', item.translation) : null,
    item.omission ? h('div.omission', h('b', 'What was left out: '), h('blockquote.excerpt', item.omission)) : null,
    item.summary ? h('p.summary', h('b', 'Summary: '), item.summary) : null,
    citation(item.citation),
    note(item.excerptNote), note(item.clipNote), note(item.transcript ? item.transcriptNote : null, item.transcriptNote?.startsWith('DRAFT') ? '.warn' : ''),
    note(item.pendingNote, '.warn'), note(item.rights), item.verifyNote ? h('p.media-note.verify-note', '[VERIFY] ', item.verifyNote) : null);
}

export function citation(c) {
  if (!c) return h('p.cite.warn', 'Citation missing.');
  if (Array.isArray(c)) return h('div', c.map(citation));
  return h('p.cite', 'Source: ', [c.archive, c.item, c.date].filter(Boolean).join(', '), '. ',
    c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.url) : null);
}

// Influence meter 0..10. 0 = fully pro-USSR (left), 10 = fully pro-USA (right).
export function meter(value, rules, { big = false } = {}) {
  const max = rules?.start?.meterMax ?? 10;
  const lo = rules?.win?.indiaMeterMin ?? 4;
  const hi = rules?.win?.indiaMeterMax ?? 6;
  const ticks = [];
  for (let i = 0; i <= max; i++) ticks.push(h('span.tick', { style: { left: `${(i / max) * 100}%` } }, String(i)));
  return h(`div.meter${big ? '.big' : ''}`, { role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': max, 'aria-valuenow': value, 'aria-label': 'Influence meter' },
    h('div.meter-labels', h('span.ussr', '◀ Pro-USSR'), h('span.india', 'Non-aligned zone'), h('span.usa', 'Pro-USA ▶')),
    h('div.meter-track',
      h('div.meter-zone', { style: { left: `${(lo / max) * 100}%`, width: `${((hi - lo) / max) * 100}%` } }),
      h('div.meter-needle', { style: { left: `${(value / max) * 100}%` } }, h('span', String(value))),
      ...ticks));
}

export function bar(label, value, max, team) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return h('div.stat',
    h('div.stat-label', h('span', label), h('b', `${value}/${max}`)),
    h(`div.stat-track.track-${team || 'plain'}`, h('div.stat-fill', { style: { width: `${pct}%` } })));
}

export function countdown(cls = '') {
  return h(`span.countdown${cls ? '.' + cls : ''}`, { 'data-countdown': '' }, '--:--');
}

let ticker;
export function startTicker() {
  if (ticker) return;
  const tick = () => {
    const left = timeLeft();
    const txt = fmtClock(left);
    for (const el of document.querySelectorAll('[data-countdown]')) {
      if (el.textContent !== txt) el.textContent = txt;
      el.classList.toggle('low', left != null && left < 30000);
      el.classList.toggle('paused', !!store.game?.paused);
    }
    for (const el of document.querySelectorAll('[data-clock]')) {
      el.textContent = new Date(Date.now() + (store.serverOffset || 0)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  };
  tick();
  ticker = setInterval(tick, 250);
}

// Original simple pixel-style icons (drawn for this project).
const ICONS = {
  telegrams: '<rect x="3" y="8" width="26" height="17" fill="#f4ecd0" stroke="#000"/><path d="M3 8l13 10 13-10" fill="none" stroke="#000"/><rect x="6" y="20" width="6" height="2" fill="#a00"/>',
  archive: '<path d="M2 9h11l2 3h15v15H2z" fill="#d9b44a" stroke="#000"/><rect x="2" y="13" width="28" height="14" fill="#e8c860" stroke="#000"/>',
  classified: '<path d="M2 9h11l2 3h15v15H2z" fill="#9a8a5a" stroke="#000"/><rect x="2" y="13" width="28" height="14" fill="#b8a870" stroke="#000"/><rect x="7" y="17" width="18" height="6" fill="none" stroke="#b00" stroke-width="2"/><path d="M9 20h14" stroke="#b00" stroke-width="2"/>',
  decision: '<rect x="6" y="3" width="20" height="26" fill="#fff" stroke="#000"/><path d="M9 9h14M9 13h14M9 17h10" stroke="#000"/><path d="M18 26l8-10 3 2-8 10-4 1z" fill="#335" stroke="#000"/>',
  indiaDesk: '<rect x="4" y="12" width="24" height="14" fill="#7a5230" stroke="#000"/><rect x="8" y="5" width="16" height="9" fill="#ddd" stroke="#000"/><circle cx="12" cy="9" r="2" fill="#000"/><path d="M16 8h6M16 10h6" stroke="#000"/>',
  expose: '<circle cx="13" cy="13" r="8" fill="#cde" stroke="#000" stroke-width="2"/><path d="M19 19l9 9" stroke="#000" stroke-width="4"/>',
  cables: '<rect x="3" y="6" width="26" height="20" fill="#e9e3c9" stroke="#000"/><path d="M6 12h4l2-3 3 7 3-6 2 2h6" fill="none" stroke="#060" stroke-width="2"/><path d="M6 20h20M6 23h14" stroke="#000"/>',
  results: '<rect x="3" y="3" width="26" height="26" fill="#fff" stroke="#000"/><rect x="7" y="16" width="4" height="10" fill="#335"/><rect x="14" y="10" width="4" height="16" fill="#a22"/><rect x="21" y="13" width="4" height="13" fill="#d80"/>',
  lock: '<rect x="9" y="14" width="14" height="12" fill="#888" stroke="#000"/><path d="M12 14v-4a4 4 0 0 1 8 0v4" fill="none" stroke="#000" stroke-width="2"/>',
};

export function icon(name, size = 32) {
  const span = h('span.icon', { 'aria-hidden': 'true' });
  span.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 32 32" shape-rendering="crispEdges">${ICONS[name] || ''}</svg>`;
  return span;
}
