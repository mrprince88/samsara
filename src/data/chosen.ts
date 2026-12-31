import { headline } from './text';
import { oncePerTitle } from './library';
import { mapSearchDoc } from './mappers';
import type { Item, Side } from './types';

/** Written by scripts/home/genres.mjs. */
interface GenreList extends Record<Side, Record<string, string[]>> {
  /** As archive.org lists them. */
  books: Record<string, unknown>[];
}

const chosen = new Map<string, Item[]>();
let docs: Map<unknown, Record<string, unknown>> | null = null;

/** Not at the top of the file: it's long, and most starts have no use for it. */
const list = () => require('./genres.json') as GenreList;

/** Every book in the lists, for the phone to know them by length and by author. */
export const genreBooks = () => list().books;

/** Every kind of book that has a list. */
export const subjects = () => Object.keys(list().read);

export const isKindOfBook = (term: string) => Object.hasOwn(list().read, headline(term.toLowerCase()));

/** The books that were chosen for a subject, the best-loved first. The same list each time. */
export function chosenOn(subject: string, side: Side): Item[] {
  const key = `${side}/${subject}`;
  let books = chosen.get(key);
  if (!books) {
    docs ??= new Map(list().books.map(doc => [doc.identifier, doc]));
    const ids = Object.hasOwn(list()[side], subject) ? list()[side][subject] : [];
    const known = ids.flatMap(id => mapSearchDoc(docs!.get(id) ?? {}) ?? []);
    books = oncePerTitle(
      known.filter(book => !book.adult),
      '',
    );
    chosen.set(key, books);
  }
  return books;
}

/** For each subject, a few books to stand for it. No book stands for two. */
export function coversOf(subjects: readonly string[], side: Side, each = 3): Item[][] {
  const used = new Set<string>();
  return subjects.map(subject => {
    const covers = chosenOn(subject, side)
      .filter(book => !used.has(book.itemId))
      .slice(0, each);
    covers.forEach(book => used.add(book.itemId));
    return covers;
  });
}
