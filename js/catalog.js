/** Namen aus dem Save Sheet des Grundspiels als Vorschläge. Werte stehen in data/wesen.json. */

// "Light" und "Dark" sind Arbeitsnamen für das Sonnen- und das Mondsymbol.
export const ELEMENTS = Object.freeze(['Fire', 'Water', 'Earth', 'Air', 'Light', 'Dark']);

const named = (name, element = '', subtype = '') => Object.freeze({ name, element, subtype });

export const NAMES = Object.freeze([
  named('Alukah'), named('Artios'), named('Blazereef'), named('Bolb'), named('Chrysomallon'),
  named('Darktailen'), named('Eldrithia', 'Light'), named('Elkthorn'), named('Emberling', 'Fire'), named('Firple'),
  named('Furwing'), named('Gaiadon'), named('Glarexus'), named('Iceling', 'Water'), named('Luminesca'),
  named('Prowler'), named('Regalian'), named('Renewed Firple'), named('Shadeclaw'), named('Siren'),
  named('Umbra'), named('Vogandr'), named('Windraiser', 'Air'), named('Young Alukah', 'Air'),
  named('Young Bolb', 'Earth', 'Water'), named('Young Gaiadon'), named('Young Shadeclaw'),
]);
