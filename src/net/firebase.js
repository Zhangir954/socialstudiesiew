// Firebase connection: one app, anonymous sign-in, Realtime Database, server clock.
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'firebase/auth';
import { getDatabase, connectDatabaseEmulator, ref, onValue, get, set, update } from 'firebase/database';
import { firebaseConfig, emulatorConfig } from './firebase-config.js';
import { setState } from '../store.js';

// Emulator when built with VITE_USE_EMULATOR=1, or when the URL has ?emu (handy for tests).
export const useEmulator = import.meta.env.VITE_USE_EMULATOR === '1' || new URLSearchParams(location.search).has('emu');

let app;
let auth;
let db;

export function firebase() {
  if (db) return { app, auth, db };
  app = initializeApp(useEmulator ? emulatorConfig : firebaseConfig);
  auth = getAuth(app);
  db = getDatabase(app);
  if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    // ?emudb=9001 points at another port: the Phase E tests put a delay proxy there.
    const port = Number(new URLSearchParams(location.search).get('emudb')) || 9000;
    connectDatabaseEmulator(db, '127.0.0.1', port);
    // Emulator only: lets the security tests try forbidden reads and writes from a real
    // student page. Never present in a normal build (useEmulator is false there).
    window.__cwTest = { db, ref, get, set, update, uid: () => auth.currentUser?.uid };
  }
  // Every device shows the same countdown: server time = Date.now() + offset.
  onValue(ref(db, '.info/serverTimeOffset'), (s) => setState({ serverOffset: s.val() || 0 }));
  onValue(ref(db, '.info/connected'), (s) => setState({ online: !!s.val() }));
  return { app, auth, db };
}

// Signs in anonymously once per browser. The uid survives refreshes (IndexedDB),
// so a player who reloads is still the same person to the security rules.
export function ensureAuth() {
  const { auth: a } = firebase();
  return new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(a, (user) => {
      if (user) { stop(); resolve(user); }
    }, reject);
    if (!a.currentUser) signInAnonymously(a).catch(reject);
  });
}

export function uid() {
  return auth?.currentUser?.uid || null;
}
