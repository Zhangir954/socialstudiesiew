// Tiny DOM helpers. No framework: h() builds elements, region() re-renders
// one part of the page only when its data changes (so text boxes elsewhere keep focus).

export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.classList.add(...classes);
  // The props object is optional: h('p', 'text') and h('div', childEl) work too.
  if (props !== null && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v; // only ever used with our own static strings
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// A region owns one container element. update(key, render) replaces the
// container's content only if `key` changed since last time.
export function region(className) {
  const el = h('div', { class: className });
  let lastKey;
  return {
    el,
    update(key, render) {
      const k = typeof key === 'string' ? key : JSON.stringify(key);
      if (k === lastKey) return false;
      lastKey = k;
      el.replaceChildren(...[render()].flat().filter(Boolean));
      return true;
    },
    reset() { lastKey = undefined; },
  };
}

export function clear(el) { el.replaceChildren(); return el; }

export function fmtClock(ms) {
  if (ms == null || !isFinite(ms)) return '--:--';
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
