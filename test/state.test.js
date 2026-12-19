import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adoptPeer, changeEnemy, changeMystling, corruptedEnemy, endScenario, enemyTotals,
  newOwn, parseCreature, parseOwn, remaining, replacePartner, resolveHit, startFight, toggleCorruption, zeroCounters,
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

const duel = (mystling = {}, enemy = {}) => {
  const base = player('a');
  return startFight({ ...base, mystlings: [{ ...base.mystlings[0], ...mystling }] }, creature('enemy', enemy), 'f1');
};
const hit = (own, options = {}, peer = null) => resolveHit(own, peer, 'm-a', {
  isDefending: false, isDeal: false, amount: 0, pierce: 0, extra: 0, isDrain: false, ...options,
});

test('Angriff: Strength minus Defense, Beispiele aus dem Regelheft', () => {
  const result = hit(duel({ strength: 4 }, { defense: 0 }));
  assert.equal(result.damage, 4);
  assert.equal(enemyTotals(result.own, null).damage, 4);
  const defended = hit(duel({ defense: 0 }, { strength: 3 }), { isDefending: true, extra: 2 });
  assert.equal(defended.damage, 1);
  assert.equal(defended.own.mystlings[0].counters.damage, 1);
  assert.equal(enemyTotals(defended.own, null).damage, 0);
});

test('Deal X: X minus Willpower, Strength und Weak zählen nicht', () => {
  const own = changeMystling(duel({ strength: 9 }, { willpower: 1, defense: 5 }), 'm-a', 'weak', 1);
  assert.equal(hit(own, { isDeal: true, amount: 2 }).damage, 1);
});

test('Pierce senkt Defense und Willpower, aber nie unter 0', () => {
  const own = duel({ strength: 3 }, { defense: 2, willpower: 2 });
  assert.equal(hit(own, { pierce: 1 }).damage, 2);
  assert.equal(hit(own, { pierce: 9 }).damage, 3);
  assert.equal(hit(own, { isDeal: true, amount: 3, pierce: 1 }).damage, 2);
});

test('Weak begrenzt den Angriff auf 1, ein Bonus hilft nicht', () => {
  const own = changeMystling(duel({ strength: 3 }, { defense: 0 }), 'm-a', 'weak', 1);
  assert.equal(hit(own, { amount: 5 }).damage, 1);
});

test('Weak vom Mitspieler am Gegner zählt beim Verteidigen', () => {
  const own = duel({ defense: 0 }, { strength: 5 });
  const peer = changeEnemy(adoptPeer(player('b'), own), own, 'weak', 1);
  assert.equal(hit(own, { isDefending: true }, peer).damage, 1);
});

test('Schaden wird nie negativ', () => {
  const own = duel({ strength: 1 }, { defense: 4 });
  const result = hit(own);
  assert.equal(result.damage, 0);
  assert.deepEqual(result.own, own);
});

test('Drain heilt höchstens das Restleben des Ziels', () => {
  let own = changeMystling(duel({}, { health: 10, willpower: 0 }), 'm-a', 'damage', 5);
  own = changeEnemy(own, null, 'damage', 9);
  const result = hit(own, { isDeal: true, amount: 3, isDrain: true });
  assert.equal(enemyTotals(result.own, null).damage, 12);
  assert.equal(result.own.mystlings[0].counters.damage, 4);
});

test('Drain des Gegners heilt den Gegner', () => {
  const own = changeEnemy(duel({ defense: 0 }, { strength: 2 }), null, 'damage', 5);
  const result = hit(own, { isDefending: true, isDrain: true });
  assert.equal(enemyTotals(result.own, null).damage, 3);
});

test('Verderbnis erhöht Angriff und Verteidigung des Gegners', () => {
  const card = { ...creature('wild'), willpower: 0, defense: 1, health: 0, strength: 2, swiftness: 0 };
  const own = toggleCorruption(duel({ strength: 3, defense: 0 }, { defense: 1, strength: 3 }), card);
  assert.equal(hit(own).damage, 1);
  assert.equal(hit(own, { isDefending: true }).damage, 5);
});

test('Partnerwechsel: Gegnerschaden bleibt und zählt auch bei Rückkehr des alten nur einmal', () => {
  let [a, b] = pair();
  a = changeEnemy(a, b, 'damage', 2);
  b = changeEnemy(b, a, 'damage', 5);
  const newcomer = player('c');
  const next = replacePartner(a, b, newcomer, 'f2');
  assert.equal(enemyTotals(next, adoptPeer(newcomer, next)).damage, 7);
  assert.equal(enemyTotals(next, adoptPeer(b, next)).damage, 7);
  assert.deepEqual(next.fight.enemy, a.fight.enemy);
});

test('Partnerwechsel: laufender Kampf gewinnt gegen alte Kämpfe des Neuen', () => {
  const [a, b] = pair();
  let newcomer = player('c');
  for (const id of ['x1', 'x2', 'x3']) newcomer = startFight(newcomer, creature('alt'), id);
  const next = replacePartner(a, b, newcomer, 'f2');
  assert.equal(adoptPeer(next, newcomer), next);
  assert.equal(adoptPeer(newcomer, next).fight.id, 'f2');
});

test('Partnerwechsel ohne laufenden Kampf ändert nichts', () => {
  const own = player('a');
  assert.equal(replacePartner(own, player('b'), player('c'), 'f2'), own);
});
