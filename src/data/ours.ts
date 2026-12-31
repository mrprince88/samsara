import { oneSpelling } from './spellings';
import { drawnCover, type Motif } from '../theme/jackets';
import type { Item } from './types';

/** What the app put together itself: old radio shows, pages of Hindi recordings, Hindi books, and comics. */
export type Collection = 'radio' | 'hindi' | 'hindiBooks' | 'comics';

/** Written by scripts/home/radio.mjs and hindi.mjs. */
interface Written {
  id: string;
  title: string;
  /** What's written on the cover. */
  hindi?: string;
  kind: string;
  /** Its colours and shape: "4 rings". */
  cover: string;
  note?: string;
  line: string;
  about: string;
  /** Who shared it, and on what terms, where the archive says. */
  by: string | null;
  licence: string | null;
  parts: number;
  seconds: number;
  years: [first: number, last: number] | null;
  /** Its recordings are items of their own at the archive, which has no page like this one. */
  gathered?: boolean;
}

/** A radio show, or a writer whose stories were recorded one at a time. The list of what's in it comes with the app. */
export interface Show extends Written {
  collection: 'radio' | 'hindi';
  item: Item;
}

/** As archive.org lists it, under the name and author the app gives it. */
export interface OwnBook extends Record<string, unknown> {
  identifier: string;
  title: string;
  /** The title in English letters, and the author in Hindi ones. */
  latin: string;
  creator: string;
  author: string;
  cover: string;
}

/** Written by scripts/home/comics.mjs. */
export interface OwnComic extends Record<string, unknown> {
  identifier: string;
  title: string;
  /** What else it may be looked for by: its name in the other letters. */
  also?: string;
  creator?: string;
  language: 'hin' | 'eng';
  /** Of a book, or about a person. Whoever types that name mostly means the book. */
  book?: true;
  /** It's a manga, and what each part of it is. */
  manga?: Item['part'];
  /** What the names of its parts begin with, if there's more in the upload: the same from another scanner, or fan comics. */
  only?: string;
  /** How many are in it, if it's a series. */
  issues?: number;
  /** The issue and page that show best what it is. "bare" if the archive doesn't find that page by its number. */
  cover?: [set: string, page: number, bare?: 'bare'];
}

function coverOfComic({ identifier, cover }: OwnComic): string {
  if (!cover) return `https://archive.org/services/img/${identifier}`;
  const [set, page, bare] = cover;
  const at = `https://archive.org/download/${identifier}/${set.split('/').map(encodeURIComponent).join('/')}`;
  if (!bare) return `${at}/page/n${page}_w400.jpg`;
  const own = set.slice(set.lastIndexOf('/') + 1);
  const name = encodeURIComponent(`${own}_jp2/${own}_${String(page).padStart(4, '0')}.jp2`);
  return `${at}_jp2.zip/${name}&ext=jpg`;
}

const coverOf = (cover: string, words: string) => {
  const [colours, motif] = cover.split(' ');
  return drawnCover(Number(colours), motif as Motif, words);
};

const toShow =
  (collection: Show['collection']) =>
  (show: Written): Show => ({
    ...show,
    collection,
    item: {
      itemId: show.id,
      title: show.title,
      creator: show.note ?? `${show.parts.toLocaleString('en')} episodes`,
      mediaType: 'audio',
      coverArt: coverOf(show.cover, show.hindi ?? show.title),
    },
  });

interface Ours {
  radio: Show[];
  hindi: Show[];
  hindiBooks: OwnBook[];
  comics: OwnComic[];
  shows: Map<string, Show>;
  items: Map<string, Item>;
}

let ours: Ours | null = null;

function all(): Ours {
  if (ours) return ours;
  const radio = (require('./radio.json') as Written[]).map(toShow('radio'));
  const hindi = (require('./hindi.json') as Written[]).map(toShow('hindi'));
  const hindiBooks = require('./hindiBooks.json') as OwnBook[];
  const shows = new Map([...radio, ...hindi].map(show => [show.id, show]));
  const items = new Map([...shows].map(([id, { item }]) => [id, item]));
  for (const { identifier, title, creator, cover } of hindiBooks)
    items.set(identifier, {
      itemId: identifier,
      title,
      creator,
      mediaType: 'texts',
      coverArt: coverOf(cover, title),
    });
  const comics = require('./comics.json') as OwnComic[];
  for (const comic of comics)
    items.set(comic.identifier, {
      itemId: comic.identifier,
      title: comic.title,
      creator: comic.creator ?? null,
      mediaType: 'texts',
      coverArt: coverOfComic(comic),
      issues: comic.issues,
      part: comic.manga,
    });
  ours = { radio, hindi, hindiBooks, comics, shows, items };
  return ours;
}

