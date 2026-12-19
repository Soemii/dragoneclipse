import test from 'node:test';
import assert from 'node:assert/strict';
import { ELEMENTS, NAMES, PRESETS, findPreset } from '../js/catalog.js';
import { parseCreature } from '../js/state.js';

test('alle Vorlagen sind gültige Wesen mit bekanntem Element', () => {
  for (const { kinds, ...preset } of PRESETS) {
    assert.deepEqual(parseCreature({ ...preset, id: 'x' }), { ...preset, id: 'x' });
    assert.ok(ELEMENTS.includes(preset.element));
    assert.ok(kinds.length > 0);
  }
});

test('Namen sind eindeutig und überschneiden sich nicht mit Vorlagen', () => {
  const all = [...PRESETS, ...NAMES].map(({ name }) => name);
  assert.equal(new Set(all).size, all.length);
});

test('Golomo trägt die Werte der Karte 107A', () => {
  const { willpower, defense, health, strength, swiftness } = findPreset('enemies', ' golomo ');
  assert.deepEqual([willpower, defense, health, strength, swiftness], [0, 0, 24, 2, 1]);
});

test('Frightened Windraiser ist nur Gegner', () => {
  assert.ok(findPreset('enemies', 'Frightened Windraiser'));
  assert.equal(findPreset('mystlings', 'Frightened Windraiser'), undefined);
});
