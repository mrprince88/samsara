/** From the largest a title is set in to the smallest, and how many lines of each there's room for. */
const SIZES: readonly [size: number, lines: number][] = [
  [74, 1],
  [58, 2],
  [46, 3],
  [40, 3],
  [34, 4],
  [30, 5],
  [27, 6],
];

/** How wide a letter of these heavy titles is, for its size. Capitals and dashes are wider, and thin letters make up for them. */
const LETTER = 0.53;

/** How many lines words take that are `room` letters wide. Infinite if one of them doesn't fit by itself. */
function linesOf(words: readonly string[], room: number): number {
  let lines = 1;
  let used = 0;
  for (const word of words) {
    if (word.length > room) return Infinity;
    const with_ = used === 0 ? word.length : used + 1 + word.length;
    if (with_ > room) {
      lines++;
      used = word.length;
    } else used = with_;
  }
  return lines;
}

/** The largest size a title can have on a card and still leave the drawing its place. */
export function cardTitleSize(title: string, width: number, largerText = 1): { size: number; lines: number } {
  // A long word can be broken after its hyphen.
  const words = title.split(/\s+|(?<=\w-)(?=\w)/).filter(Boolean);
  for (const [size, lines] of SIZES) {
    if (linesOf(words, width / (size * largerText * LETTER)) <= lines) return { size, lines };
  }
  const [size, lines] = SIZES[SIZES.length - 1];
  return { size, lines };
}
