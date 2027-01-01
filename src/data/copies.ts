import { searchPage } from './archive';
import { storeItems } from './library';
import type { Copies, Entry } from './lists';
import { comicCopiesQuery, copiesQuery } from './query';
import { oneSpelling } from './spellings';
import { plainTitle } from './text';
import type { ItemRecord } from './types';

/** Finds the archive's free copies of books on the curated lists. Both the title and the author have to be the same. */

type Book = Pick<Entry, 'id' | 'title' | 'creator' | 'kind'>;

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
export async function findCopies(wanted: readonly Book[], signal?: AbortSignal): Promise<Map<string, Copies>> {
  const books = wanted.filter(({ kind }) => kind === 'book');
  const comics = wanted.filter(({ kind }) => kind !== 'book');
  return new Map([
    ...(books.length > 0 ? await findBooks(books, signal) : []),
    ...(comics.length > 0 ? await findComics(comics, signal) : []),
  ]);
}

async function findBooks(books: readonly Book[], signal?: AbortSignal): Promise<Map<string, Copies>> {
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

/* ---- Comics ---- */

/** What a scan of a comic may have in its name beside the title. Anything else makes it another comic, or a translation. */
const BESIDE_TITLE = new Set(
  (
    'the a an and of by batman dc marvel vertigo comic comics graphic novel novels manga book books master deluxe edition ' +
    'complete collection collected collector absolute digital official full hd english eng vol volume volumes issue issues ' +
    'series set hq cbr cbz pdf'
  ).split(' '),
);
/** With one of these in its name, or in its address at the archive, it can only be the comic. */
const SAYS_COMIC = /(?:^|[^a-z])(?:comics?|graphic|manga|vertigo|master edition)(?:[^a-z]|$)/i;
const IS_NO_COMIC = /script|screenplay|annotat|rpg|soundtrack|artbook|art of|magazine|review|podcast|cover/i;

const wordsIn = (text: string): string[] =>
  unaccented(text)
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** Every word of the title is in its name, and nothing that would make it something else. */
function isComic(comic: Book, item: ItemRecord): boolean {
  if (IS_NO_COMIC.test(item.title)) return false;
  if (item.language && !/^en/i.test(item.language)) return false;
  const title = wordsIn(comic.title);
  const makers = wordsIn(comic.creator ?? '');
  const name = wordsIn(item.title);
  const telling = title.filter(word => !BESIDE_TITLE.has(word));
  const needed = telling.length > 0 ? telling : title;
  if (!needed.every(word => name.includes(word))) return false;
  const rest = name.filter(word => !title.includes(word));
  if (!rest.every(word => BESIDE_TITLE.has(word) || makers.includes(word) || /^\d+$/.test(word))) return false;
  const surname = oneSpelling(surnameIn(comic.creator ?? ''));
  const isBy =
    Boolean(surname) && plainName(`${item.creator ?? ''} ${item.title}`).some(w => oneSpelling(w) === surname);
  // Somebody else's name on it means that it's another one with the same title.
  if (isBy) return true;
  return title.filter(word => !/^(?:the|an?|and|of)$/.test(word)).length > 1
    ? !surname || !item.creator
    : SAYS_COMIC.test(`${item.itemId} ${item.title}`);
}

/** The whole comic comes before one volume of it, and then the one that's opened most. */
function bestComic(items: readonly ItemRecord[]): ItemRecord | undefined {
  const isWhole = (item: ItemRecord) => !/\b(?:vol(?:ume)?|issue|part)s?\b\.? ?\d|#\d/i.test(item.title);
  return [...items].sort((a, b) => Number(isWhole(b)) - Number(isWhole(a)) || b.downloads - a.downloads)[0];
}

async function findComics(comics: readonly Book[], signal?: AbortSignal): Promise<Map<string, Copies>> {
  const query = comicCopiesQuery(comics.map(({ title, creator }) => ({ title, author: surnameIn(creator ?? '') })));
  const { items } = query ? await searchPage(query, signal, ENOUGH) : { items: [] };
  const found = new Map<string, Copies>();
  const chosen: ItemRecord[] = [];
  for (const comic of comics) {
    const read = bestComic(items.filter(item => item.mediaType === 'texts' && isComic(comic, item)));
    if (read) chosen.push(read);
    found.set(comic.id, { read: read?.itemId ?? null, listen: null });
  }
  await storeItems(chosen);
  return found;
}
