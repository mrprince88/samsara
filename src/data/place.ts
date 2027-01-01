import type { Block, Contents } from './epub';
import { titleCase } from './tidy';

/** How many letters are read in a minute: about 230 words, or 420 characters of a script that has no spaces. */
const PACE = 1330;
const PACE_WITHOUT_SPACES = 420;

/** How many minutes of reading come before each block, with the whole of it at the end. */
export function minutesInto(blocks: readonly Block[]): number[] {
  const sums = [0];
  for (const block of blocks) {
    let minutes = 0;
    if (block.type === 'heading' || block.type === 'text' || block.type === 'code') {
      const text = block.type === 'code' ? block.text.replace(/\s+/g, ' ') : block.text;
      const spaced = text.length < 40 || text.slice(0, 200).includes(' ');
      minutes = text.length / (spaced ? PACE : PACE_WITHOUT_SPACES);
    } else if (block.type === 'image') minutes = 0.1;
    sums.push(sums[sums.length - 1] + minutes);
  }
  return sums;
}

/** Which entry of the contents a block belongs to. -1 before the first. */
export function chapterAt(contents: readonly Contents[], block: number): number {
  let at = -1;
  while (at + 1 < contents.length && contents[at + 1].index <= block) at++;
  return at;
}

/** Minutes from a block to the end of its chapter, or of a book without any. */
export function minutesLeft(sums: readonly number[], contents: readonly Contents[], block: number): number {
  const next = contents[chapterAt(contents, block) + 1];
  const end = next ? next.index : sums.length - 1;
  return Math.max(0, sums[end] - sums[Math.min(block, sums.length - 1)]);
}

/** "4 min", "2 h 10 min", "Under a minute". */
export function sayMinutes(minutes: number): string {
  const whole = Math.round(minutes);
  if (whole < 1) return 'Under a minute';
  if (whole < 60) return `${whole} min`;
  // Nobody reads by the minute for hours on end.
  const rounded = Math.round(whole / 5) * 5;
  return rounded % 60 ? `${Math.floor(rounded / 60)} h ${rounded % 60} min` : `${rounded / 60} h`;
}

/** "CHAPTER I.\nDOWN THE RABBIT-HOLE" is "Chapter I. Down the Rabbit-Hole". */
export function chapterName(title: string): string {
  const name = title
    .replace(/\s*\n\s*/g, ' ')
    .replace(/[\s:.·]+$/, '')
    .trim();
  const shouted = /\p{Lu}{3}/u.test(name) && name === name.toUpperCase();
  if (!shouted) return name || title.trim();
  // Numbers stay as they are, however high they go.
  return titleCase(name).replace(/(^|\s)([ivxlc]+)(?=[\s.:·]|$)/gi, (all, before, roman) =>
    ROMAN.test(roman) ? before + roman.toUpperCase() : all,
  );
}
const ROMAN = /^(?=[ivxlc])(?:c{0,3})(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/i;
