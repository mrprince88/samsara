import type { SQLBatchTuple } from '@op-engineering/op-sqlite';
import { articlesApi } from '../config';
import { all, first, getValue, setValue, useLive, write, writeBatch } from './db';
import { ask } from './http';
import { plainWords } from './text';

/** What can be on the curated lists. */
const KINDS = ['book', 'comic', 'manga', 'essay', 'film', 'tv', 'anime', 'doc', 'talk', 'podcast'] as const;
export type EntryKind = (typeof KINDS)[number];

export interface EntryLink {
  name: string;
  url: string;
}

export interface Entry {
  id: string;
  kind: EntryKind;
  title: string;
  creator: string | null;
  /** The address of its cover, poster or thumbnail. */
  cover: string | null;
  /** The colour of that, as "#rrggbb". */
  colour: string | null;
  /** From 0 to 5 for books, and from 0 to 10 for everything else. */
  score: number | null;
  year: number | null;
  pages: number | null;
  episodes: number | null;
  actors: string | null;
  links: EntryLink[];
}

/** An entry where it stands on a list. */
export interface Placed extends Entry {
  list: string;
  section: string;
  /** Bookmarked, to come back to. */
  kept: boolean;
  /** Whether there's a free copy of it to read, and one to hear. */
  free: boolean;
  aloud: boolean;
}

/* ---- Asking for them ---- */

/** An entry as the server sends it. What's empty is left out. */
interface Sent {
  id: string;
  kind: string;
  title: string;
  by?: string;
  /** Where it stands, and which of the sections of that list it is. */
  sections: [list: string, section: string, place: number][];
  links?: [name: string, url: string][];
  coverUrl?: string;
  colour?: string;
  score?: number;
  year?: number;
  pages?: number;
  episodes?: number;
  actors?: string;
}

const isKind = (kind: string): kind is EntryKind => (KINDS as readonly string[]).includes(kind);
const isWeb = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\//.test(url);
const isReadable = (sent: Sent) =>
  Boolean(sent?.id && sent.title && isKind(sent.kind) && Array.isArray(sent.sections) && sent.sections.length > 0);

const storing = (sent: Sent): SQLBatchTuple => [
  'INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
  [
    sent.id,
    sent.kind,
    sent.title,
    sent.by ?? null,
    isWeb(sent.coverUrl) ? sent.coverUrl.replace(/^http:/, 'https:') : null,
    /^#[0-9a-f]{6}$/i.test(sent.colour ?? '') ? sent.colour! : null,
    sent.score ?? null,
    sent.year ?? null,
    sent.pages ?? null,
    sent.episodes ?? null,
    sent.actors ?? null,
    JSON.stringify((sent.links ?? []).filter(([, url]) => isWeb(url)).map(([name, url]) => ({ name, url }))),
    plainWords([sent.title, sent.by, sent.actors].filter(Boolean).join(' ')),
  ],
];

const TABLES = ['entries', 'entry_places'];
/** More than all lists have together, so the sections of each stay in their order. */
const LONGEST_SECTION = 100_000;

/** Gets the lists. Says whether anything on them has changed. */
export async function fetchLists(signal?: AbortSignal): Promise<boolean> {
  const known = countEntries() > 0 ? getValue<string | null>('listsTag', null) : null;
  const headers: Record<string, string> = known ? { 'If-None-Match': known } : {};
  const { text, tag } = await ask(`${articlesApi}/lists`, { headers }, signal);
  if (text === null) return false;
  const sent = (JSON.parse(text) as Sent[]).filter(isReadable);
  // Lists that were emptied by mistake somewhere on the way shouldn't empty the phone.
  if (sent.length === 0) throw new Error('The lists are empty.');
  let count = 0;
  await writeBatch(TABLES, [
    ['DELETE FROM entries'],
    ['DELETE FROM entry_places'],
    ...new Map(sent.map(one => [one.id, storing(one)])).values(),
    ...sent.flatMap(({ id, kind, sections }) =>
      sections.map(
        ([list, section, which]): SQLBatchTuple => [
          'INSERT INTO entry_places VALUES (?,?,?,?,?)',
          [list, section, which * LONGEST_SECTION + count++, id, kind],
        ],
      ),
    ),
  ]);
  setValue('listsTag', tag);
  return true;
}

/* ---- What the phone has ---- */

const COLUMNS =
  'entries.id, entries.kind, title, creator, cover, colour, score, year, pages, episodes, actors, links, mark, read, listen';
const ENTRIES =
  'entry_places JOIN entries USING (id) LEFT JOIN entry_marks USING (id) LEFT JOIN entry_copies USING (id)';
/** Wherever something from them is shown, these may change it. */
export const LIST_TABLES = [...TABLES, 'entry_marks', 'entry_copies'];

