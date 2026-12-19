import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adoptPeer, changeEnemy, changeMystling, endScenario, enemyTotals,
  newOwn, parseCreature, parseOwn, remaining, startFight, zeroCounters,
} from '../js/state.js';

const creature = (id, over = {}) => ({
  id, name: 'Testling', element: 'Earth', subtype: '',
  willpower: 2, defense: 1, health: 10, strength: 3, swiftness: 2, ...over,
});
const player = (id) => ({
  ...newOwn(id),
  mystlings: [{ ...creature(`m-${id}`), counters: zeroCounters() }],
});
const pair = () => {
  const a = startFight(player('a'), creature('enemy'), 'f1');
  return [a, adoptPeer(player('b'), a)];
};

test('Mystling-Zähler bleiben in ihren Grenzen', () => {
  for (const [key, max] of [['power', 10], ['burn', 5], ['slow', 1], ['weak', 1], ['silence', 1]]) {
    const high = changeMystling(player('a'), 'm-a', key, 99);
    assert.equal(high.mystlings[0].counters[key], max);
    assert.equal(changeMystling(high, 'm-a', key, -99).mystlings[0].counters[key], 0);
  }
  assert.equal(changeMystling(player('a'), 'm-a', 'damage', -1).mystlings[0].counters.damage, 0);
});

test('Gegnerschaden beider Geräte wird addiert', () => {
  let [a, b] = pair();
  a = changeEnemy(a, null, 'damage', 3);
  b = changeEnemy(b, null, 'damage', 4);
  assert.equal(enemyTotals(a, b).damage, 7);
  assert.equal(enemyTotals(b, a).damage, 7);
});

test('beidseitiges Senken offline wird nie negativ und der nächste Tipp wirkt', () => {
  let [a, b] = pair();
  a = changeEnemy(a, b, 'damage', 5);
  const oldA = a;
  a = changeEnemy(a, b, 'damage', -5);
  b = changeEnemy(b, oldA, 'damage', -5);
  assert.equal(enemyTotals(a, b).damage, 0);
  a = changeEnemy(a, b, 'damage', 1);
  assert.equal(enemyTotals(a, b).damage, 1);
});

test('beidseitiges Erhöhen offline überschreitet das Maximum nicht', () => {
  let [a, b] = pair();
  a = changeEnemy(a, null, 'slow', 1);
  b = changeEnemy(b, null, 'slow', 1);
  assert.equal(enemyTotals(a, b).slow, 1);
  a = changeEnemy(a, b, 'slow', -1);
  assert.equal(enemyTotals(a, b).slow, 0);
});

test('neuer Kampf setzt Power und Conditions auf beiden Geräten zurück, Schaden bleibt', () => {
  let [a, b] = pair();
  for (const key of ['damage', 'power', 'burn']) b = changeMystling(b, 'm-b', key, 2);
  b = changeEnemy(b, a, 'damage', 4);
  a = startFight(a, creature('enemy2'), 'f2');
  b = adoptPeer(b, a);
  assert.deepEqual(b.mystlings[0].counters, { ...zeroCounters(), damage: 2 });
  assert.equal(b.fight.id, 'f2');
  assert.equal(enemyTotals(a, b).damage, 0);
});

test('veralteter Stand überschreibt neuen Kampf nicht und alte Beiträge zählen nicht', () => {
  let [a, b] = pair();
  b = changeEnemy(b, a, 'damage', 4);
  a = startFight(a, creature('enemy2'), 'f2');
  assert.equal(adoptPeer(a, b), a);
  assert.equal(enemyTotals(a, b).damage, 0);
});

test('gleichzeitig gestartete Kämpfe führen auf beiden Geräten zum selben Kampf', () => {
  const a = startFight(player('a'), creature('x'), 'f-a');
  const b = startFight(player('b'), creature('y'), 'f-b');
  assert.equal(adoptPeer(a, b).fight.id, 'f-b');
  assert.equal(adoptPeer(b, a).fight.id, 'f-b');
});

test('Szenario beenden setzt eigene Zähler zurück und entfernt den Gegner', () => {
  let [a, b] = pair();
  a = changeMystling(a, 'm-a', 'damage', 4);
  b = changeMystling(b, 'm-b', 'damage', 4);
  a = endScenario(a, 'f2');
  b = adoptPeer(b, a);
  assert.deepEqual(a.mystlings[0].counters, zeroCounters());
  assert.equal(b.fight.enemy, null);
  assert.equal(b.mystlings[0].counters.damage, 4);
});

test('Restleben ist nie negativ', () => {
  assert.equal(remaining({ health: 10 }, 3), 7);
  assert.equal(remaining({ health: 10 }, 12), 0);
});

test('ungültige Wesen werden verworfen', () => {
  assert.deepEqual(parseCreature({ ...creature('x'), name: ' Bolb ', extra: 1 }), creature('x', { name: 'Bolb' }));
  for (const bad of [null, 'x', {}, creature('x', { name: ' ' }), creature('x', { health: 0 }),
    creature('x', { defense: -1 }), creature('x', { strength: 1.5 }), creature('x', { swiftness: '2' }),
    creature('x', { name: 'x'.repeat(61) }), creature('')]) {
    assert.equal(parseCreature(bad), null);
  }
});

test('gültiger Stand übersteht JSON, kaputter wird verworfen', () => {
  const [a] = pair();
  assert.deepEqual(parseOwn(JSON.parse(JSON.stringify(a))), a);
  const m = a.mystlings[0];
  for (const bad of [null, [], 'x', {}, { ...a, v: 2 }, { ...a, playerId: '' }, { ...a, mystlings: [m, m, m] },
    { ...a, mystlings: [{ ...m, counters: { ...m.counters, power: 11 } }] },
    { ...a, fight: { nr: -1, id: 'x', enemy: null } },
    { ...a, fight: { ...a.fight, enemy: { id: 'x' } } },
    { ...a, contribution: { damage: 'x' } }]) {
    assert.equal(parseOwn(bad), null);
  }
});
