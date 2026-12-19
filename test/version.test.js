import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FILES, stamp } from '../tools/version.mjs';

// GitHub Pages lässt Browser jede Datei 10 Minuten lang zwischenspeichern. Ohne Version
// in der URL mischen sich nach einem Update alte und neue Dateien.
test('alle Verweise tragen die Version des aktuellen Inhalts (sonst: npm run stamp)', () => {
  const contents = Object.fromEntries(FILES.map((file) => [file, readFileSync(file, 'utf8')]));
  assert.deepEqual(contents, stamp(contents));
  const local = /(?:href|src)="(?:style|js\/)[^"]*"|from '\.\/[^']*'/g;
  const references = [contents['index.html'], contents['js/app.js']].flatMap((text) => text.match(local));
  assert.equal(references.length, 6);
  for (const reference of references) assert.match(reference, /\?v=[0-9a-f]{10}["']$/);
});
