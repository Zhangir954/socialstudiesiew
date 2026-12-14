// Hash routing (#/host, #/terminal, #/play, #/debrief). Hash routes work on
// GitHub Pages without any server config.
export function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = raw.split('?');
  return { view: path || 'join', query };
}

export function go(view, query = '') {
  const target = `#/${view}${query ? '?' + query : ''}`;
  if (location.hash === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = target;
}

export function joinUrl(room) {
  const base = location.href.split('#')[0];
  return `${base}#/join?room=${encodeURIComponent(room)}`;
}
