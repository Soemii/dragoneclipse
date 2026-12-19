import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ELEMENTS, NAMES } from '../js/catalog.js';
import { parseCatalog } from '../js/library.js';

const { lists, problems } = parseCatalog(JSON.parse(readFileSync('data/wesen.json', 'utf8')));

test('data/wesen.json enthält nur gültige, eindeutige Wesen mit bekannten Elementen', () => {
  assert.deepEqual(problems, []);
  for (const { name, element, subtype } of [...lists.mystlings, ...lists.enemies]) {
    for (const value of [element, subtype]) assert.ok(['', ...ELEMENTS].includes(value), `${name}: ${value}`);
  }
});

test('Namensvorschläge sind eindeutig', () => {
  assert.equal(new Set(NAMES.map(({ name }) => name)).size, NAMES.length);
});
