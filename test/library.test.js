import test from 'node:test';
import assert from 'node:assert/strict';
import {
  available, changePurse, emptyLibrary, formatCatalog, merge, migrate, parseCatalog, parseEntry, parseLibrary,
  purseTotals, put, remove, setQuest, settle, slug, uniqueId, withQuest,
} from '../js/library.js';

const creature = (name, over = {}) => ({
  id: slug(name), name, element: 'Earth', subtype: '',
  willpower: 0, defense: 0, health: 10, strength: 2, swiftness: 1, ...over,
});
const catalog = (...creatures) => ({ creatures, corruptions: [] });
const health = (library, list = catalog()) => Object.fromEntries(
  available(library, list, 'creatures').map((entry) => [entry.name, entry.health]),
);

test('beide Geräte kommen unabhängig von der Reihenfolge zum selben Stand', () => {
  const start = put(emptyLibrary(), 'creatures', creature('Umbra'));
  const a = put(start, 'creatures', creature('Umbra', { health: 20 }));
  const b = put(put(start, 'creatures', creature('Umbra', { health: 30 })), 'creatures', creature('Siren'));
  assert.deepEqual(health(merge(a, b)), health(merge(b, a)));
  assert.equal(Object.keys(health(merge(a, b))).length, 2);
});

test('neuere Änderung gewinnt gegen ältere', () => {
  const old = put(emptyLibrary(), 'creatures', creature('Umbra'));
  const fresh = put(old, 'creatures', creature('Umbra', { health: 20 }));
  assert.deepEqual(health(merge(old, fresh)), { Umbra: 20 });
  assert.equal(merge(fresh, old), fresh);
});

test('Gelöschtes kommt durch einen alten Stand nicht zurück', () => {
  const old = put(emptyLibrary(), 'creatures', creature('Umbra'));
  const deleted = remove(old, 'creatures', 'umbra');
  assert.deepEqual(health(merge(deleted, old)), {});
  assert.deepEqual(health(merge(old, deleted)), {});
  assert.deepEqual(health(put(deleted, 'creatures', creature('Umbra', { health: 5 }))), { Umbra: 5 });
});

test('eigener Eintrag überschreibt die Repo-Liste, Löschen stellt sie wieder her', () => {
  const list = catalog(creature('Golomo', { health: 24 }));
  const changed = put(emptyLibrary(), 'creatures', creature('Golomo', { health: 30 }));
  assert.deepEqual(health(changed, list), { Golomo: 30 });
  assert.deepEqual(health(remove(changed, 'creatures', 'golomo'), list), { Golomo: 24 });
});

test('ins Repo übernommene Einträge folgen danach der Repo-Liste, auch beim Mitspieler', () => {
  const typed = put(emptyLibrary(), 'creatures', creature('Umbra', { health: 20 }));
  const settled = settle(typed, catalog(creature('Umbra', { health: 20 })));
  const corrected = catalog(creature('Umbra', { health: 22 }));
  assert.deepEqual(health(settled, corrected), { Umbra: 22 });
  assert.deepEqual(health(merge(typed, settled), corrected), { Umbra: 22 });
  assert.equal(settle(settled, corrected), settled);
});

test('auch umbenannte Einträge werden nach dem Export wiedererkannt', () => {
  const renamed = put(emptyLibrary(), 'creatures', creature('Golomo alt', { id: 'golomo' }));
  const list = parseCatalog(JSON.parse(formatCatalog(renamed, catalog()))).lists;
  assert.deepEqual(available(settle(renamed, list), list, 'creatures').map(({ id }) => id), ['golomo-alt']);
});

test('abweichende eigene Werte bleiben beim Abgleich mit der Repo-Liste erhalten', () => {
  const typed = put(emptyLibrary(), 'creatures', creature('Umbra', { health: 20 }));
  assert.equal(settle(typed, catalog(creature('Umbra', { health: 22 }))), typed);
});

test('Export lässt sich unverändert als Repo-Liste laden', () => {
  const list = catalog(creature('Golomo'));
  const library = put(put(emptyLibrary(), 'creatures', creature('Umbra')), 'creatures', creature('Bolb'));
  const text = formatCatalog(library, list);
  const { lists, problems } = parseCatalog(JSON.parse(text));
  assert.deepEqual(problems, []);
  assert.deepEqual(lists.creatures, available(library, list, 'creatures'));
  assert.deepEqual(lists.creatures, available(library, list, 'creatures'));
  assert.ok(!text.includes('"rev"') && !text.includes('"id"'));
});

