import { findArticles, type Article } from './articles';
import { bookKey, booksWith } from './library';
import { subjects } from './chosen';
import { isComicItem, namesOfItem } from './found';
import { booksNamed, finder, showsNamed, type Collection } from './ours';
import { recordingOf, textOf } from './twins';
import type { HomePart } from '../nav/types';
import type { Item, LookupField, Side } from './types';
import { sideOf } from './mappers';

/** A book to go straight to, and what there is of it. */
export interface Suggestion {
  key: string;
  title: string;
  creator: string | null;
  read?: Item;
  listen?: Item;
}

/** A part of the app, one of its own shelves, or a kind of book. */
export type Place =
  | { type: 'part'; part: HomePart }
  | { type: 'shelf'; shelf: Collection }
  | { type: 'subject'; name: string };

export interface Suggestions {
  places: Place[];
  /** Whose name it may be. */
  writer: string | null;
  books: Suggestion[];
  articles: Article[];
}

/** How many of each fit above a keyboard, or a little below its edge. */
const MOST_PLACES = 2;
const MOST_KNOWN = 6;
const MOST_ARTICLES = 2;
/** How many the phone looks at. The most fetched are the first of them. */
const LOOKED_AT = 120;
/** With fewer books than this it's hardly someone's name. */
const A_WRITER = 2;

/** Editions and recordings of a book become one suggestion. The first of each side is the one that opens. */
export function asSuggestions(items: readonly Item[], before: readonly Suggestion[] = []): Suggestion[] {
  const all = before.map(one => ({ ...one }));
  const byKey = new Map(all.map(one => [one.key, one]));
  const byId = new Map<string, Suggestion>();
  const file = (one: Suggestion, item: Item) => {
    const side = sideOf(item.mediaType);
    one[side] ??= item;
    byId.set(item.itemId, one);
  };
  for (const one of all) for (const item of [one.read, one.listen]) if (item) byId.set(item.itemId, one);
  for (const item of items) {
    const key = bookKey(item);
    const twin = recordingOf(item.itemId) ?? textOf(item.itemId);
    let one = byKey.get(key) ?? (twin === undefined ? undefined : byId.get(twin));
    if (!one) {
      one = { key, title: item.title, creator: item.creator };
      byKey.set(key, one);
      all.push(one);
    }
    file(one, item);
  }
  return all;
}

/** "The Time Machine" begins with "time" for whoever looks for it. */
const bare = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/^(?:the|a|an) (?=.)/, '');

/** The one among these authors whose name is being typed. A first name alone is as likely to be a title. */
function writerNamed(term: string, items: readonly Item[]): string | null {
  const has = finder(term);
  const start = bare(term);
  const isMeant = (name: string) =>
    has(name) && (/\S\s+\S/.test(term) || bare(name.slice(name.lastIndexOf(' ') + 1)).startsWith(start));
  const times = new Map<string, number>();
  for (const { creator } of items)
    for (const name of new Set((creator ?? '').split(', ')))
      if (isMeant(name)) times.set(name, (times.get(name) ?? 0) + 1);
  const [most] = [...times].sort((a, b) => b[1] - a[1]);
  return most && most[1] >= A_WRITER ? most[0] : null;
}

/**
 * What goes by the name that's typed so far, and then what's best known. What begins with it may be somewhat less so: for
 * "sherlock", the Adventures come before "Sherlock Holmes at the North Pole", by nobody.
 */
function nearestFirst(typed: string, items: readonly Item[], writer: string | null = null): Item[] {
  const start = bare(typed);
  const places = items.map((item, i) => {
    const names = namesOfItem(item).map(bare);
    // Of a comic, or a book that's known as one, there's nearly always also the book.
    const isComic = isComicItem(item);
    if (names.includes(start) && !isComic) return { item, place: -1 };
    const isTheirs = writer !== null && (item.creator ?? '').split(', ').includes(writer);
    const begins = isTheirs || names.some(name => name.startsWith(start));
    return { item, place: (begins ? i / 4 : i) + (isComic ? 2 : 0) };
  });
  return places.sort((a, b) => a.place - b.place).map(({ item }) => item);
}