type Stored = Omit<Placed, 'links' | 'kept' | 'free' | 'aloud'> & {
  links: string;
  mark: string | null;
  read: string | null;
  listen: string | null;
};

/** What the table of marks says of one that's bookmarked. Early versions had other marks, which mean nothing now. */
const KEPT = 'next';

/** What's known of a manga is about the series that was made of it. */
const OF_THE_SERIES = { score: null, year: null, episodes: null, actors: null };

/** So are its links, but for the one that says otherwise. */
function linksOf(kind: EntryKind, links: EntryLink[]): EntryLink[] {
  const own = kind === 'manga' ? links.filter(({ name }) => / manga$/i.test(name)) : [];
  return own.length > 0 ? own.map(({ name, url }) => ({ name: name.replace(/ manga$/i, ''), url })) : links;
}

const opened = ({ links, mark, read, listen, ...entry }: Stored): Placed => ({
  ...entry,
  ...(entry.kind === 'manga' ? OF_THE_SERIES : null),
  links: linksOf(entry.kind, JSON.parse(links) as EntryLink[]),
  kept: mark === KEPT,
  free: read !== null,
  aloud: listen !== null,
});

/** Entries in the order they were written down. One that's in two places counts where it stands first. */
const entriesWhere = (where: string, params: (string | number)[], once = 'entries.id'): Placed[] =>
  all<Stored>(
    `SELECT ${COLUMNS}, list, section, MIN(entry_places.place) AS place FROM ${ENTRIES}
      WHERE ${where} GROUP BY ${once} ORDER BY list, place`,
    params,
  ).map(opened);
/** For where each list is shown with everything that's on it. */
const IN_EACH_LIST = 'list, entries.id';

const among = (kinds: readonly EntryKind[]) => `entry_places.kind IN (${kinds.map(kind => `'${kind}'`).join(',')})`;

export const countEntries = (): number => first<{ count: number }>('SELECT COUNT(*) AS count FROM entries')?.count ?? 0;

export const getEntry = (id: string): Placed | null => entriesWhere('entry_places.id = ?', [id])[0] ?? null;
export const useEntry = (id: string): Placed | null => useLive(LIST_TABLES, () => getEntry(id), [id]);

/** Those that are still on the lists, in this order. */
export const useEntries = (ids: readonly string[]): Placed[] =>
  useLive(LIST_TABLES, () => ids.flatMap(id => getEntry(id) ?? []), [ids]);

/** Everything of some kinds, one list after the other. */
export const entriesOf = (kinds: readonly EntryKind[]): Placed[] => entriesWhere(among(kinds), []);
export const useEntriesOf = (kinds: readonly EntryKind[]): Placed[] =>
  useLive(LIST_TABLES, () => entriesOf(kinds), [kinds]);

/** How many stand for a list, or a kind. */
const IN_FRONT = 2;

/** The best of each kind, to stand for it, and if there are any with a picture, those. */
export const useFaces = (): Partial<Record<EntryKind, Face[]>> =>
  useLive(
    TABLES,
    () => {
      const faces: Partial<Record<EntryKind, Face[]>> = {};
      const best = all<Face>(
        `SELECT id, kind, title, creator, cover FROM (
          SELECT *, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY cover IS NULL, score DESC, id) AS place FROM entries
        ) WHERE place <= ${IN_FRONT} ORDER BY place`,
      );
      for (const face of best) (faces[face.kind] ??= []).push(face);
      return faces;
    },
    [],
  );
export type Face = Pick<Entry, 'id' | 'kind' | 'title' | 'creator' | 'cover'>;

export const useList = (list: string): Placed[] => useLive(LIST_TABLES, () => entriesWhere('list = ?', [list]), [list]);

export interface Section {
  name: string;
  entries: Placed[];
}

/** Puts entries that stand in the same section together. */
export function bySection(entries: readonly Placed[]): Section[] {
  const sections = new Map<string, Placed[]>();
  for (const entry of entries) {
    const section = sections.get(entry.section);
    if (section) section.push(entry);
    else sections.set(entry.section, [entry]);
  }
  return [...sections].map(([name, some]) => ({ name, entries: some }));
}

export interface ListSummary {
  name: string;
  /** What most of it is. */
  kind: EntryKind;
  count: number;
  /** A few of its entries, to show what it's like. */
  front: Placed[];
}

/** The lists with these kinds on them. */
export const useListsOf = (kinds: readonly EntryKind[]): ListSummary[] =>
  useLive(LIST_TABLES, () => listsOf(entriesWhere(among(kinds), [], IN_EACH_LIST)), [kinds]);

/** Everything of these kinds, list by list. What stands on two lists is in both. */
export const useEachList = (kinds: readonly EntryKind[]): Section[] =>
  useLive(
    LIST_TABLES,
    () => {
      const lists = new Map<string, Placed[]>();
      for (const entry of entriesWhere(among(kinds), [], IN_EACH_LIST))
        lists.set(entry.list, [...(lists.get(entry.list) ?? []), entry]);
      return [...lists].map(([name, entries]) => ({ name, entries }));
    },
    [kinds],
  );

