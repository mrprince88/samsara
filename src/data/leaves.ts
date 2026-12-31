import type { Block, Contents } from './epub';

/** Part of a book that's divided into pages in one go: the blocks `from` one up to, but not including, another. */
export interface Stretch {
  from: number;
  to: number;
}

/** A block once it's laid out under those before it in its stretch. */
export interface Laid {
  top: number;
  height: number;
  /** Blank space at its top and bottom, which isn't needed at the edge of a page. */
  before: number;
  after: number;
  /** How many lines it can be divided between. One for what has to stay whole. */
  lines: number;
  heading: boolean;
}

/** What's on one page: everything of its stretch between two heights. */
export interface Leaf {
  from: number;
  to: number;
  /** The first block and the last that show on it, counted within the stretch. */
  first: number;
  last: number;
  /** The first block that begins on it, by which the page is found again, or `first` if none does. */
  place: number;
}

/** Laying out more than this at once would be felt. */
const MOST_BLOCKS = 250;
const MOST_LETTERS = 60_000;
/** A chapter begins a new page, but not after one that's a line or two, like the names in a list. */
const SHORTEST = 600;

const lettersIn = (block: Block) => (block.type === 'image' ? SHORTEST : block.type === 'rule' ? 0 : block.text.length);

export function stretchesOf(blocks: readonly Block[], contents: readonly Contents[]): Stretch[] {
  const chapters = new Set(contents.map(entry => entry.index));
  const stretches: Stretch[] = [];
  let from = 0;
  let letters = 0;
  blocks.forEach((block, i) => {
    const full = letters > MOST_LETTERS || i - from >= MOST_BLOCKS;
    if (i > from && (full || (chapters.has(i) && letters >= SHORTEST))) {
      stretches.push({ from, to: i });
      from = i;
      letters = 0;
    }
    letters += lettersIn(block);
  });
  if (blocks.length > 0) stretches.push({ from, to: blocks.length });
  return stretches;
}

/** Rounding to whole dots on the screen leaves heights a hair apart. */
const HAIR = 0.5;

const startOf = (block: Laid) => block.top + block.before;
const endOf = (block: Laid) => block.top + block.height - block.after;

/** Where a page that begins at `from` has to end, for nothing on it to be cut in two. */
function cut(laid: readonly Laid[], from: number, room: number): number {
  const limit = from + room + HAIR;
  const over = laid.findIndex(block => endOf(block) > limit);
  if (over < 0) return Infinity;
  const block = laid[over];
  const start = startOf(block);
  if (block.lines > 1) {
    const line = (endOf(block) - start) / block.lines;
    const before = Math.max(0, Math.round((from - start) / line));
    let fit = Math.floor((limit - start) / line);
    // The last line of a paragraph doesn't go over to the next page alone, and the first doesn't stay behind alone.
    if (block.lines - fit === 1 && fit - before > 2) fit--;
    if (fit > before && !(before === 0 && fit === 1 && start > from + HAIR)) return start + fit * line;
  }
  // The whole block goes over, and a heading right above it goes along.
  let next = over;
  while (next > 0 && laid[next - 1].heading && startOf(laid[next - 1]) > from + HAIR) next--;
  const end = laid[next].top;
  // Something higher than a page is cut wherever the page ends.
  return end > from + HAIR && startOf(laid[next]) > from + HAIR ? end : from + room;
}

/** Divides a stretch into pages with room for so much on each. */
export function leavesOf(laid: readonly Laid[], room: number): Leaf[] {
  const leaves: Leaf[] = [];
  const end = Math.max(0, ...laid.map(endOf));
  let from = laid.length > 0 ? startOf(laid[0]) : 0;
  while (from < end - HAIR) {
    const to = Math.min(end, cut(laid, from, room));
    const first = laid.findIndex(block => endOf(block) > from + HAIR);
    let last = first;
    while (last + 1 < laid.length && startOf(laid[last + 1]) < to - HAIR) last++;
    const starts = laid.findIndex((block, i) => i >= first && startOf(block) >= from - HAIR);
    leaves.push({ from, to, first, last, place: starts >= 0 && starts <= last ? starts : first });
    // The next page starts with words, not with the blank above them.
    const next = laid.findIndex(block => endOf(block) > to + HAIR);
    from = next < 0 ? end : Math.max(to, startOf(laid[next]));
  }
  return leaves.length > 0 ? leaves : [{ from: 0, to: 0, first: 0, last: Math.max(0, laid.length - 1), place: 0 }];
}

/** The page a block begins on, or the one that has the line this far into it, from 0 to 1. */
export function leafOf(leaves: readonly Leaf[], laid: readonly Laid[], block: number, part = 0): number {
  const one = laid[block];
  const start = one ? startOf(one) + part * Math.max(0, endOf(one) - startOf(one)) : 0;
  let at = 0;
  while (at + 1 < leaves.length && leaves[at + 1].from <= start + HAIR) at++;
  return at;
}
