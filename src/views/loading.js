// "Connecting to Washington / Moscow / New Delhi..." screen. Short on purpose.
import { h } from '../ui/dom.js';

const CAPITAL = { usa: 'WASHINGTON', ussr: 'MOSCOW', india: 'NEW DELHI' };

export function showLoading(app, me, ms = 1600) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dest = me.role === 'host' ? 'ALL CAPITALS' : CAPITAL[me.team] || 'HEADQUARTERS';
  const lines = [
    'SECURE LINE 7 .......... OPEN',
    `ROOM ${me.room} .......... FOUND`,
    `CONNECTING TO ${dest} ...`,
  ];
  const pre = h('pre.crt-text');
  const screen = h('div.crt', { role: 'status', 'aria-live': 'polite' }, pre, h('span.crt-cursor', '█'));
  app.replaceChildren(screen);
  return new Promise((resolve) => {
    if (reduce) { pre.textContent = lines.join('\n'); return setTimeout(resolve, 400); }
    let i = 0;
    const step = ms / lines.length;
    const t = setInterval(() => {
      pre.textContent = lines.slice(0, ++i).join('\n');
      if (i >= lines.length) { clearInterval(t); setTimeout(resolve, step); }
    }, step);
  });
}
