import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adoptPeer, changeEnemy, changeMystling, corruptedEnemy, endScenario, enemyTotals,
  newOwn, parseCreature, parseOwn, remaining, startFight, toggleCorruption, zeroCounters,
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

const corruption = (id, over = {}) => ({
  id, name: id, element: '', subtype: '', willpower: 0, defense: 0, health: 0, strength: 0, swiftness: 0, ...over,
});
const rockheart = corruption('rockheart', { health: 15 });
const brilliant = corruption('brilliant', { defense: 1, health: 12, strength: 2 });

test('Verderbnis erhöht die Werte des Gegners, ohne das Wesen zu ändern', () => {
  let [a] = pair();
  a = toggleCorruption(toggleCorruption(a, rockheart), brilliant);
  const { health, defense, strength, swiftness } = corruptedEnemy(a.fight);
  assert.deepEqual([health, defense, strength, swiftness], [37, 2, 5, 2]);
  assert.equal(a.fight.enemy.health, 10);
  assert.equal(corruptedEnemy(toggleCorruption(a, rockheart).fight).health, 22);
});

test('Verderbnis kommt beim Mitspieler an, Schaden und Zähler bleiben', () => {
  let [a, b] = pair();
  b = changeMystling(changeEnemy(b, a, 'damage', 4), 'm-b', 'power', 3);
  a = toggleCorruption(a, rockheart);
  b = adoptPeer(b, a);
  assert.equal(corruptedEnemy(b.fight).health, 25);
  assert.equal(enemyTotals(b, a).damage, 4);
  assert.equal(b.mystlings[0].counters.power, 3);
  assert.equal(adoptPeer(a, toggleCorruption(b, rockheart)).fight.corruption.cards.length, 0);
});

test('veralteter Stand bringt entfernte Verderbnis nicht zurück', () => {
  const [a] = pair();
  const added = toggleCorruption(a, rockheart);
  const removed = toggleCorruption(added, rockheart);
  assert.equal(adoptPeer(removed, added), removed);
});

test('gleichzeitige Verderbnis führt auf beiden Geräten zum selben Stand', () => {
  const [a, b] = pair();
  const x = toggleCorruption(a, rockheart);
  const y = toggleCorruption(b, brilliant);
  assert.deepEqual(adoptPeer(x, y).fight, adoptPeer(y, x).fight);
});

test('neuer Kampf startet ohne Verderbnis', () => {
  const [a] = pair();
  assert.deepEqual(startFight(toggleCorruption(a, rockheart), creature('e2'), 'f2').fight.corruption.cards, []);
});

test('Stand ohne Verderbnis aus der Vorversion bleibt gültig, kaputte wird verworfen', () => {
  const [a] = pair();
  const { corruption: ignored, ...oldFight } = a.fight;
  assert.deepEqual(parseOwn({ ...a, fight: oldFight }), a);
  const added = toggleCorruption(a, rockheart);
  assert.deepEqual(parseOwn(JSON.parse(JSON.stringify(added))), added);
  for (const bad of [null, { rev: 1 }, { rev: -1, cards: [] }, { rev: 1, cards: [{ id: 'x' }] }, { rev: 1, cards: Array(13).fill(rockheart) }]) {
    assert.equal(parseOwn({ ...a, fight: { ...a.fight, corruption: bad } }), null);
  }
});

test('Quest-Werte im Spiel überstehen JSON, ungültige werden verworfen', () => {
  const base = player('a');
  const exalted = { willpower: 0, defense: 1, health: 28, strength: 3, swiftness: 3 };
  const [m] = base.mystlings;
  const own = { ...base, mystlings: [{ ...m, ...exalted, exalted, isExalted: true }] };
  assert.deepEqual(parseOwn(JSON.parse(JSON.stringify(own))), own);
  for (const bad of ['x', {}, { ...exalted, health: 0 }]) assert.equal(parseCreature({ ...creature('x'), exalted: bad }), null);
});
