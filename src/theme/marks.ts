/** What someone marks a book with. As pens on a shelf: clear of each other, and none of them green. */
export const PENS = [
  { name: 'Amber', color: '#F0B24A' },
  { name: 'Coral', color: '#F08A78' },
  { name: 'Lilac', color: '#B9A3F7' },
  { name: 'Sky', color: '#8FBBF5' },
] as const;

/** What stands on a pen's own colour. */
export const ON_PEN = '#1C1413';

export const penOf = (color: number) => PENS[color] ?? PENS[0];

/** Thin enough to read through, on dark paper and on light. The two first digits say how much of it there is. */
export const washOf = (color: number, dark: boolean) => `#${dark ? '52' : '90'}${penOf(color).color.slice(1)}`;

/** What was found stands on some of the cover's colour. In a list there are many, so less of it. */
export const litOf = (color: string, soft: boolean) => `#${soft ? '3D' : '4C'}${color.slice(1)}`;
