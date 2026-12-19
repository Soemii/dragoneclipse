/**
 * Gemeinsame Sammlung. Grundlage ist die Liste im Repo (data/wesen.json), darüber liegen
 * eigene Einträge. Jeder Eintrag trägt eine Revision: Beim Abgleich gewinnt die höhere,
 * bei Gleichstand entscheidet der Inhalt, damit beide Geräte dasselbe wählen.
 */
import { STATS, parseCorruption, parseCreature } from './state.js?v=55c09e3525';

export const KINDS = Object.freeze(['mystlings', 'enemies', 'corruptions']);

const FIELDS = ['name', 'element', 'subtype', ...STATS];
const MAX_ID = 60;

export const parseKind = (kind, data) => (kind === 'corruptions' ? parseCorruption(data) : parseCreature(data));

export const emptyLibrary = () => Object.fromEntries(KINDS.map((kind) => [kind, []]));

export const slug = (name) => name.trim().toLowerCase().replace(/\s+/g, '-');

export const uniqueId = (entries, name) => {
  const taken = new Set(entries.map(({ id }) => id));
  const base = slug(name);
  let id = base;
  for (let number = 2; taken.has(id); number += 1) {
    const suffix = `-${number}`;
    id = base.slice(0, MAX_ID - suffix.length) + suffix;
  }
  return id;
};

const pickFields = (creature) => Object.fromEntries(FIELDS.map((key) => [key, creature[key]]));
const fingerprint = (entry) => JSON.stringify([entry.deleted, pickFields(entry)]);
const sameValues = (a, b) => JSON.stringify(pickFields(a)) === JSON.stringify(pickFields(b));

const replace = (library, kind, entry) => ({
  ...library,
  [kind]: [...library[kind].filter(({ id }) => id !== entry.id), entry],
});

export const put = (library, kind, creature) => {
  const rev = (library[kind].find(({ id }) => id === creature.id)?.rev ?? 0) + 1;
  return replace(library, kind, { id: creature.id, ...pickFields(creature), rev, deleted: false });
};

/** Gelöschte Einträge bleiben als Markierung erhalten, sonst brächte ein alter Stand sie zurück. */
export const remove = (library, kind, id) => {
  const entry = library[kind].find((candidate) => candidate.id === id);
  return entry ? replace(library, kind, { ...entry, rev: entry.rev + 1, deleted: true }) : library;
};

/** Liefert dasselbe Objekt zurück, wenn sich nichts geändert hat. */
export const merge = (library, incoming) => KINDS.reduce((result, kind) => incoming[kind].reduce((current, entry) => {
  const known = current[kind].find(({ id }) => id === entry.id);
  const wins = !known || entry.rev > known.rev
    || (entry.rev === known.rev && fingerprint(entry) > fingerprint(known));
  return wins ? replace(current, kind, entry) : current;
}, result), library);

/** Gibt Einträge frei, die wortgleich im Repo stehen. Spätere Korrekturen dort kommen so an. */
export const settle = (library, catalog) => KINDS.reduce((result, kind) => result[kind]
  .filter((entry) => !entry.deleted && catalog[kind].some((known) => sameValues(known, entry)))
  .reduce((current, { id }) => remove(current, kind, id), result), library);

export const available = (library, catalog, kind) => {
  const own = library[kind].filter(({ deleted }) => !deleted)
    .map(({ rev, deleted, ...creature }) => creature);
  return [...own, ...catalog[kind].filter(({ id }) => !own.some((entry) => entry.id === id))]
    .sort((a, b) => a.name.localeCompare(b.name));
};

export const parseEntry = (data, kind = 'enemies') => {
  const creature = parseKind(kind, data);
  if (!creature || !Number.isSafeInteger(data.rev) || data.rev < 1 || typeof data.deleted !== 'boolean') return null;
  return { ...creature, rev: data.rev, deleted: data.deleted };
};

const listOf = (data, kind) => (Array.isArray(data?.[kind]) ? data[kind] : []);

export const parseLibrary = (data) => Object.fromEntries(
  KINDS.map((kind) => [kind, listOf(data, kind).map((entry) => parseEntry(entry, kind)).filter(Boolean)]),
);

/** Liest die Repo-Liste. Ungültige und doppelte Einträge werden übersprungen und benannt. */
export const parseCatalog = (data) => {
  const lists = emptyLibrary();
  const problems = [];
  for (const kind of KINDS) {
    for (const raw of listOf(data, kind)) {
      const name = typeof raw?.name === 'string' ? raw.name : '';
      const creature = parseKind(kind, { element: '', subtype: '', ...raw, id: slug(name) });
      if (creature && !lists[kind].some(({ id }) => id === creature.id)) lists[kind].push(creature);
      else problems.push(name || 'Eintrag ohne Namen');
    }
  }
  return { lists, problems };
};

/** Inhalt für data/wesen.json, ein Wesen pro Zeile, damit Änderungen im Diff lesbar bleiben. */
export const formatCatalog = (library, catalog) => {
  const block = (kind) => {
    const fields = kind === 'corruptions' ? ['name', ...STATS] : FIELDS;
    const lines = available(library, catalog, kind)
      .map((creature) => `    { ${fields.map((key) => `"${key}": ${JSON.stringify(creature[key])}`).join(', ')} }`);
    return `  "${kind}": [${lines.length ? `\n${lines.join(',\n')}\n  ` : ''}]`;
  };
  return `{\n${KINDS.map(block).join(',\n')}\n}\n`;
};

/** Übernimmt die Sammlung der Vorversion. ids ordnet alte den neuen IDs zu. */
export const migrate = (data) => {
  let library = emptyLibrary();
  const ids = new Map();
  for (const kind of KINDS) {
    for (const creature of listOf(data, kind).map(parseCreature).filter(Boolean)) {
      const id = uniqueId(library[kind], creature.name);
      ids.set(creature.id, id);
      library = put(library, kind, { ...creature, id });
    }
  }
  return { library, ids };
};
