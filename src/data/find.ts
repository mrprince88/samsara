import type { Block, Contents } from './epub';
import { chapterAt, chapterName } from './place';

/** Some words in a book: in which paragraph they are, and which of its letters. */
export interface Find {
  block: number;
  from: number;
  to: number;
}

const QUOTES: Record<string, string> = {
  '‘': "'",
  '’': "'",
  ʼ: "'",
  '“': '"',
  '”': '"',
  '«': '"',
  '»': '"',
  '„': '"',
  '‐': '-',
  '‑': '-',
  '–': '-',
  '—': '-',
  '\u00a0': ' ',
  ſ: 's',
  ς: 'σ',
};
const NUKTA = '\u093c';

const folded = new Map<string, string>();
/** é is e, and क़ is क. What it returns is always one letter too, so that everything stays where it is. */
function foldLetter(letter: string): string {
  const known = folded.get(letter);
  if (known !== undefined) return known;
  let plain = QUOTES[letter] ?? letter;
  // Latin, Greek, Cyrillic, Hebrew, Arabic and Hindi are taken apart. Korean would lose half of every syllable.
  if (plain === letter && (letter < '\u0980' || (letter >= '\u1e00' && letter < '\u2000'))) {
    plain = letter.normalize('NFD')[0].toLowerCase();
  }
  folded.set(letter, plain.length === 1 ? plain : letter);
  return folded.get(letter)!;
}

/** A text as a search sees it. Letter for letter as long as it was. */
export function fold(text: string): string {
  const low = text.toLowerCase();
  // The Turkish İ becomes two letters.
  const same =
    low.length === text.length
      ? low
      : [...text].map(l => (l.toLowerCase().length === l.length ? l.toLowerCase() : l)).join('');
  return /[^\0-\x7f]/.test(same) ? same.replace(/[^\0-\x7f]/g, foldLetter) : same;
}

const LETTER = /[\p{L}\p{M}\p{N}]/u;
/** These are written without spaces, so a word may begin anywhere. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const HINDI = /[\u0915-\u0939]/;

/** Whether there's anything in it to look for. A single letter is in every line. */
export function canFind(words: string): boolean {
  const letters = words.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  return letters > 1 || UNSPACED.test(words);
}

/** Every place where some words are, in texts that went through `fold`. They count from the start of a word. */
export function findIn(texts: readonly string[], words: string): Find[] {
  if (!canFind(words)) return [];
  const asked = fold(words).replaceAll(NUKTA, '').trim();
  const parts = asked.split(/[\s-]+/).filter(Boolean);
  if (parts.length === 0) return [];
  const pattern = parts
    .map(part =>
      [...part].map(l => l.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&') + (HINDI.test(l) ? `${NUKTA}?` : '')).join(''),
    )
    .join('[\\s-]+');
  const whole = new RegExp(pattern, 'uy');
  // Looking for plain letters is far quicker than trying the pattern everywhere.
  const first = [...parts[0]];
  const until = first.findIndex(l => HINDI.test(l));
  const start = until < 0 ? parts[0] : first.slice(0, until + 1).join('');
  const anywhere = UNSPACED.test(first[0]);
  const finds: Find[] = [];
  texts.forEach((text, block) => {
    for (let at = text.indexOf(start); at >= 0; at = text.indexOf(start, at + 1)) {
      if (!anywhere && at > 0 && LETTER.test(text[at - 1])) continue;
      whole.lastIndex = at;
      if (!whole.test(text)) continue;
      const to = whole.lastIndex;
      finds.push({ block, from: at, to });
      at = to - 1;
    }
  });
  return finds;
}

const ready = new WeakMap<object, string[]>();

/** The words of a book, ready to be looked through. Worked out once. */
export function wordsToFind(source: readonly Block[] | readonly string[]): string[] {
  let texts = ready.get(source);
  if (!texts) {
    texts = source.map(one => {
      if (typeof one === 'string') return fold(one);
      return one.type === 'text' || one.type === 'heading' ? fold(one.text) : '';
    });
    ready.set(source, texts);
  }
  return texts;
}

/** Letters shown before what was found. They fit in the first line and a half, so it's always in sight. */
const BEFORE = 30;
/** Enough for two lines on a tablet. */
const AFTER = 170;

/** What was found with a little of the text on either side, cut between words. */
export function around(
  text: string,
  { from, to }: Pick<Find, 'from' | 'to'>,
): [before: string, found: string, after: string] {
  const flat = (part: string) => part.replace(/\s+/g, ' ');
  let before = flat(text.slice(Math.max(0, from - BEFORE * 2), from)).trimStart();
  if (before.length > BEFORE || from > BEFORE * 2) {
    const cut = before.slice(-BEFORE);
    before = `…${cut.slice(cut.indexOf(' ') + 1)}`;
  }
  let after = flat(text.slice(to, to + AFTER)).trimEnd();
  if (to + AFTER < text.length) after = `${after.replace(/\s\S*$/, '')}…`;
  return [before, flat(text.slice(from, to)), after];
}

export type FindRow =
  | { type: 'chapter'; key: string; title: string; count: number }
  /** `place` says where it is, in a book without chapters. The one before may be at the `same`. */
  | { type: 'find'; key: string; find: Find; place?: string; same?: boolean }
  | { type: 'more'; key: string; chapter: number; left: number };

/** Shown of each chapter until someone asks for the rest. */
const A_FEW = 3;

const lettersOf = (text: string) => fold(text).replace(/[^\p{L}\p{N}]/gu, '');

/** What was found, under the chapters it's in. Those in `open` are shown whole. */
export function rowsOf(
  finds: readonly Find[],
  texts: readonly string[],
  contents: readonly Contents[],
  open: ReadonlySet<number>,
): FindRow[] {
  const chapters = new Map<number, Find[]>();
  for (const find of finds) {
    const chapter = chapterAt(contents, find.block);
    const others = chapters.get(chapter);
    if (others) others.push(find);
    else chapters.set(chapter, [find]);
  }
  return [...chapters].flatMap(([chapter, here]): FindRow[] => {
    const title = chapter < 0 ? 'The first pages' : chapterName(contents[chapter].title);
    // The chapter's name stands above them already. If it's nowhere else, it's still a place to go to.
    const name = lettersOf(title);
    const inside = here.filter(
      ({ block }) => (texts[block]?.length ?? 0) > 200 || lettersOf(texts[block] ?? '') !== name,
    );
    const all = inside.length > 0 ? inside : here;
    // "1 more" takes as much room as the one it stands for.
    const shown = open.has(chapter) || all.length <= A_FEW + 1 ? all : all.slice(0, A_FEW);
    const rows: FindRow[] = [{ type: 'chapter', key: `c${chapter}`, title, count: all.length }];
    for (const find of shown) rows.push({ type: 'find', key: `${find.block}/${find.from}`, find });
    if (shown.length < all.length) {
      rows.push({ type: 'more', key: `m${chapter}`, chapter, left: all.length - shown.length });
    }
    return rows;
  });
}

/** What was found in a book without chapters: one after another, each with its place. */
export const rowsWithPlaces = (finds: readonly Find[], placeOf: (block: number) => string): FindRow[] =>
  finds.map((find, i) => {
    const place = placeOf(find.block);
    const same = i > 0 && placeOf(finds[i - 1].block) === place;
    return { type: 'find', key: `${find.block}/${find.from}`, find, place, same };
  });
