// Draft answers are saved on the device as the student types, so a refresh,
// a locked phone or a closed tab never loses work. Keyed by room, code and round.

const PREFIX = 'cw-draft';

function key(room, who, round, field) {
  return [PREFIX, room, who, round, field].join(':');
}

export function loadDraft(room, who, round, field, fallback = '') {
  try {
    const v = localStorage.getItem(key(room, who, round, field));
    return v === null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

export function saveDraft(room, who, round, field, value) {
  try {
    localStorage.setItem(key(room, who, round, field), JSON.stringify(value));
  } catch {
    /* storage full or blocked: the database copy is still the source of truth */
  }
}

// Wire a textarea/input so it saves on every keystroke.
export function bindDraft(el, room, who, round, field, onChange) {
  el.value = loadDraft(room, who, round, field, el.value || '');
  el.addEventListener('input', () => {
    saveDraft(room, who, round, field, el.value);
    onChange?.(el.value);
  });
  return el;
}

// The session (room + code) so a refresh rejoins automatically.
const SESSION = 'cw-session';
export function saveSession(s) { localStorage.setItem(SESSION, JSON.stringify(s)); }
export function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION)); } catch { return null; }
}
export function clearSession() { localStorage.removeItem(SESSION); }