/** The parts of the app, by whatever someone may call them. */
const PARTS: readonly [part: HomePart, names: string][] = [
  ['Comics', 'comics comic books manga कॉमिक्स'],
  ['Articles', 'articles essays'],
  ['Audiobooks', 'audiobooks'],
  ['Radio', 'old radio shows drama'],
  ['Podcasts', 'podcasts'],
  ['Films', 'films movies cinema'],
  ['Shows', 'tv shows series anime'],
  ['Documentaries', 'documentaries'],
  ['Talks', 'talks lectures video essays'],
];

/** The shelves the app put together itself. */
const SHELVES: readonly [shelf: Collection, names: string][] = [
  ['hindiBooks', 'hindi books हिंदी किताबें'],
  ['hindi', 'hindi audiobooks stories हिंदी कहानियाँ'],
];

function placesNamed(term: string): Place[] {
  const has = finder(term);
  return [
    ...PARTS.filter(([, names]) => has(names)).map(([part]): Place => ({ type: 'part', part })),
    ...SHELVES.filter(([, names]) => has(names)).map(([shelf]): Place => ({ type: 'shelf', shelf })),
    ...subjects()
      .filter(has)
      .map((name): Place => ({ type: 'subject', name })),
  ].slice(0, MOST_PLACES);
}

/** How many of the archive's own go before what the app has by the same author, in Hindi. */
const BEFORE_OWN = 4;

/** Puts the app's own among what was found, as the archive has some of them under names nobody would type. */
export function withOwn(term: string, by: 'any' | LookupField, side: Side, items: readonly Item[]): Item[] {
  if (by === 'subject') return [...items];
  const found = new Set(items.map(item => item.itemId));
  const isMissing = ({ itemId }: Item) => !found.has(itemId);
  if (side === 'listen') return [...showsNamed(term).filter(isMissing), ...items];
  const byTitle = by === 'author' ? [] : booksNamed(term, 'title').filter(isMissing);
  const byAuthor = booksNamed(term, by).filter(item => isMissing(item) && !byTitle.includes(item));
  return [...byTitle, ...items.slice(0, BEFORE_OWN), ...byAuthor, ...items.slice(BEFORE_OWN)];
}

/** What the phone already knows of what a search will find, for as long as the archive takes, or can't be reached. */
export function knownFor(term: string, by: 'any' | LookupField, hideAdult: boolean): Record<Side, Item[]> {
  const has = finder(term, true);
  const words = term.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const known = booksWith(words, hideAdult, LOOKED_AT).filter(({ title, creator }) =>
    has(`${by === 'author' ? '' : title} ${by === 'title' ? '' : creator ?? ''}`),
  );
  const on = (side: Side) =>
    withOwn(
      term,
      by,
      side,
      known.filter(({ mediaType }) => sideOf(mediaType) === side),
    );
  return { read: on('read'), listen: on('listen') };
}

/** What the phone can say at once: its own lists, and every book it has come across. */
export function suggestKnown(typed: string, hideAdult: boolean, limit = MOST_KNOWN): Suggestions {
  const has = finder(typed);
  const words = typed.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const own = [...booksNamed(typed), ...showsNamed(typed)];
  const ids = new Set(own.map(({ itemId }) => itemId));
  const known = booksWith(words, hideAdult, LOOKED_AT).filter(
    ({ itemId, title, creator }) => !ids.has(itemId) && has(`${title} ${creator ?? ''}`),
  );
  const writer = writerNamed(typed, [...known, ...own]);
  return {
    places: placesNamed(typed),
    writer,
    books: asSuggestions(nearestFirst(typed, [...own, ...known], writer)).slice(0, limit),
    articles: findArticles(typed).slice(0, MOST_ARTICLES),
  };
}

/** Puts what the archive has under what the phone knew, which stays as it is. */
export const withArchive = (typed: string, known: readonly Suggestion[], items: readonly Item[]) =>
  asSuggestions(nearestFirst(typed, items), known);

/** What a suggestion opens for someone who came from this side. */
export const openedBy = (one: Suggestion, side: Side): Item => (one[side] ?? one.read ?? one.listen)!;
