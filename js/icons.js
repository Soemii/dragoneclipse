/** Eigene, einfache Symbole. Bewusst keine Grafiken aus dem Spiel. */

const SVG = 'http://www.w3.org/2000/svg';
const SHIELD = 'M12 2 4 5v6c0 5 3.4 9 8 11 4.600-2 8-6 8-11V5Z';
const PATHS = {
  willpower: `${SHIELD}M12 6.500l1.200 3.300 3.300 1.200-3.300 1.200L12 15.500l-1.200-3.300L7.500 11l3.300-1.200Z`,
  defense: `${SHIELD}M12 5.200 7 7v4c0 3.400 2 6 5 7.600 3-1.600 5-4.200 5-7.600V7Z`,
  health: 'M12 21C5 15.500 2.500 12 2.500 8.300A4.800 4.800 0 0 1 12 6.500a4.800 4.800 0 0 1 9.500 1.800C21.500 12 19 15.500 12 21Z',
  strength: 'M3 2h3.500l12 12 1.500-1.500 1.500 1.500-2.700 2.700L22 20l-2 2-3.300-3.200L14 21.500 12.500 20l1.500-1.500L3 6ZM21 2v4l-4.700 4.700-3-3L18.500 2ZM7.700 13.300l3 3L9 18l1.500 1.500L9 21l-2.300-2.300L4 22l-2-2 3.300-2.700L3 15l1.500-1.500L6 15Z',
  swiftness: 'M7 2h7v10l6 3c1.500.8 2 2 2 4v2H7ZM1.500 8H5v2H2.500ZM.5 12H5v2H1.500ZM1.500 16H5v2H2.500Z',
  Fire: 'M12 2c1 4 6 6.500 6 12a6 6 0 0 1-12 0c0-2.500 1-4 2.300-5.500.2 1.500.8 2.500 1.700 3C9.500 8 10.500 5 12 2Z',
  Water: 'M12 2c4 5.200 6.500 8.600 6.500 12.500a6.500 6.500 0 0 1-13 0C5.500 10.600 8 7.200 12 2Z',
  Earth: 'M12 2c3.500 4 3.500 9 0 13-3.500-4-3.500-9 0-13ZM3 10c4 0 7 3 8 8-4.500 0-7.500-3-8-8ZM21 10c-.5 5-3.500 8-8 8 1-5 4-8 8-8ZM11 18h2v4h-2Z',
  Air: 'M2 8h11a2.500 2.500 0 1 0-2.500-2.500h-2A4.500 4.500 0 1 1 13 10H2ZM2 12h16a4 4 0 1 1-4 4h2a2 2 0 1 0 2-2H2ZM2 16h8a3 3 0 1 1-3 3h2a1 1 0 1 0 1-1H2Z',
  Light: 'M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM11 1h2v4h-2ZM11 19h2v4h-2ZM1 11h4v2H1ZM19 11h4v2h-4ZM4.900 3.500l2.800 2.800-1.400 1.400-2.800-2.800ZM17.700 16.300l2.800 2.800-1.400 1.400-2.800-2.800ZM19.100 3.500l1.400 1.400-2.800 2.800-1.400-1.400ZM6.300 16.300l1.400 1.400-2.800 2.800-1.400-1.400Z',
  Dark: 'M15 2a10 10 0 1 0 7 14A9 9 0 0 1 15 2Z',
};

export const icon = (name) => {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', PATHS[name]);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', name === 'willpower' || name === 'defense' ? 'evenodd' : 'nonzero');
  svg.append(path);
  return svg;
};