test('Repo-Liste: Fehler werden benannt, gültige Einträge bleiben', () => {
  const { id, element, subtype, ...minimal } = creature('Umbra');
  const { lists, problems } = parseCatalog({ creatures: [minimal, { name: 'Siren' }, minimal] });
  assert.deepEqual(lists.creatures.map(({ name }) => name), ['Umbra']);
  assert.deepEqual(problems, ['Siren', 'Umbra']);
  assert.deepEqual(parseCatalog(null).lists, emptyLibrary());
});

test('Daten der Vorversion werden übernommen, gleiche Namen gehen nicht verloren', () => {
  const old = { mystlings: [creature('Bolb', { id: 'u1' }), creature('bolb', { id: 'u2', health: 12 })], enemies: [] };
  const { library, ids } = migrate(old);
  assert.equal(available(library, catalog(), 'creatures').length, 2);
  assert.deepEqual([ids.get('u1'), ids.get('u2')], ['bolb', 'bolb-2']);
});

test('fremde Einträge werden geprüft', () => {
  const [entry] = put(emptyLibrary(), 'creatures', creature('Umbra')).creatures;
  assert.deepEqual(parseEntry(JSON.parse(JSON.stringify(entry))), entry);
  for (const bad of [null, {}, { ...entry, rev: 0 }, { ...entry, rev: 1.5 }, { ...entry, deleted: 'ja' }, { ...entry, health: -1 }]) {
    assert.equal(parseEntry(bad), null);
  }
  assert.deepEqual(parseLibrary({ creatures: [entry, null] }), { ...emptyLibrary(), creatures: [entry] });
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
  assert.equal(parseLibrary({ creatures: library.corruptions }).creatures.length, 0);
  const text = formatCatalog(library, catalog());
  assert.ok(!text.includes('element'));
  assert.deepEqual(parseCatalog(JSON.parse(text)).lists.corruptions, [card]);
});

const exalted = { willpower: 0, defense: 1, health: 28, strength: 3, swiftness: 3 };

test('erfüllte Quest ersetzt die Werte, zurückgenommen gelten wieder die alten', () => {
  const lumi = creature('Luminesca', { exalted });
  let library = put(emptyLibrary(), 'creatures', lumi);
  assert.equal(withQuest(library, lumi), lumi);
  library = setQuest(library, lumi.id, true);
  assert.deepEqual(withQuest(library, lumi), { ...lumi, ...exalted, isExalted: true });
  assert.equal(withQuest(setQuest(library, lumi.id, false), lumi), lumi);
});

test('erfüllte Quest ohne Quest-Werte ändert nichts', () => {
  const bolb = creature('Bolb');
  assert.equal(withQuest(setQuest(emptyLibrary(), bolb.id, true), bolb), bolb);
});

test('Quest-Fortschritt gleicht sich ab, ein alter Stand setzt ihn nicht zurück', () => {
  const done = setQuest(emptyLibrary(), 'bolb', true);
  const undone = setQuest(done, 'bolb', false);
  assert.deepEqual(merge(emptyLibrary(), parseLibrary(JSON.parse(JSON.stringify(done)))), done);
  assert.equal(merge(undone, done), undone);
  assert.deepEqual(merge(done, undone), undone);
});

test('Quest-Werte werden exportiert, der Fortschritt nicht', () => {
  const lumi = creature('Luminesca', { exalted });
  const library = setQuest(put(emptyLibrary(), 'creatures', lumi), lumi.id, true);
  const text = formatCatalog(library, catalog());
  const { lists, problems } = parseCatalog(JSON.parse(text));
  assert.deepEqual([lists.creatures, problems], [[lumi], []]);
  assert.ok(!text.includes('quests') && !text.includes('isExalted'));
  const settled = settle(library, lists);
  assert.equal(withQuest(settled, available(settled, lists, 'creatures')[0]).health, 28);
});

test('geänderte Quest-Werte gelten als Abweichung vom Repo', () => {
  const library = put(emptyLibrary(), 'creatures', creature('Luminesca', { exalted }));
  assert.equal(settle(library, { ...catalog(), creatures: [creature('Luminesca')] }), library);
});

test('bei gleicher Revision bleiben Quest-Werte gegenüber einer Kopie ohne sie erhalten', () => {
  const full = put(emptyLibrary(), 'creatures', creature('Luminesca', { exalted }));
  const stripped = put(emptyLibrary(), 'creatures', creature('Luminesca'));
  assert.equal(merge(full, stripped), full);
  assert.deepEqual(merge(stripped, full), full);
});

const gain = (library, player, key, ...deltas) => deltas.reduce((current, delta) => changePurse(current, player, key, delta), library);

