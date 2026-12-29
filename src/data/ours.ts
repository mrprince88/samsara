import { drawnCover, type Motif } from '../theme/jackets';
import type { Item } from './types';

/** What the app put together itself: old radio shows, pages of Hindi recordings, and Hindi books. */
export type Collection = 'radio' | 'hindi' | 'hindiBooks';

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
  ours = { radio, hindi, hindiBooks, shows, items };
  return ours;
}

export const showsIn = (collection: Show['collection']): readonly Show[] => all()[collection];
export const hindiBooks = (): readonly OwnBook[] => all().hindiBooks;

/** The Hindi books that were chosen for the app, the best known first. */
export const ownHindiBooks = (): Item[] => all().hindiBooks.map(book => all().items.get(book.identifier)!);

export const showOf = (itemId: string): Show | undefined => all().shows.get(itemId);

/** Under the archive's own name a show is "OTRR Suspense Singles", and most Hindi books are in English letters. */
export function dressed<T extends Item>(item: T): T {
  const own = all().items.get(item.itemId);
  return own ? { ...item, title: own.title, creator: own.creator, coverArt: own.coverArt } : item;
}

/**
 * The words of a name as they're compared, without what one writes and another doesn't: ग़बन and गबन, चन्द्रकान्ता and
 * चंद्रकांता, Godaan and Godan.
 */
const wordsIn = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .replace(/\u093c/g, '')
    .replace(/\u0901|[ङञणनम]\u094d(?=[क-ह])/g, '\u0902')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/w/g, 'v')
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

const TOO_COMMON = new Set(wordsIn('the and old for show shows stories theatre theater'));

/** Whether a name has every word that was typed, or a word that begins with it. */
function finder(term: string): (name: string) => boolean {
  const typed = wordsIn(term).filter(word => !TOO_COMMON.has(word));
  if (typed.join('').length < 3) return () => false;
  return name => {
    const words = wordsIn(name);
    return typed.every(word => words.some(part => part.startsWith(word)));
  };
}

/** The shows with these words in their name. "radio" finds all that were on it. */
export function showsNamed(term: string): Item[] {
  const has = finder(term);
  return [...all().shows.values()]
    .filter(({ title, hindi = '', collection }) => has(`${title} ${hindi} ${collection}`))
    .map(({ item }) => item);
}

/** The Hindi books with these words in their title or their author's name, in Hindi letters or in English ones. */
export function hindiBooksNamed(term: string, by: 'any' | 'title' | 'author' = 'any'): Item[] {
  const has = finder(term);
  return all()
    .hindiBooks.filter(({ title, latin, creator, author }) => {
      const called = by === 'author' ? '' : `${title} ${latin}`;
      return has(by === 'title' ? called : `${called} ${creator} ${author}`);
    })
    .map(book => all().items.get(book.identifier)!);
}
