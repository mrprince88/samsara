import { all, useLive, write } from './db';

/** From one letter of a book up to another, over as many paragraphs as it takes. */
export interface Stretch {
  /** The paragraph it begins in, and how many letters come before it there. */
  block: number;
  from: number;
  /** The paragraph it ends in, and how far into that one it goes. */
  lastBlock: number;
  to: number;
}

/** Something highlighted in a book. */
export interface Highlight extends Stretch {
  /** When it was. No two are the same. */
  id: number;
  fileId: string;
  itemId: string;
  /** The words, with `BREAK` between two paragraphs. */
  quote: string;
  /** What its reader wrote about it, or nothing. */
  note: string;
  /** Which of the four colours. */
  color: number;
  /** Where it is, in words. */
  chapter: string;
}

/** Between paragraphs. In one there can be new lines, as in a poem. */
export const BREAK = '\u2029';

export const ALL_COLUMNS =
  'id, fileId, itemId, block, starts AS "from", lastBlock, ends AS "to", quote, note, color, chapter';

export const highlightsIn = (fileId: string): Highlight[] =>
  all<Highlight>(`SELECT ${ALL_COLUMNS} FROM highlights WHERE fileId = ? ORDER BY block, starts`, [fileId]);

export const useHighlightsIn = (fileId: string): Highlight[] =>
  useLive(['highlights'], () => highlightsIn(fileId), [fileId]);

export const useHighlightCount = (): number =>
  useLive(['highlights'], () => all<{ n: number }>('SELECT COUNT(*) AS n FROM highlights')[0].n, []);

export const keepHighlight = (one: Highlight): void =>
  write(
    'highlights',
    `INSERT OR REPLACE INTO highlights
      (id, fileId, itemId, block, starts, lastBlock, ends, quote, note, color, chapter) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [
      one.id,
      one.fileId,
      one.itemId,
      one.block,
      one.from,
      one.lastBlock,
      one.to,
      one.quote,
      one.note,
      one.color,
      one.chapter,
    ],
  );

export const removeHighlight = (id: number): void => write('highlights', 'DELETE FROM highlights WHERE id = ?', [id]);

let latest = 0;
export const nextId = (): number => (latest = Math.max(latest + 1, Date.now()));

/** Less than 0 if the first place comes before the second. */
const compare = (block: number, letter: number, otherBlock: number, otherLetter: number) =>
  block - otherBlock || letter - otherLetter;

/** Whether two stretches have a letter in common. */
export const overlap = (a: Stretch, b: Stretch): boolean =>
  compare(a.block, a.from, b.lastBlock, b.to) < 0 && compare(b.block, b.from, a.lastBlock, a.to) < 0;

/** Whether all of `inner` is in `outer`. */
export const holds = (outer: Stretch, inner: Stretch): boolean =>
  compare(outer.block, outer.from, inner.block, inner.from) <= 0 &&
  compare(inner.lastBlock, inner.to, outer.lastBlock, outer.to) <= 0;

/** From the beginning of whichever begins first to the end of whichever ends last. */
export function spanning(a: Stretch, b: Stretch): Stretch {
  const first = compare(a.block, a.from, b.block, b.from) <= 0 ? a : b;
  const last = compare(a.lastBlock, a.to, b.lastBlock, b.to) >= 0 ? a : b;
  return { block: first.block, from: first.from, lastBlock: last.lastBlock, to: last.to };
}

/** The words of a stretch. A picture in the middle of it has none. */
export function quoteOf(texts: readonly string[], { block, from, lastBlock, to }: Stretch): string {
  if (block === lastBlock) return texts[block]?.slice(from, to) ?? '';
  const parts = texts.slice(block, lastBlock + 1);
  parts[0] = parts[0]?.slice(from) ?? '';
  parts[parts.length - 1] = parts[parts.length - 1].slice(0, to);
  return parts.filter(part => part.trim()).join(BREAK);
}

/** Which letters of one paragraph are in a stretch. */
export const partIn = (stretch: Stretch, block: number, length: number): [from: number, to: number] => [
  block === stretch.block ? stretch.from : 0,
  block === stretch.lastBlock ? stretch.to : length,
];

/** Paragraphs looked at on either side of where a highlight was. */
const NEAR = 400;
/** And how many more there may be in the middle of one than there were. */
const MORE = 20;

/** Where some words are, as near as possible to where they used to be. */
function findAgain(quote: string, block: number, texts: readonly string[]): Stretch | null {
  const parts = quote.split(BREAK);
  const last = parts[parts.length - 1];
  for (let step = 0; step <= NEAR; step++) {
    for (const at of step === 0 ? [block] : [block + step, block - step]) {
      const from = texts[at]?.indexOf(parts[0]) ?? -1;
      if (from < 0) continue;
      if (parts.length === 1) return { block: at, from, lastBlock: at, to: from + last.length };
      for (let end = at + parts.length - 1; end < at + parts.length + MORE; end++) {
        if (texts[end]?.startsWith(last)) return { block: at, from, lastBlock: end, to: last.length };
      }
    }
  }
  return null;
}

/**
 * Finds the words again if they have moved. The copy that's read online can be cut into paragraphs in another way than
 * the downloaded one, and so can the same copy after an update. One whose words are gone has no `block`: -1. Only in a
 * book that's `whole` is there any telling.
 */
export function settle(highlights: readonly Highlight[], texts: readonly string[], whole = true): Highlight[] {
  return highlights.map(one => {
    if (quoteOf(texts, one) === one.quote) return one;
    const found = findAgain(one.quote, one.block, texts);
    if (found) return { ...one, ...found };
    return whole ? { ...one, block: -1, lastBlock: -1 } : one;
  });
}

/** One highlight as something to send: the words, whose they are, and what was thought of them. */
export function sayHighlight(
  { quote, note }: Pick<Highlight, 'quote' | 'note'>,
  title: string,
  author?: string | null,
): string {
  return [quoted(quote), `${title}${author ? `, ${author}` : ''}`, ...(note ? ['', note] : [])].join('\n');
}

/** All of them, chapter by chapter. */
export function sayHighlights(highlights: readonly Highlight[], title: string, author?: string | null): string {
  const lines = [title, ...(author ? [author] : [])];
  let chapter = '';
  for (const one of highlights) {
    if (one.chapter !== chapter) lines.push('', (chapter = one.chapter));
    lines.push('', quoted(one.quote));
    if (one.note) lines.push(one.note);
  }
  return lines.join('\n');
}

/** The words as they're shown or copied: each paragraph on a line of its own. */
export const plainQuote = (quote: string): string =>
  quote
    .split(BREAK)
    .map(part => part.replace(/\s+/g, ' ').trim())
    .join('\n');

/** What somebody says is in quotation marks already. */
function quoted(quote: string): string {
  const words = plainQuote(quote);
  return /^[“"]/.test(words) ? words : `“${words}”`;
}
