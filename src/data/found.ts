import { bookKey, type Edition } from './library';
import { finder, isOwnComic, otherNames, showOf } from './ours';
import { recordingOf } from './twins';
import { oneSpelling } from './spellings';
import { plainTitle } from './text';
import type { Item, Side } from './types';

/** What was meant comes before what only mentions it: a magazine that once had a story by the author in it. */

const plainName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/[\p{L}\p{M}]+/gu, oneSpelling)
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    .toLowerCase();

const namesOf = (creator: string | null) => (creator ? [creator, ...creator.split(', ')] : []);

/** One of the comics that were chosen for the app, with several issues in it. */
export const isOwnSeries = ({ itemId, issues }: Item) => issues !== undefined && isOwnComic(itemId);

/** 0 for what goes by exactly this name, 1 if it's in its title or its author's name, and 2 for what's only filed under it. */
export type Closeness = 0 | 1 | 2;

/** What goes by exactly this name is only what's meant if people open it. There's a book called "Plato", by nobody he knew. */
const WELL_KNOWN = 25;
/** With fewer books than this, it's hardly a writer. */
const A_WRITER = 3;

export const namesOfItem = (item: Item) => [item.title, ...otherNames(item.itemId)];

/**
 * Tells how close each of these is to what was typed. Each list is one kind, the most opened first. If a whole name was
 * typed, that person's books are meant, and not those about them.
 */
export function closenessTo(term: string, lists: readonly (readonly Item[])[]): (item: Item) => Closeness {
  const name = plainName(term);
  const title = plainTitle(term);
  const has = finder(term);
  const isNamed = (item: Item) => has([...namesOfItem(item), item.creator ?? ''].join(' '));
  const isBy = (item: Item) => namesOf(item.creator).some(creator => plainName(creator) === name);
  // "Batman" is the series, and not something else that's called that.
  const startsSeries = (item: Item) =>
    title !== '' &&
    isOwnSeries(item) &&
    plainTitle(item.title.replace(/^(?:the )?adventures of /i, '')).startsWith(title);
  // One word may be all there is to a name, as with Plato and प्रेमचंद. But only books say so: a radio show is by itself.
  const by = lists.flat().filter(item => isBy(item) && (/\S\s+\S/.test(term) || item.mediaType !== 'audio'));
  const isPerson = by.length >= A_WRITER;
  // "Tolstoy" is a book too, but whoever types that means his.
  const isSurname = (item: Item) =>
    namesOf(item.creator).some(creator => plainName(creator.split(' ').slice(1).pop() ?? '') === name);
  const isWriter = !isPerson && lists.flat().filter(isSurname).length >= A_WRITER;
  const isIt = (item: Item) =>
    startsSeries(item) ||
    (isPerson ? isBy(item) : !isWriter && title !== '' && namesOfItem(item).some(other => plainTitle(other) === title));
  const meant = new Set(
    lists.flatMap(items => (isPerson ? items : items.filter(isNamed).slice(0, WELL_KNOWN)).filter(isIt)),
  );
  return item => (meant.has(item) ? 0 : isNamed(item) ? 1 : 2);
}

/**
 * The closest first, and otherwise in the order they came in. After the book that was meant come others by the same author:
 * whoever looks for "Dracula" is nearer to "Dracula's Guest" than to a film magazine.
 */
export function closestFirst(items: readonly Item[], closeness: (item: Item) => Closeness): Item[] {
  const groups: Record<Closeness, Item[]> = { 0: [], 1: [], 2: [] };
  for (const item of items) groups[closeness(item)].push(item);
  const writer = surnameOf(groups[0][0]);
  const isTheirs = (item: Item) => writer !== '' && surnameOf(item) === writer;
  const others = groups[1].filter(item => !isTheirs(item));
  return [
    ...groups[0],
    ...groups[1].filter(isTheirs),
    ...others.filter(item => !isPaper(item)),
    ...others.filter(isPaper),
    ...groups[2],
  ];
}

/** A magazine, a yearbook or a run of either, which has a word or a year in its name that somebody's book has too. */
const PAPER =
  /(?<![a-z])(?:magazines?|callbook|yearbook|catalogu?e|newsletter|all numbers)(?![a-z])|(?:19|20)\d\d ?[-–] ?(?:19|20)?\d\d|(?<![a-z])(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)[a-z]* (?:\d\d?,? )?(?:19|20)\d\d/i;
const isPaper = ({ title, mediaType }: Item) => mediaType !== 'audio' && PAPER.test(title);

