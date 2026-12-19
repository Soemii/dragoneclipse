/**
 * Wesen aus dem Grundspiel. Werte nur dort, wo eine Stat-Karte in den offiziellen
 * Anleitungen abgebildet ist (Rulebook S. 15 und 33, Open Play S. 11 und 13).
 * Alle anderen Namen stammen aus dem Save Sheet, ihre Werte trägt der Spieler ein.
 */

// "Light" und "Dark" sind Arbeitsnamen für das Sonnen- und das Mondsymbol.
export const ELEMENTS = Object.freeze(['Fire', 'Water', 'Earth', 'Air', 'Light', 'Dark']);

const preset = (name, element, [willpower, defense, health, strength, swiftness], kinds) => Object.freeze({
  name, element, subtype: '', willpower, defense, health, strength, swiftness, kinds,
});
const BOTH = ['mystlings', 'enemies'];

export const PRESETS = Object.freeze([
  preset('Golomo', 'Earth', [0, 0, 24, 2, 1], BOTH),
  preset('Frightened Windraiser', 'Air', [0, 0, 11, 3, 3], ['enemies']),
  preset('Young Emberling', 'Fire', [0, 0, 14, 4, 2], BOTH),
  preset('Young Iceling', 'Water', [0, 0, 16, 4, 2], BOTH),
  preset('Young Alukah (Exalted)', 'Air', [0, 1, 28, 3, 3], ['mystlings']),
]);

const named = (name, element = '', subtype = '') => Object.freeze({ name, element, subtype });

export const NAMES = Object.freeze([
  named('Alukah'), named('Artios'), named('Blazereef'), named('Bolb'), named('Chrysomallon'),
  named('Darktailen'), named('Eldrithia', 'Light'), named('Elkthorn'), named('Emberling', 'Fire'), named('Firple'),
  named('Furwing'), named('Gaiadon'), named('Glarexus'), named('Iceling', 'Water'), named('Luminesca'),
  named('Prowler'), named('Regalian'), named('Renewed Firple'), named('Shadeclaw'), named('Siren'),
  named('Umbra'), named('Vogandr'), named('Windraiser', 'Air'), named('Young Alukah', 'Air'),
  named('Young Bolb', 'Earth', 'Water'), named('Young Gaiadon'), named('Young Shadeclaw'),
]);

export const findPreset = (kind, name) => PRESETS.find(
  (entry) => entry.kinds.includes(kind) && entry.name.toLowerCase() === name.trim().toLowerCase(),
);