test('Silver und Essence bleiben in den Grenzen des Spiels', () => {
  const full = gain(gain(emptyLibrary(), 'a', 'silver', 99), 'a', 'essence', 99);
  assert.deepEqual(purseTotals(full), { silver: 10, essence: 6 });
  assert.deepEqual(purseTotals(gain(full, 'b', 'silver', -99)), { silver: 0, essence: 6 });
  assert.equal(gain(full, 'a', 'silver', 1), full);
});

test('gleichzeitige Änderungen beider Geräte zählen beide', () => {
  const start = gain(emptyLibrary(), 'a', 'silver', 5);
  const a = gain(start, 'a', 'silver', 1);
  const b = gain(start, 'b', 'silver', -3);
  assert.equal(purseTotals(merge(a, b)).silver, 3);
  assert.equal(purseTotals(merge(b, a)).silver, 3);
});

test('Silver stimmt auch nach langem Einnehmen und Ausgeben und übersteht das Speichern', () => {
  let library = emptyLibrary();
  for (let round = 0; round < 200; round += 1) library = gain(gain(library, 'a', 'silver', 10), 'b', 'silver', -10);
  library = gain(library, 'b', 'silver', 4);
  const stored = parseLibrary(JSON.parse(JSON.stringify(library)));
  assert.deepEqual(stored, library);
  assert.equal(purseTotals(stored).silver, 4);
});

test('ältere Sicherung überschreibt neueren Stand nicht, auf leerem Gerät stellt sie ihn her', () => {
  const backup = gain(emptyLibrary(), 'a', 'silver', 5);
  const now = gain(backup, 'a', 'silver', -2);
  assert.equal(merge(now, backup), now);
  assert.equal(purseTotals(merge(emptyLibrary(), backup)).silver, 5);
});

test('ungültige Beträge werden verworfen, Vorrat landet nicht in der Repo-Liste', () => {
  const entry = { id: 'a', silver: 1, essence: 1, rev: 1, deleted: false };
  for (const bad of [{ silver: 1.5 }, { essence: '3' }, { silver: 1e12 }, { id: '' }, { rev: 0 }]) {
    assert.deepEqual(parseLibrary({ purse: [{ ...entry, ...bad }] }), emptyLibrary());
  }
  assert.ok(!formatCatalog(parseLibrary({ purse: [entry] }), catalog()).includes('silver'));
});

const stored = (kind, ...creatures) => JSON.parse(JSON.stringify(
  creatures.reduce((library, entry) => put(library, 'creatures', entry), emptyLibrary()).creatures,
)).map((entry) => [kind, entry]);
const legacy = (...pairs) => pairs.flat().reduce((data, [kind, entry]) => ({ ...data, [kind]: [...(data[kind] ?? []), entry] }), {});

test('getrennte Listen der Vorversion werden eine, gleiche Wesen nur einmal und mit Quest-Werten', () => {
  const lumi = creature('Luminesca', { exalted });
  const library = parseLibrary(legacy(stored('enemies', creature('Luminesca')), stored('mystlings', lumi)));
  assert.deepEqual(available(library, catalog(), 'creatures'), [lumi]);
});

test('gleicher Name mit anderen Werten bleibt als "Name 2" erhalten, auf beiden Geräten gleich', () => {
  const data = legacy(stored('mystlings', creature('Firple')), stored('enemies', creature('Firple', { health: 20 })));
  const library = parseLibrary(data);
  assert.deepEqual(health(library), { Firple: 10, 'Firple 2': 20 });
  assert.deepEqual(library.creatures.map(({ id }) => id), ['firple', 'firple-2']);
  assert.deepEqual(parseLibrary(JSON.parse(JSON.stringify(data))), library);
});

test('gelöschter Mystling verdrängt den gleichnamigen Gegner nicht', () => {
  const [[, entry]] = stored('enemies', creature('Umbra'));
  const deleted = { ...entry, rev: 2, deleted: true };
  assert.deepEqual(health(parseLibrary({ mystlings: [deleted], enemies: [entry] })), { Umbra: 10 });
  assert.deepEqual(health(parseLibrary({ mystlings: [entry], enemies: [deleted] })), { Umbra: 10 });
});

test('Vorversion ohne Sammlung: gleiches Wesen in beiden Listen wird ein Eintrag', () => {
  const old = { mystlings: [creature('Bolb', { id: 'u1' })], enemies: [creature('Bolb', { id: 'u2' })] };
  const { library, ids } = migrate(old);
  assert.equal(available(library, catalog(), 'creatures').length, 1);
  assert.deepEqual([ids.get('u1'), ids.get('u2')], ['bolb', 'bolb']);
});
