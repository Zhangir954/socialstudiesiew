// Prints the SHA-256 hash of a code word, in the form the content JSON stores it.
// Usage: node scripts/hash-codeword.mjs "PURPLE TEAPOT"
// Code words are compared in upper case with single spaces, so "purple  teapot" matches too.
import { createHash } from 'node:crypto';

const word = process.argv.slice(2).join(' ');
if (!word) {
  console.error('Usage: node scripts/hash-codeword.mjs "CODE WORD"');
  process.exit(1);
}
const norm = word.trim().toUpperCase().split(/\s+/).join(' ');
console.log(norm, createHash('sha256').update(norm).digest('hex'));
