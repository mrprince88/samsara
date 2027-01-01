/**
 * What someone highlights a book with. As pens on a shelf: clear of each other, and none of them green. A light colour
 * that's thin enough to read through turns to mud on dark paper, so each has a `deep` one for that.
 */
export const PENS = [
  { name: 'Amber', color: '#F0B24A', deep: '#7A5200' },
  { name: 'Coral', color: '#F08A78', deep: '#8C3A2E' },
  { name: 'Lilac', color: '#B9A3F7', deep: '#58449E' },
  { name: 'Sky', color: '#8FBBF5', deep: '#1F5896' },
] as const;

/** What stands on a pen's own colour. */
export const ON_PEN = '#1C1413';

export const penOf = (color: number) => PENS[color] ?? PENS[0];

/** Behind highlighted words. The two first digits say how much of it there is. */
export const washOf = (color: number, dark: boolean) =>
  dark ? `#F0${penOf(color).deep.slice(1)}` : `#90${penOf(color).color.slice(1)}`;

/** What was found stands on some of the cover's colour. In a list there are many, so less of it. */
export const litOf = (color: string, soft: boolean) => `#${soft ? '3D' : '4C'}${color.slice(1)}`;

/** The same colour as React Native writes it. Android has the two digits for how much there is of it in front. */
export const forView = (color: string) => `#${color.slice(3)}${color.slice(1, 3)}`;
