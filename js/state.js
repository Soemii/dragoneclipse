/** Reine Zustandslogik: kein DOM, kein Netz. Jedes Gerät schreibt nur seinen eigenen Stand. */

export const LIMITS = Object.freeze({ damage: 9999, power: 10, burn: 5, slow: 1, weak: 1, silence: 1 });
export const STATS = Object.freeze(['willpower', 'defense', 'health', 'strength', 'swiftness']);
export const MAX_MYSTLINGS = 2;
export const MAX_CORRUPTIONS = 12;

const KEYS = Object.keys(LIMITS);
const VERSION = 1;
const MAX_STAT = 999;
const MAX_TEXT = 60;

const clamp = (key, value) => Math.min(LIMITS[key], Math.max(0, value));

export const zeroCounters = () => Object.fromEntries(KEYS.map((key) => [key, 0]));

const noCorruption = () => ({ rev: 0, cards: [] });

export const newOwn = (playerId) => ({
  v: VERSION,
  playerId,
  mystlings: [],
  fight: { nr: 0, id: '', enemy: null, corruption: noCorruption() },
  contribution: zeroCounters(),
});

export const remaining = (creature, damage) => Math.max(0, creature.health - damage);

export const changeMystling = (own, id, key, delta) => ({
  ...own,
  mystlings: own.mystlings.map((m) => (m.id === id
    ? { ...m, counters: { ...m.counters, [key]: clamp(key, m.counters[key] + delta) } }
    : m)),
});

const peerShare = (own, peer, key) => (peer?.fight.id === own.fight.id ? peer.contribution[key] : 0);

export const enemyTotals = (own, peer) => Object.fromEntries(
  KEYS.map((key) => [key, clamp(key, own.contribution[key] + peerShare(own, peer, key))]),
);

/** Der eigene Beitrag ergibt sich aus der Zielsumme, damit sich Überläufe nach Offline-Phasen auflösen. */
export const changeEnemy = (own, peer, key, delta) => {
  const target = clamp(key, enemyTotals(own, peer)[key] + delta);
  return { ...own, contribution: { ...own.contribution, [key]: target - peerShare(own, peer, key) } };
};

const enterFight = (own, fight) => ({
  ...own,
  fight,
  contribution: zeroCounters(),
  mystlings: own.mystlings.map((m) => ({ ...m, counters: { ...zeroCounters(), damage: m.counters.damage } })),
});

export const startFight = (own, enemy, fightId) => enterFight(own, {
  nr: own.fight.nr + 1, id: fightId, enemy, corruption: noCorruption(),
});

/** Legt eine Verderbnis-Karte an den Gegner oder nimmt sie wieder weg. */
export const toggleCorruption = (own, card) => {
  const { rev, cards } = own.fight.corruption;
  const others = cards.filter(({ id }) => id !== card.id);
  const next = others.length < cards.length ? others : [...cards, card].slice(0, MAX_CORRUPTIONS);
  return { ...own, fight: { ...own.fight, corruption: { rev: rev + 1, cards: next } } };
};

/** Gegner mit den Aufschlägen aller angelegten Verderbnis-Karten. */
export const corruptedEnemy = ({ enemy, corruption }) => ({
  ...enemy,
  ...Object.fromEntries(STATS.map((key) => [key, corruption.cards.reduce((sum, card) => sum + card[key], enemy[key])])),
});

/**
 * Rechnet einen Treffer zwischen eigenem Mystling und Gegner aus. Angriff: Strength gegen Defense,
 * Deal X: amount gegen Willpower. extra ist zeitweiliger Schutz des Ziels, etwa durch eine Stance.
 */
export const resolveHit = (own, peer, id, { isDefending, isDeal, amount, pierce, extra, isDrain }) => {
  const mystling = own.mystlings.find((m) => m.id === id);
  const enemy = { ...corruptedEnemy(own.fight), counters: enemyTotals(own, peer) };
  const [attacker, target] = isDefending ? [enemy, mystling] : [mystling, enemy];

  const strength = attacker.strength + amount;
  const attack = isDeal ? amount : Math.max(0, attacker.counters.weak ? Math.min(1, strength) : strength);
  const protection = Math.max(0, target[isDeal ? 'willpower' : 'defense'] + extra - pierce);
  const damage = Math.max(0, attack - protection);
  const healed = isDrain ? Math.min(damage, remaining(target, target.counters.damage), attacker.counters.damage) : 0;

  const [toMystling, toEnemy] = isDefending ? [damage, -healed] : [-healed, damage];
  const next = changeEnemy(changeMystling(own, id, 'damage', toMystling), peer, 'damage', toEnemy);
  return { attacker, target, attack, protection, damage, healed, own: next };
};

export const endScenario = (own, fightId) => {
  const next = startFight(own, null, fightId);
  return { ...next, mystlings: next.mystlings.map((m) => ({ ...m, counters: zeroCounters() })) };
};