/** "Doyle", of Arthur Conan as of Sir Arthur Conan. */
function surnameOf(item?: Item): string {
  const [first = ''] = (item?.creator ?? '').split(', ');
  return /\S\s+\S/.test(first) ? plainName(first.slice(first.lastIndexOf(' ') + 1)) : '';
}

/** "Batman Comics 12" says what it is. "A Comic History of England" is a book. */
const SAYS_COMICS = /(?<![a-z])(?:comics|graphic novels?|manga|manhwa)(?![a-z])|कॉमिक/i;
export const isComicItem = ({ itemId, title, issues }: Item) =>
  isOwnComic(itemId) || issues !== undefined || SAYS_COMICS.test(title);

/** "Orwell George" is who George Orwell is. With the same title, it's enough if one of them doesn't say. */
function areByOne(one: Item, other: Item): boolean {
  if (isOwnComic(one.itemId) || !one.creator || !other.creator) return !isOwnComic(one.itemId);
  const names = new Set(one.creator.split(/[\s,]+/).map(plainName));
  return other.creator.split(/[\s,]+/).some(name => name.length > 3 && names.has(plainName(name)));
}

/** What people add to the name of a book they put up as a recording. */
const ADDED = new Set(
  'a audio audiobook audiobooks book by complete edition english free full hd in mp3 the unabridged'.split(' '),
);
const wordsOf = (words: string) =>
  words
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .map(plainName)
    .filter(Boolean);

/**
 * "01 Atomic Habits By James Clear Full Audiobook" is that book: after its name there's only its author and what it is.
 * `authors` are all that are given for the book, as not every edition says.
 */
function isReadingOf(text: Item, recording: Item, authors: string): boolean {
  const name = wordsOf(text.title);
  const words = wordsOf(recording.title.replace(/\[[^\]]*\]/g, ' '));
  if (/^\d+$/.test(words[0]) && words[0] !== name[0]) words.shift();
  if (name.length === 0 || !name.every((word, i) => words[i] === word)) return false;
  // Whoever put it up may have written the book's name twice.
  const more = words.slice(name.length).filter(word => !ADDED.has(word) && !name.includes(word));
  const known = new Set(wordsOf(authors));
  return more.length > 0 ? more.every(word => known.has(word)) : areByOne(text, recording);
}

const isHindi = ({ title, creator }: Item) => /(?<![a-z])hindi(?![a-z])|[\u0900-\u097f]/i.test(`${title} ${creator}`);

/** A radio show has the name of a book at times, but nobody reads it there. */
const isRadio = ({ itemId }: Item) => showOf(itemId)?.collection === 'radio';

/** Whether a text and a recording are of the same book. */
const areOne = (text: Edition, recording: Edition, authors: string) =>
  (!isRadio(recording.item) &&
    (bookKey(text.item) === bookKey(recording.item) ||
      (plainTitle(text.item.title) === plainTitle(recording.item.title) && areByOne(text.item, recording.item)) ||
      isReadingOf(text.item, recording.item, authors))) ||
  [text.item, ...text.others].some(({ itemId }) => {
    const read = recordingOf(itemId);
    return read !== undefined && [recording.item, ...recording.others].some(other => other.itemId === read);
  });

/** One book, to read or to listen to, or both. */
export interface Best {
  read?: Item;
  listen?: Item;
}

/** What someone was most likely after. Of two that are as close, the one of the side they came from. */
export function bestOf(
  read: readonly Edition[],
  listen: readonly Edition[],
  closeness: (item: Item) => Closeness,
  side: Side,
): Best | null {
  const [text] = read;
  const [recording] = listen;
  if (!text || !recording) return text || recording ? { read: text?.item, listen: recording?.item } : null;
  const authorsOf = ({ item }: Edition) =>
    [...read, ...listen]
      .filter(other => plainTitle(other.item.title) === plainTitle(item.title))
      .map(other => other.item.creator)
      .join(' ');
  /** The same book, in the same language if there is one. */
  const among = (others: readonly Edition[], one: Edition, isSame: (other: Edition) => boolean) => {
    const same = others.filter(isSame);
    return (same.find(({ item }) => isHindi(item) === isHindi(one.item)) ?? same[0])?.item;
  };
  const nearer = closeness(text.item) - closeness(recording.item);
  if (nearer < 0 || (nearer === 0 && side === 'read')) {
    const authors = authorsOf(text);
    return { read: text.item, listen: among(listen, text, other => areOne(text, other, authors)) };
  }
  return { read: among(read, recording, other => areOne(other, recording, authorsOf(other))), listen: recording.item };
}
