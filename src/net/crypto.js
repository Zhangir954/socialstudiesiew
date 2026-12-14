// Code words are compared in upper case with single spaces, then hashed with SHA-256.
// Must match scripts/hash-codeword.mjs.
export function normWord(s) {
  return String(s || '').trim().toUpperCase().split(/\s+/).filter(Boolean).join(' ');
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hashWord = (s) => sha256Hex(normWord(s));

// Does `text` contain the code word whose hash is `targetHash`? Checks every run of 1 to 6
// words, so the mole can type the word alone or inside a sentence. Only hashes are compared:
// the phone never needs the plain code word to check. Punctuation next to a word is ignored.
export async function containsHashedWord(text, targetHash, maxWords = 6) {
  if (!targetHash) return false;
  const words = normWord(String(text || '').replace(/[^\p{L}\p{N}\s'-]/gu, ' ')).split(' ').filter(Boolean);
  for (let n = 1; n <= Math.min(maxWords, words.length); n++) {
    for (let i = 0; i + n <= words.length; i++) {
      if ((await sha256Hex(words.slice(i, i + n).join(' '))) === targetHash) return true;
    }
  }
  return false;
}

// Random strings for room codes, personal-code keys, PINs and host keys.
// Letters that are easy to confuse (I, O, L, 0, 1) are left out.
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const KEYCHARS = 'ACDEFHJKMNPRTUVWXY3479';
const pick = (alphabet, n) => {
  const r = crypto.getRandomValues(new Uint32Array(n));
  return [...r].map((x) => alphabet[x % alphabet.length]).join('');
};
export const randomRoom = () => pick(LETTERS, 4);
export const randomKey = () => pick(KEYCHARS, 3);
export const randomHostKey = () => pick(KEYCHARS, 6);
export const randomPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, '0');