const isNewerCorruption = (theirs, ours) => theirs.rev > ours.rev
  || (theirs.rev === ours.rev && JSON.stringify(theirs.cards) > JSON.stringify(ours.cards));

/** Übernimmt Kampf oder Verderbnis des Mitspielers, falls neuer. Sonst bleibt der eigene Stand unverändert. */
export const adoptPeer = (own, peer) => {
  const newer = peer.fight.nr > own.fight.nr
    || (peer.fight.nr === own.fight.nr && peer.fight.id > own.fight.id);
  if (newer) return enterFight(own, peer.fight);
  if (peer.fight.id !== own.fight.id || !isNewerCorruption(peer.fight.corruption, own.fight.corruption)) return own;
  return { ...own, fight: { ...own.fight, corruption: peer.fight.corruption } };
};

/**
 * Kommt jemand mit neuer Kennung in den Raum, übernimmt dieses Gerät den Gegnerschaden des
 * bisherigen Mitspielers. Die neue Kampf-ID verhindert, dass er bei dessen Rückkehr doppelt zählt.
 */
export const replacePartner = (own, previous, newcomer, fightId) => {
  if (!own.fight.enemy || previous?.fight.id !== own.fight.id) return own;
  const nr = Math.max(own.fight.nr, newcomer.fight.nr) + 1;
  return { ...own, fight: { ...own.fight, nr, id: fightId }, contribution: enemyTotals(own, previous) };
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT;
const isText = (value) => typeof value === 'string' && value.length <= MAX_TEXT;

const parseStats = (data, minHealth) => {
  if (!isObject(data) || !isId(data.id) || !['name', 'element', 'subtype'].every((key) => isText(data[key]))) return null;
  const name = data.name.trim();
  if (!name || !STATS.every((key) => isInt(data[key], key === 'health' ? minHealth : 0, MAX_STAT))) return null;
  return {
    id: data.id, name, element: data.element.trim(), subtype: data.subtype.trim(),
    ...Object.fromEntries(STATS.map((key) => [key, data[key]])),
  };
};

const parseExalted = (data) => (isObject(data) && STATS.every((key) => isInt(data[key], key === 'health' ? 1 : 0, MAX_STAT))
  ? Object.fromEntries(STATS.map((key) => [key, data[key]]))
  : null);

/** exalted enthält die Werte nach erfüllter Quest und fehlt, solange sie unbekannt sind. */
export const parseCreature = (data) => {
  const creature = parseStats(data, 1);
  if (!creature || data.exalted === undefined) return creature;
  const exalted = parseExalted(data.exalted);
  return exalted && { ...creature, exalted };
};

/** Verderbnis-Karten enthalten Aufschläge, daher ist auch Health 0 gültig. */
export const parseCorruption = (data) => parseStats(data, 0);

const parseCounters = (data, signed) => {
  if (!isObject(data) || !KEYS.every((key) => isInt(data[key], signed ? -LIMITS[key] : 0, LIMITS[key]))) return null;
  return Object.fromEntries(KEYS.map((key) => [key, data[key]]));
};

const parseMystling = (data) => {
  const creature = parseCreature(data);
  const counters = creature && parseCounters(data.counters, false);
  return counters ? { ...creature, ...(data.isExalted === true && { isExalted: true }), counters } : null;
};

// Fehlt bei Ständen der Vorversion.
const parseAttached = (data = noCorruption()) => {
  if (!isObject(data) || !isInt(data.rev, 0, Number.MAX_SAFE_INTEGER - 1)
    || !Array.isArray(data.cards) || data.cards.length > MAX_CORRUPTIONS) return null;
  const cards = data.cards.map(parseCorruption);
  return cards.includes(null) ? null : { rev: data.rev, cards };
};

const parseFight = (data) => {
  if (!isObject(data) || !isInt(data.nr, 0, Number.MAX_SAFE_INTEGER - 1) || !isText(data.id)) return null;
  const enemy = data.enemy === null ? null : parseCreature(data.enemy);
  const corruption = parseAttached(data.corruption);
  return (data.enemy !== null && !enemy) || !corruption ? null : { nr: data.nr, id: data.id, enemy, corruption };
};

/** Prüft fremde oder gespeicherte Daten vollständig. Ungültiges ergibt null. */
export const parseOwn = (data) => {
  if (!isObject(data) || data.v !== VERSION || !isId(data.playerId)
    || !Array.isArray(data.mystlings) || data.mystlings.length > MAX_MYSTLINGS) return null;
  const mystlings = data.mystlings.map(parseMystling);
  const fight = parseFight(data.fight);
  const contribution = parseCounters(data.contribution, true);
  if (mystlings.includes(null) || !fight || !contribution) return null;
  return { v: VERSION, playerId: data.playerId, mystlings, fight, contribution };
};
