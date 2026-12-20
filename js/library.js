/**
 * Gemeinsame Sammlung. Grundlage ist die Liste im Repo (data/wesen.json), darüber liegen
 * eigene Einträge. Jeder Eintrag trägt eine Revision: Beim Abgleich gewinnt die höhere,
 * bei Gleichstand entscheidet der Inhalt, damit beide Geräte dasselbe wählen.
 */
import { STATS, parseCorruption, parseCreature } from './state.js?v=ed742a65d3';

export const KINDS = Object.freeze(['mystlings', 'enemies', 'corruptions']);

/** Gemeinsamer Vorrat, begrenzt durch die Anzahl der Marken im Spiel. */
export const PURSE_LIMITS = Object.freeze({ silver: 10, essence: 6 });
const CURRENCIES = Object.keys(PURSE_LIMITS);
const MAX_SHARE = 1_000_000;

// Neben den Listen werden Quest-Fortschritt und Vorrat geteilt. Sie gehören nicht in die Repo-Liste.
const SHARED = [...KINDS, 'quests', 'purse'];

export const isShared = (kind) => SHARED.includes(kind);

const FIELDS = ['name', 'element', 'subtype', ...STATS];
const MAX_ID = 60;

export const parseKind = (kind, data) => (kind === 'corruptions' ? parseCorruption(data) : parseCreature(data));

export const emptyLibrary = () => Object.fromEntries(SHARED.map((kind) => [kind, []]));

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

const pickFields = (creature) => ({
  ...Object.fromEntries(FIELDS.map((key) => [key, creature[key]])),
  ...(creature.exalted && { exalted: creature.exalted }),
});
// Quest-Werte stehen vorn, damit sie gegen eine Kopie ohne sie gewinnen.
const fingerprint = (entry) => JSON.stringify([entry.deleted, entry.exalted ?? null, pickFields(entry), entry.silver, entry.essence]);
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

export const setQuest = (library, id, isDone) => {
  const rev = (library.quests.find((quest) => quest.id === id)?.rev ?? 0) + 1;
  return replace(library, 'quests', { id, rev, deleted: !isDone });
};

const sumShares = (shares, key) => shares.reduce((sum, share) => sum + share[key], 0);
const clampPurse = (key, value) => Math.min(PURSE_LIMITS[key], Math.max(0, value));

export const purseTotals = (library) => Object.fromEntries(
  CURRENCIES.map((key) => [key, clampPurse(key, sumShares(library.purse, key))]),
);

/** Jedes Gerät ändert nur seinen Anteil. So zählen auch gleichzeitige Änderungen beider Geräte. */
export const changePurse = (library, playerId, key, delta) => {
  const total = purseTotals(library)[key];
  const target = clampPurse(key, total + delta);
  if (target === total) return library;
  const own = library.purse.find(({ id }) => id === playerId) ?? { id: playerId, silver: 0, essence: 0, rev: 0, deleted: false };
  const others = sumShares(library.purse.filter(({ id }) => id !== playerId), key);
  return replace(library, 'purse', { ...own, [key]: target - others, rev: own.rev + 1 });
};

/** Mystling mit den Werten, die nach dem Quest-Fortschritt gerade gelten. */
export const withQuest = (library, creature) => (
  creature.exalted && library.quests.some(({ id, deleted }) => id === creature.id && !deleted)
    ? { ...creature, ...creature.exalted, isExalted: true }
    : creature);

/** Liefert dasselbe Objekt zurück, wenn sich nichts geändert hat. */
export const merge = (library, incoming) => SHARED.reduce((result, kind) => incoming[kind].reduce((current, entry) => {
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

const parseQuest = (data) => (typeof data?.id === 'string' && data.id && data.id.length <= MAX_ID ? { id: data.id } : null);

const parseShare = (data) => {
  const owner = parseQuest(data);
  const isValid = owner && CURRENCIES.every((key) => Number.isInteger(data[key]) && Math.abs(data[key]) <= MAX_SHARE);
  return isValid ? { ...owner, silver: data.silver, essence: data.essence } : null;
};

const PARSERS = { quests: parseQuest, purse: parseShare };

export const parseEntry = (data, kind = 'enemies') => {
  const creature = PARSERS[kind] ? PARSERS[kind](data) : parseKind(kind, data);
  if (!creature || !Number.isSafeInteger(data.rev) || data.rev < 1 || typeof data.deleted !== 'boolean') return null;
  return { ...creature, rev: data.rev, deleted: data.deleted };
};

const listOf = (data, kind) => (Array.isArray(data?.[kind]) ? data[kind] : []);

export const parseLibrary = (data) => Object.fromEntries(
  SHARED.map((kind) => [kind, listOf(data, kind).map((entry) => parseEntry(entry, kind)).filter(Boolean)]),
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
    const pairs = (data, keys) => keys.map((key) => `"${key}": ${JSON.stringify(data[key])}`).join(', ');
    const lines = available(library, catalog, kind)
      .map((creature) => `    { ${pairs(creature, fields)}${creature.exalted ? `, "exalted": { ${pairs(creature.exalted, STATS)} }` : ''} }`);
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
