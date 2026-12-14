// Vite config. The site is fully static (GitHub Pages).
// content/ and media/ stay at the repo root so students can find and edit them.
// In dev, Vite serves them directly; on build, the plugin below copies them into dist/.
import { defineConfig } from 'vite';
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

function copyContentAndMedia() {
  return {
    name: 'copy-content-and-media',
    apply: 'build',
    closeBundle() {
      for (const dir of ['content', 'media']) {
        const from = resolve(import.meta.dirname, dir);
        if (existsSync(from)) cpSync(from, resolve(import.meta.dirname, 'dist', dir), { recursive: true });
      }
    },
  };
}

export default defineConfig({
  base: './', // works under https://<user>.github.io/<repo>/
  plugins: [copyContentAndMedia()],
  server: { port: 5173, host: true },
});
