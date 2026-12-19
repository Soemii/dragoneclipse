import test from 'node:test';
import assert from 'node:assert/strict';
import {
  available, emptyLibrary, formatCatalog, merge, migrate, parseCatalog, parseEntry, parseLibrary,
  put, remove, settle, slug, uniqueId,
} from '../js/library.js';

const creature = (name, over = {}) => ({
  id: slug(name), name, element: 'Earth', subtype: '',
  willpower: 0, defense: 0, health: 10, strength: 2, swiftness: 1, ...over,
});
const catalog = (...enemies) => ({ mystlings: [], enemies, corruptions: [] });
const health = (library, list = catalog()) => Object.fromEntries(
  available(library, list, 'enemies').map((entry) => [entry.name, entry.health]),
);

test('beide Geräte kommen unabhängig von der Reihenfolge zum selben Stand', () => {
  const start = put(emptyLibrary(), 'enemies', creature('Umbra'));
  const a = put(start, 'enemies', creature('Umbra', { health: 20 }));
  const b = put(put(start, 'enemies', creature('Umbra', { health: 30 })), 'enemies', creature('Siren'));
  assert.deepEqual(health(merge(a, b)), health(merge(b, a)));
  assert.equal(Object.keys(health(merge(a, b))).length, 2);
});

test('neuere Änderung gewinnt gegen ältere', () => {
  const old = put(emptyLibrary(), 'enemies', creature('Umbra'));
  const fresh = put(old, 'enemies', creature('Umbra', { health: 20 }));
  assert.deepEqual(health(merge(old, fresh)), { Umbra: 20 });
  assert.equal(merge(fresh, old), fresh);
});

test('Gelöschtes kommt durch einen alten Stand nicht zurück', () => {
  const old = put(emptyLibrary(), 'enemies', creature('Umbra'));
  const deleted = remove(old, 'enemies', 'umbra');
  assert.deepEqual(health(merge(deleted, old)), {});
  assert.deepEqual(health(merge(old, deleted)), {});
  assert.deepEqual(health(put(deleted, 'enemies', creature('Umbra', { health: 5 }))), { Umbra: 5 });
});

test('eigener Eintrag überschreibt die Repo-Liste, Löschen stellt sie wieder her', () => {
  const list = catalog(creature('Golomo', { health: 24 }));
  const changed = put(emptyLibrary(), 'enemies', creature('Golomo', { health: 30 }));
  assert.deepEqual(health(changed, list), { Golomo: 30 });
  assert.deepEqual(health(remove(changed, 'enemies', 'golomo'), list), { Golomo: 24 });
});

test('ins Repo übernommene Einträge folgen danach der Repo-Liste, auch beim Mitspieler', () => {
  const typed = put(emptyLibrary(), 'enemies', creature('Umbra', { health: 20 }));
  const settled = settle(typed, catalog(creature('Umbra', { health: 20 })));
  const corrected = catalog(creature('Umbra', { health: 22 }));
  assert.deepEqual(health(settled, corrected), { Umbra: 22 });
  assert.deepEqual(health(merge(typed, settled), corrected), { Umbra: 22 });
  assert.equal(settle(settled, corrected), settled);
});

test('auch umbenannte Einträge werden nach dem Export wiedererkannt', () => {
  const renamed = put(emptyLibrary(), 'enemies', creature('Golomo alt', { id: 'golomo' }));
  const list = parseCatalog(JSON.parse(formatCatalog(renamed, catalog()))).lists;
  assert.deepEqual(available(settle(renamed, list), list, 'enemies').map(({ id }) => id), ['golomo-alt']);
});

test('abweichende eigene Werte bleiben beim Abgleich mit der Repo-Liste erhalten', () => {
  const typed = put(emptyLibrary(), 'enemies', creature('Umbra', { health: 20 }));
  assert.equal(settle(typed, catalog(creature('Umbra', { health: 22 }))), typed);
});

test('Export lässt sich unverändert als Repo-Liste laden', () => {
  const list = catalog(creature('Golomo'));
  const library = put(put(emptyLibrary(), 'enemies', creature('Umbra')), 'mystlings', creature('Bolb'));
  const text = formatCatalog(library, list);
  const { lists, problems } = parseCatalog(JSON.parse(text));
  assert.deepEqual(problems, []);
  assert.deepEqual(lists.enemies, available(library, list, 'enemies'));
  assert.deepEqual(lists.mystlings, available(library, list, 'mystlings'));
  assert.ok(!text.includes('"rev"') && !text.includes('"id"'));
});

test('Repo-Liste: Fehler werden benannt, gültige Einträge bleiben', () => {
  const { id, element, subtype, ...minimal } = creature('Umbra');
  const { lists, problems } = parseCatalog({ enemies: [minimal, { name: 'Siren' }, minimal] });
  assert.deepEqual(lists.enemies.map(({ name }) => name), ['Umbra']);
  assert.deepEqual(problems, ['Siren', 'Umbra']);
  assert.deepEqual(parseCatalog(null).lists, emptyLibrary());
});

test('Daten der Vorversion werden übernommen, gleiche Namen gehen nicht verloren', () => {
  const old = { mystlings: [creature('Bolb', { id: 'u1' }), creature('bolb', { id: 'u2', health: 12 })], enemies: [] };
  const { library, ids } = migrate(old);
  assert.equal(available(library, catalog(), 'mystlings').length, 2);
  assert.deepEqual([ids.get('u1'), ids.get('u2')], ['bolb', 'bolb-2']);
});

test('fremde Einträge werden geprüft', () => {
  const [entry] = put(emptyLibrary(), 'enemies', creature('Umbra')).enemies;
  assert.deepEqual(parseEntry(JSON.parse(JSON.stringify(entry))), entry);
  for (const bad of [null, {}, { ...entry, rev: 0 }, { ...entry, rev: 1.5 }, { ...entry, deleted: 'ja' }, { ...entry, health: -1 }]) {
    assert.equal(parseEntry(bad), null);
  }
  assert.deepEqual(parseLibrary({ enemies: [entry, null] }), { mystlings: [], enemies: [entry], corruptions: [] });
});

test('lange Namen ergeben gültige, eindeutige IDs', () => {
  const name = 'x'.repeat(60);
  const id = uniqueId([{ id: slug(name) }], name);
  assert.ok(id.length <= 60 && id !== slug(name));
});

test('Verderbnis darf Health 0 haben und wird ohne Element exportiert', () => {
  const card = creature('Wild', { element: '', health: 0 });
  const library = put(emptyLibrary(), 'corruptions', card);
  assert.deepEqual(parseLibrary(library), library);
  assert.equal(parseLibrary({ enemies: library.corruptions }).enemies.length, 0);
  const text = formatCatalog(library, catalog());
  assert.ok(!text.includes('element'));
  assert.deepEqual(parseCatalog(JSON.parse(text)).lists.corruptions, [card]);
});
