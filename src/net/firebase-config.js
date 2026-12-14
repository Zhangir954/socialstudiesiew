// Firebase web config for the real project. These values are not secret: every
// visitor's browser receives them. What protects the game is database.rules.json.
// The apiKey comes from .env.local (VITE_FIREBASE_API_KEY) so it is not typed into the repo by hand;
// in GitHub Actions it comes from a repository secret of the same name (Phase F).
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'MISSING-API-KEY',
  authDomain: 'cold-war-media-game.firebaseapp.com',
  databaseURL: 'https://cold-war-media-game-default-rtdb.europe-west1.firebasedatabase.app',
  projectId: 'cold-war-media-game',
  storageBucket: 'cold-war-media-game.firebasestorage.app',
  messagingSenderId: '801096756189',
  appId: '1:801096756189:web:f09758324ecc8b59c9e434',
};

// Local Firebase Emulator Suite (npm run dev:emu). The "demo-" project id means the
// emulator never touches the real project.
export const emulatorConfig = {
  apiKey: 'demo-key',
  authDomain: 'demo-cold-war.firebaseapp.com',
  databaseURL: 'http://127.0.0.1:9000/?ns=demo-cold-war-default-rtdb',
  projectId: 'demo-cold-war',
  appId: 'demo-app',
};