/** Sums them up by their list, or by something else. */
export function listsOf(entries: readonly Placed[], nameOf = ({ list }: Placed) => list): ListSummary[] {
  const lists = new Map<string, Placed[]>();
  for (const entry of entries) lists.set(nameOf(entry), [...(lists.get(nameOf(entry)) ?? []), entry]);
  return [...lists].map(([name, some]) => {
    return {
      name,
      kind: some[0].kind,
      count: some.length,
      // Where none has a picture, covers are drawn for them.
      front: (some.some(({ cover }) => cover) ? some.filter(({ cover }) => cover) : some).slice(0, IN_FRONT),
    };
  });
}

/** Everything else on the lists by the same person, and what stands in the same section. */
export const useBeside = ({ id, creator, list, section, kind }: Placed): { same: Placed[]; section: Placed[] } =>
  useLive(
    LIST_TABLES,
    () => ({
      // What's under the name of a podcast says what it's about.
      same:
        creator && kind !== 'podcast' && kind !== 'essay'
          ? entriesWhere('creator = ? AND entry_places.id != ?', [creator, id])
          : [],
      section: entriesWhere('list = ? AND section = ? AND entry_places.id != ?', [list, section, id]),
    }),
    [id, creator, list, section, kind],
  );

/** How many there are of each kind. */
export const useCounts = (): Map<EntryKind, number> =>
  useLive(
    LIST_TABLES,
    () =>
      new Map(
        all<{ kind: EntryKind; count: number }>('SELECT kind, COUNT(*) AS count FROM entries GROUP BY kind').map(
          ({ kind, count }) => [kind, count],
        ),
      ),
    [],
  );

/** What's bookmarked on the lists, and since when. */
export const useKeptEntries = (): { at: number; entry: Placed }[] =>
  useLive(
    LIST_TABLES,
    () => {
      const marks = all<{ id: string; at: number }>('SELECT id, at FROM entry_marks WHERE mark = ?', [KEPT]);
      const at = new Map(marks.map(mark => [mark.id, mark.at]));
      return entriesWhere('mark = ?', [KEPT]).map(entry => ({ at: at.get(entry.id)!, entry }));
    },
    [],
  );

/** Entries with every word in their title or the names that go with them, those with the words in their title first. */
export function findEntries(term: string): Placed[] {
  const words = plainWords(term).match(/[\p{L}\p{N}']+/gu) ?? [];
  if (words.length === 0) return [];
  const found = entriesWhere(words.map(() => 'instr(entries.plain, ?) > 0').join(' AND '), words);
  const asked = words.join(' ');
  const far = ({ title }: Placed) => {
    const plain = plainWords(title);
    if (plain === asked) return 0;
    if (plain.startsWith(asked)) return 1;
    return words.every(word => plain.includes(word)) ? 2 : 3;
  };
  return found.sort((a, b) => far(a) - far(b));
}

/* ---- The bookmark ---- */

export const setKept = (id: string, kept: boolean, now = Date.now()): void =>
  kept
    ? write('entry_marks', 'INSERT OR REPLACE INTO entry_marks VALUES (?,?,?)', [id, KEPT, now])
    : write('entry_marks', 'DELETE FROM entry_marks WHERE id = ?', [id]);

/* ---- Free copies of their books ---- */

export interface Copies {
  read: string | null;
  listen: string | null;
}

/** What was found of a book. Null if nobody looked yet. */
export const useCopies = (id: string): Copies | null => useLive(['entry_copies'], () => copiesOf(id), [id]);
export const copiesOf = (id: string): Copies | null =>
  first<Copies>('SELECT read, listen FROM entry_copies WHERE id = ?', [id]);

/** How long until a book that wasn't there is looked for again. */
const A_MONTH = 30 * 24 * 60 * 60 * 1000;

/** The books and comics that haven't been looked for yet, or a while ago and in vain. Few comics say who made them. */
export const booksToLookFor = (now: number): Placed[] =>
  entriesWhere(
    `((entry_places.kind = 'book' AND creator IS NOT NULL) OR entry_places.kind IN ('comic', 'manga'))
      AND (entry_copies.at IS NULL OR (entry_copies.at < ? AND (read IS NULL OR listen IS NULL)))`,
    [now - A_MONTH],
  );

export const keepCopies = (found: ReadonlyMap<string, Copies>, now: number): Promise<void> =>
  writeBatch(
    ['entry_copies'],
    [...found].map(([id, { read, listen }]) => [
      'INSERT OR REPLACE INTO entry_copies VALUES (?,?,?,?)',
      [id, read, listen, now],
    ]),
  );
