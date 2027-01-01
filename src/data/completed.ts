import { useMemo } from 'react';
import { all, first, getValue, setValue, useLive, write } from './db';
import { surnameOf } from './library';
import type { Placed } from './lists';
import { plainTitle } from './text';
import type { Item } from './types';

/**
 * What someone is done with: read, heard or seen, here or anywhere else. Nothing picks it for them again. It can still be
 * found, and every list it's on still has it.
 */

export function setCompleted(id: string, on: boolean, item: Item | null = null, now = Date.now()): void {
  const kept = item && JSON.stringify(bare(item));
  if (on) write('completed', 'INSERT OR REPLACE INTO completed VALUES (?,?,?)', [id, kept, now]);
  else for (const one of sameAs(id)) write('completed', 'DELETE FROM completed WHERE id = ?', [one]);
  const taken = takenBack().filter(one => one !== id);
  if (!on || taken.length < takenBack().length) setValue(TAKEN_BACK, (on ? taken : [id, ...taken]).slice(0, 300));
}

/** What someone has said they aren't done with. It isn't completed by itself again. */
const TAKEN_BACK = 'notCompleted';
const takenBack = () => getValue<string[]>(TAKEN_BACK, []);
export const isTakenBack = (id: string): boolean => {
  const taken = takenBack();
  return taken.length > 0 && sameAs(id).some(one => taken.includes(one));
};

/** A book on the lists and the archive's copies of it are one: whoever has read the copy has read the book. */
const sameAs = (id: string): string[] => [
  id,
  ...all<Copy>('SELECT id, read, listen FROM entry_copies WHERE ? IN (id, read, listen)', [id]).flatMap(idsOf),
];
type Copy = Record<'id' | 'read' | 'listen', string | null>;
const idsOf = ({ id, read, listen }: Copy) => [id, read, listen].filter(one => one !== null);

/** Without all that its own page knows of it. */
const bare = ({ itemId, title, creator, mediaType, coverArt, seconds, issues, part }: Item): Item => ({
  itemId,
  title,
  creator,
  mediaType,
  coverArt,
  seconds,
  issues,
  part,
});

export const isCompleted = (id: string): boolean =>
  sameAs(id).some(one => first('SELECT 1 FROM completed WHERE id = ?', [one]) !== null);
export const useIsCompleted = (id: string): boolean =>
  useLive(['completed', 'entry_copies'], () => isCompleted(id), [id]);

interface Row {
  id: string;
  item: string | null;
  at: number;
}

/** The newest first. */
export const completedRows = (): { id: string; item: Item | null; at: number }[] =>
  all<Row>('SELECT id, item, at FROM completed ORDER BY at DESC, id').map(({ item, ...row }) => ({
    ...row,
    item: item === null ? null : (JSON.parse(item) as Item),
  }));

/* ---- What isn't picked any more ---- */

/** Maps, as two of them can be compared. */
export interface Done {
  ids: ReadonlyMap<string, true>;
  /** The books among them, and the family names of who wrote those. There are many editions of most books. */
  titles: ReadonlyMap<string, readonly string[]>;
}

export const NOTHING_DONE: Done = { ids: new Map(), titles: new Map() };

const COPIES = `SELECT id, read, listen FROM entry_copies WHERE id IN (SELECT id FROM completed)
  OR read IN (SELECT id FROM completed) OR listen IN (SELECT id FROM completed)`;
const ENTRIES = `SELECT title, creator FROM entries WHERE id IN (SELECT id FROM completed)
  AND kind IN ('book', 'comic', 'manga')`;

export function whatsDone(): Done {
  const rows = completedRows();
  if (rows.length === 0) return NOTHING_DONE;
  const ids = new Map<string, true>(rows.map(({ id }) => [id, true]));
  for (const id of all<Copy>(COPIES).flatMap(idsOf)) ids.set(id, true);
  const titles = new Map<string, string[]>();
  const books = [...rows.flatMap(({ item }) => item ?? []), ...all<Pick<Item, 'title' | 'creator'>>(ENTRIES)];
  for (const { title, creator } of books) {
    const plain = plainTitle(title);
    if (plain) titles.set(plain, [...(titles.get(plain) ?? []), surnameOf(creator)]);
  }
  return { ids, titles };
}

export const useDone = (): Done => useLive(['completed', 'entry_copies', 'entries'], whatsDone, []);

/** Two people can have written a book of the same name. Where it isn't known who did, the name has to do. */
function isTitled({ titles }: Done, { title, creator }: Pick<Item, 'title' | 'creator'>): boolean {
  const writers = titles.get(plainTitle(title));
  if (!writers) return false;
  const surname = surnameOf(creator);
  return writers.some(writer => !writer || !surname || writer === surname);
}

export const isDoneItem = (done: Done, item: Item): boolean =>
  done.ids.size > 0 && (done.ids.has(item.itemId) || isTitled(done, item));

const BOOKS = ['book', 'comic', 'manga'];
export const isDoneEntry = (done: Done, entry: Pick<Placed, 'id' | 'kind' | 'title' | 'creator'>): boolean =>
  done.ids.size > 0 && (done.ids.has(entry.id) || (BOOKS.includes(entry.kind) && isTitled(done, entry)));

/** What's left to pick from. */
export function useItemsLeft<T extends readonly Item[] | null>(items: T): T {
  const done = useDone();
  return useMemo(
    () => (items && done.ids.size > 0 ? items.filter(item => !isDoneItem(done, item)) : items) as T,
    [done, items],
  );
}

/** The same for what's on the lists. If someone has completed all of it, that's all there is to pick from. */
export function entriesLeft<T extends Placed>(done: Done, entries: readonly T[]): readonly T[] {
  if (done.ids.size === 0) return entries;
  const left = entries.filter(entry => !isDoneEntry(done, entry));
  return left.length > 0 ? left : entries;
}
