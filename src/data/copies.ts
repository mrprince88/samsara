import { searchPage } from './archive';
import { storeItems } from './library';
import type { Copies, Entry } from './lists';
import { copiesQuery } from './query';
import { oneSpelling } from './spellings';
import { plainTitle } from './text';
import type { ItemRecord } from './types';

/** Finds the archive's free copies of books on the curated lists. Both the title and the author have to be the same. */

type Book = Pick<Entry, 'id' | 'title' | 'creator'>;

/** As many as the archive can look for in one question without taking longer. */
export const AT_ONCE = 8;
/** All editions of eight books. */
const ENOUGH = 300;

const plainName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);

/** What the first author is called last: "sherwin" isn't asked for in "Kai Bird and Martin J. Sherwin". */
export function surnameIn(creator: string): string {
  const [first] = creator.replace(/\([^)]*\)/g, '').split(/[,;&]| and /);
  const words = plainName(first).filter(word => !/^(?:jr|sr|ii|iii|iv)$/.test(word));
  return words[words.length - 1] ?? '';
}

/** A title without what comes after a colon or a dash, which one edition has and the next doesn't. */
export const mainTitle = (title: string) => title.split(/\s*(?:[:;/([]| [-–—] )/)[0].trim() || title;

const titlesOf = (title: string) =>
  new Set([plainTitle(title), plainTitle(mainTitle(title))].map(unaccented).filter(Boolean));
const unaccented = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const isCopyOf = (book: Book, item: ItemRecord): boolean => {
  const surname = oneSpelling(surnameIn(book.creator ?? ''));
  if (!surname || !plainName(item.creator ?? '').some(word => oneSpelling(word) === surname)) return false;
  const titles = titlesOf(item.title);
  return [...titlesOf(book.title)].some(title => titles.has(title));
};

/** The ids of scanned volumes end in which one it is, as in "countofmontecris01duma". A single book has 00 there. */
const IS_VOLUME = /(?:0[1-9]|1\d)[a-z]{4}(?:_\d+)?$/;
const IS_PART = /\b(?:vol(?:ume)?|part|book)\b\.? ?(?:\d|[ivx]+\b)/i;
/** What goes by a book's name and isn't the book. */
const IS_OTHER =
  /comic|graphic|summary|study ?guide|notes|screenplay|script|companion|workbook|official|selections|abridged|excerpt/i;

/**
 * The best copy comes first: a whole book before a part of it, one that's called the same before one with more to its name,
 * which may be the next book in a series, and then the one that's opened most.
 */
function best(book: Book, items: readonly ItemRecord[]): ItemRecord | undefined {
  const wanted = unaccented(plainTitle(book.title));
  const worth = (item: ItemRecord) => {
    const isWhole = !IS_VOLUME.test(item.itemId) && !IS_PART.test(item.title);
    return (isWhole ? 2 : 0) + (unaccented(plainTitle(item.title)) === wanted ? 1 : 0);
  };
  return items
    .filter(item => !IS_OTHER.test(`${item.itemId} ${item.title}`))
    .sort((a, b) => worth(b) - worth(a) || b.downloads - a.downloads)[0];
}

/** What there is of each of these books. */
export async function findCopies(books: readonly Book[], signal?: AbortSignal): Promise<Map<string, Copies>> {
  const query = copiesQuery(
    books.flatMap(({ title, creator }) => ({ title: mainTitle(title), author: surnameIn(creator ?? '') })),
  );
  const { items } = query ? await searchPage(query, signal, ENOUGH) : { items: [] };
  const found = new Map<string, Copies>();
  const chosen: ItemRecord[] = [];
  for (const book of books) {
    const copies = items.filter(item => isCopyOf(book, item));
    const read = best(
      book,
      copies.filter(({ mediaType }) => mediaType === 'texts'),
    );
    const listen = best(
      book,
      copies.filter(({ mediaType }) => mediaType === 'audio'),
    );
    chosen.push(...[read, listen].filter(item => item !== undefined));
    found.set(book.id, { read: read?.itemId ?? null, listen: listen?.itemId ?? null });
  }
  await storeItems(chosen);
  return found;
}
