import type { Block, Contents, Link } from './epub';
import { chapterName } from './place';
import { endOfBook } from './textBook';

/** How many letters the phone's voice says in a second, spaces included. */
const LETTERS_A_SECOND = 17;

const NUMBERED = /\b(chapter|book|part|letter|volume|canto|act|scene|stave|section)\s+([ivxlc]+|\d+|\w+)$/i;
const IN_ROMAN = /\b(chapter|book|part|letter|volume|canto|act|scene|stave|section)\s+([ivxlc]+)\b\.?/gi;
const VALUES: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100 };

/** "XIV" is 14. Zero for what isn't a Roman number, as "mix" and "civil" aren't. */
export function romanNumber(text: string): number {
  const roman = text.toLowerCase();
  if (!/^(?=[ivxlc])c{0,3}(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3})$/.test(roman)) return 0;
  return [...roman].reduce((sum, letter, i) => {
    const value = VALUES[letter];
    return sum + (value < (VALUES[roman[i + 1]] ?? 0) ? -value : value);
  }, 0);
}

/** The number or sign of a footnote. */
const NOTE_MARK = /^[[(]?(?:\d{1,3}|[*†‡§]+|[↩↑^][\uFE0E\uFE0F]?)[\])]?$/u;
/** Spelled out letter by letter, an address takes half a minute. */
const ADDRESS = /\b(?:https?:\/\/)(?:www\.)?([^\s/?#]+)[^\s]*/gi;

/** Without the marks that lead to footnotes, and back from them. */
function withoutMarks({ text, links = [] }: { text: string; links?: readonly Link[] }): string {
  let said = text;
  for (const { from, to, href } of [...links].reverse())
    if (href.startsWith('#') && NOTE_MARK.test(text.slice(from, to))) said = said.slice(0, from) + said.slice(to);
  return said;
}

/** What a voice says of a block, which may be nothing. */
export function spokenText(block: Block): string {
  if (block.type !== 'heading' && block.type !== 'text') return '';
  let text = withoutMarks(block)
    .replace(ADDRESS, '$1')
    // Marks of footnotes, pages and pictures that only mean something to the eye.
    .replace(/\[(?:illustration|image|blank page|pg|page|\d+|[*†‡])[^\]]*\]/gi, ' ')
    .replace(/(?<![\p{L}\p{N}])[_*=~]+|[_*=~]+(?![\p{L}\p{N}])/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return '';
  if (block.type === 'heading') {
    text = chapterName(text).replace(IN_ROMAN, (all, word: string, roman: string) => {
      const number = romanNumber(roman);
      return number ? `${word} ${number}.` : all;
    });
    const number = romanNumber(text.replace(/\.$/, ''));
    if (number) text = String(number);
    // The voice drops at the end of a sentence, and rests.
    if (!/[.!?:…]$/.test(text)) text += '.';
  }
  return text;
}

/** A part of a book that's read aloud: which blocks it's made of, and how long that takes. */
export interface AloudPart {
  title: string;
  from: number;
  to: number;
  letters: number;
}

/** Less than this, in letters, isn't a chapter. */
const SMALL = 240;

/** Nobody wants to hear these. */
const LISTS = /^(?:(?:table of |the )?contents|(?:list of )?illustrations|index|about this edition)\W*$/i;

export interface AloudText {
  /** What's said of each block. */
  words: string[];
  parts: AloudPart[];
}

/** Cuts a text into its chapters. One without any is a single part, called `title`. */
export function aloudText(title: string, blocks: readonly Block[], contents: readonly Contents[]): AloudText {
  const end = endOfBook(blocks);
  const words = blocks.map((block, i) => (i < end ? spokenText(block) : ''));
  const starts = contents.filter(entry => entry.index < end);
  if (starts.length < 2) starts.length = 0;
  if (starts[0]?.index !== 0) starts.unshift({ title, index: 0 });
  const all = words.reduce((sum, said) => sum + said.length, 0);
  // Where nothing else has a heading, the whole book can stand under its contents.
  const isList = (part: AloudPart) => LISTS.test(part.title) && part.letters < all * 0.15;
  const parts: AloudPart[] = [];
  /** Headings with next to nothing under them. */
  let small: AloudPart | null = null;
  starts.forEach((entry, i) => {
    const to = starts[i + 1]?.index ?? end;
    const letters = words.slice(entry.index, to).reduce((sum, said) => sum + said.length, 0);
    const part = { title: chapterName(entry.title), from: entry.index, to, letters };
    if (letters === 0 || (starts.length > 1 && isList(part))) return;
    if (small && small.to === part.from) {
      // "Chapter 4" goes with the name that follows it, and a title page with the first chapter.
      if (NUMBERED.test(small.title)) part.title = `${small.title} · ${part.title}`;
      part.from = small.from;
      part.letters += small.letters;
    } else if (small) parts.push(small);
    small = part.letters < SMALL && i + 1 < starts.length ? part : null;
    if (!small) parts.push(part);
  });
  if (small) parts.push(small);
  const main = parts.find(part => part.letters > all * 0.85);
  // The heading that a story stands under may be its author's.
  if (main)
    parts.splice(0, parts.length, {
      title,
      from: parts[0].from,
      to: parts[parts.length - 1].to,
      letters: parts.reduce((sum, part) => sum + part.letters, 0),
    });
  return { words, parts };
}

export const secondsOf = (letters: number) => letters / LETTERS_A_SECOND;

/** Which part a block is in, and how many letters of it come before. What isn't read leads to the next part. */
export function aloudFrom({ words, parts }: AloudText, from: number): { part: number; letters: number } {
  // Past a page number or a picture, to the next thing there is to say.
  const said = words.findIndex((word, i) => i >= from && word !== '');
  const block = said < 0 ? from : said;
  const found = parts.findIndex(part => part.to > block);
  if (found < 0) return { part: 0, letters: 0 };
  let letters = 0;
  for (let i = parts[found].from; i < block; i++) letters += words[i].length;
  return { part: found, letters };
}

/** The language to read a text in: what its script says, or else the archive. */
export function voiceFor(language: string | null | undefined, words: readonly string[]): string {
  // The beginning of a scan may still be on its way.
  const sample = words.filter(Boolean).slice(0, 400).join(' ').slice(0, 20_000);
  const count = (script: RegExp) => sample.match(script)?.length ?? 0;
  if (count(/\p{Script=Devanagari}/gu) > count(/\p{Script=Latin}/gu)) return 'hi';
  return LANGUAGES[(language ?? '').trim().toLowerCase().slice(0, 3)] ?? 'en';
}
const LANGUAGES: Record<string, string> = {
  fre: 'fr',
  fra: 'fr',
  ger: 'de',
  deu: 'de',
  spa: 'es',
  ita: 'it',
  por: 'pt',
  dut: 'nl',
  nld: 'nl',
  fin: 'fi',
  swe: 'sv',
  dan: 'da',
};