export const showsIn = (collection: Show['collection']): readonly Show[] => all()[collection];
export const hindiBooks = (): readonly OwnBook[] => all().hindiBooks;

/** The Hindi books that were chosen for the app, the best known first. */
export const ownHindiBooks = (): Item[] => all().hindiBooks.map(book => all().items.get(book.identifier)!);

export const comics = (): readonly OwnComic[] => all().comics;

/** The comics that were chosen for the app, in one language or in both. */
export const ownComics = (language?: OwnComic['language']): Item[] =>
  itemsOf(comic => !language || comic.language === language);

/** The manga among them. They're all in English. */
export const ownManga = (): Item[] => itemsOf(comic => comic.manga !== undefined);

const itemsOf = (which: (comic: OwnComic) => boolean): Item[] =>
  all()
    .comics.filter(which)
    .map(comic => all().items.get(comic.identifier)!);

/** Whatever else one of the app's own goes by: गोदान is also "Godan". */
export function otherNames(itemId: string): string[] {
  const { shows, hindiBooks: books, comics: series } = all();
  const names = [
    shows.get(itemId)?.hindi,
    books.find(book => book.identifier === itemId)?.latin,
    series.find(comic => comic.identifier === itemId)?.also,
  ];
  return names.flatMap(name => name ?? []);
}

export const isComicOfBook = (itemId: string) => all().comics.some(comic => comic.identifier === itemId && comic.book);

/** How many issues are in one of the app's own comics, if it's a series. */
export const issuesOf = (itemId: string) => all().items.get(itemId)?.issues;

const ownComic = (itemId: string) => all().comics.find(comic => comic.identifier === itemId);

export const isOwnComic = (itemId: string) => ownComic(itemId) !== undefined;

/** Of all the sets of pages in an upload, those that make up the series. */
export function setsOf(itemId: string, sets: readonly string[]): readonly string[] {
  const only = ownComic(itemId)?.only;
  return only ? sets.filter(set => set.startsWith(only)) : sets;
}

export const showOf = (itemId: string): Show | undefined => all().shows.get(itemId);

/** Under the archive's own name a show is "OTRR Suspense Singles", and most Hindi books are in English letters. */
export function dressed<T extends Item>(item: T): T {
  const own = all().items.get(item.itemId);
  if (!own) return item;
  const { title, creator, coverArt, issues, part } = own;
  return { ...item, title, creator, coverArt, ...(issues ? { issues, part } : {}) };
}

/**
 * The words of a name as they're compared, without what one writes and another doesn't: ग़बन and गबन, चन्द्रकान्ता and
 * चंद्रकांता, Godaan and Godan, Brontë and Bronte.
 */
const wordsIn = (text: string, alike = false) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .replace(/[a-z]{4,}/g, word => (alike ? oneSpelling(word) : word))
    .replace(/\u093c/g, '')
    .replace(/\u0901|[ङञणनम]\u094d(?=[क-ह])/g, '\u0902')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/w/g, 'v')
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

const TOO_COMMON = new Set(wordsIn('the and old for show shows stories theatre theater'));

/** Whether a name has every word that was typed, or a word that begins with it, unless `whole`. */
export function finder(term: string, whole = false): (name: string) => boolean {
  const typed = wordsIn(term);
  const meant = wordsIn(term, true);
  const ways = typed.map((word, i) => [word, meant[i]]).filter(([word]) => !TOO_COMMON.has(word));
  if (ways.map(([word]) => word).join('').length < 3) return () => false;
  return name => {
    const words = [...wordsIn(name), ...wordsIn(name, true)];
    return ways.every(way => words.some(part => way.some(word => (whole ? part === word : part.startsWith(word)))));
  };
}

/** The shows with these words in their name. "radio" finds all that were on it. */
export function showsNamed(term: string): Item[] {
  const has = finder(term);
  return [...all().shows.values()]
    .filter(({ title, hindi = '', collection }) => has(`${title} ${hindi} ${collection}`))
    .map(({ item }) => item);
}

/** The app's Hindi books and comics with these words in their title or their author's name, in Hindi letters or English ones. */
export function booksNamed(term: string, by: 'any' | 'title' | 'author' = 'any'): Item[] {
  const has = finder(term);
  const names = [
    ...all().hindiBooks.map(({ identifier, title, latin, creator, author }) => ({
      identifier,
      called: `${title} ${latin}`,
      made: `${creator} ${author}`,
    })),
    ...all().comics.map(({ identifier, title, also = '', creator = '' }) => ({
      identifier,
      called: `${title} ${also}`,
      made: creator,
    })),
  ];
  return names
    .filter(({ called, made }) => has(`${by === 'author' ? '' : called} ${by === 'title' ? '' : made}`))
    .map(({ identifier }) => all().items.get(identifier)!);
}
