import type { SQLBatchTuple } from '@op-engineering/op-sqlite';
import { aboutWork, justAdded, metadata, openedMost, search, searchPage } from './archive';
import { isLeftOut } from './comicsLeftOut';
import { all, first, getValue, placeholders, setValue, useLive, write, writeBatch } from './db';
import { detailOfShow, episodesOf } from './episodes';
import { coverUrl, isForbidden, isSafe, mapDetail, mapSearchDoc, playableFiles, sideOf, toReadOnline } from './mappers';
import { detailOfIssue } from './issues';
import { dressed, isOwnComic, issuesOf, showOf } from './ours';
import { otherSpellings } from './spellings';
import {
  comicsNamedQuery,
  creatorQuery,
  foundQuery,
  isComics,
  subjectQuery,
  suggestionQuery,
  type Wanted,
} from './query';
import { nameOfFile, plainTitle } from './text';
import type { BookFile, Issue, Item, ItemDetail, ItemRecord, LookupField, MediaType, PastSearch, Side } from './types';

const KIND: Record<Side, MediaType> = { read: 'texts', listen: 'audio' };

/* ---- What the phone knows of the archive's books ---- */

/** Every cover's address is made from the id, so it isn't stored. */
const COVER = `'${coverUrl('')}' || itemId`;
const ITEM = `itemId, title, creator, mediaType, ${COVER} AS coverArt, seconds, year, pages`;

const booksFrom = (...query: Parameters<typeof all>): Item[] => all<Item>(...query).map(dressed);

/** A name without what differs from one record to the next: "J. R. R. Tolkien" and "J.R.R. Tolkien" are the same. */
const nameKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]|[^\p{L}\p{M}\p{N}]/gu, '')
    .toLowerCase();

/** Everyone who made a book, each between two bars, to be looked for by `nameKey`. */
function peopleOf(creator: string | null): string {
  if (!creator) return '';
  const keys = new Set([creator, ...creator.split(', ')].map(nameKey));
  return `|${[...keys].join('|')}|`;
}

/** What two editions have in common. A title without a letter in it has nothing in common with any other. */
const titleKey = ({ title, itemId }: Pick<Item, 'title' | 'itemId'>) => plainTitle(title) || itemId;

const COLUMNS =
  'itemId, title, creator, mediaType, seconds, year, pages, downloads, rating, adult, language, plain, people, aloud';
/** The list that comes with the app says less than a search does, and mustn't undo what one found. */
const MAY_BE_MISSING = ['seconds', 'year', 'pages', 'language', 'aloud'];
/** Nor may what only knows a book's title take back that it isn't for everyone. */
const updating = (name: string) => {
  if (name === 'adult') return 'adult = MAX(excluded.adult, adult)';
  return MAY_BE_MISSING.includes(name) ? `${name} = COALESCE(excluded.${name}, ${name})` : `${name} = excluded.${name}`;
};
const STORE = `INSERT INTO books (${COLUMNS}) VALUES (${placeholders(COLUMNS.split(', ').length)})
  ON CONFLICT (itemId) DO UPDATE SET ${COLUMNS.split(', ').slice(1).map(updating).join(', ')}`;

/** LibriVox puts its name on everything it reads. */
const SAYS_ALOUD = /librivox|audio ?book/i;

const storing = (item: ItemRecord, aloud: boolean): SQLBatchTuple => [
  STORE,
  [
    item.itemId,
    item.title,
    item.creator,
    item.mediaType,
    item.seconds ?? null,
    item.year ?? null,
    item.pages ?? null,
    item.downloads,
    item.rating,
    item.adult ? 1 : 0,
    item.language,
    titleKey(item),
    peopleOf(item.creator),
    item.mediaType === 'audio' && (aloud || SAYS_ALOUD.test(`${item.itemId} ${item.title}`)) ? 1 : null,
  ],
];

/** `aloud` unless there may be music or podcasts among them. */
const store = (items: readonly ItemRecord[], aloud = true) =>
  writeBatch(
    ['books'],
    items.map(item => storing(item, aloud)),
  );
const READ_ALOUD = "(mediaType IS NOT 'audio' OR aloud = 1)";

/**
 * The archive is only asked for what's in English or Hindi, and for what doesn't say. Some of those say it in their title:
 * "Sherlock Holmes [Dutch]".
 */
const IN_ANOTHER =
  /[[(](?:in )?(?:arabic|bengali|bulgarian|chinese|czech|danish|dutch|finnish|french|german|greek|gujarati|hebrew|hungarian|indonesian|italian|japanese|kannada|korean|malayalam|marathi|norwegian|persian|polish|portuguese|punjabi|romanian|russian|serbian|spanish|swedish|tamil|telugu|turkish|ukrainian|urdu|vietnamese)(?: (?:edition|version|audiobook|translation))?[\])]/i;
const suits = (hideAdult: boolean) => (item: Pick<ItemRecord, 'title'> & { adult?: boolean }) =>
  !(hideAdult && !isSafe(item)) && !isForbidden(item.title) && !IN_ANOTHER.test(item.title);

/** The best-loved books a search finds, or audiobooks, or whatever else can be heard. */
export async function findBooks(
  keyword: string,
  filters: readonly LookupField[],
  wanted: Wanted,
  hideAdult: boolean,
  signal?: AbortSignal,
): Promise<Item[]> {
  const query = foundQuery(keyword, filters, wanted);
  if (!query) return [];
  const { items } = await searchPage(query, signal);
  // Whoever is waiting for these gets them first.
  setTimeout(() => store(items, wanted !== 'recordings').catch(() => {}), 0);
  return items.filter(suits(hideAdult));
}

/** As many as fit on a page of suggestions, once editions of the same book have been put together. */
const SUGGESTED = 40;

/** Books and recordings with these words in their title or their author's name, of which the last may be half a word. */
export async function suggestBooks(typed: string, hideAdult: boolean, signal?: AbortSignal): Promise<Item[]> {
  const query = suggestionQuery(typed);
  if (!query) return [];
  const { items } = await searchPage(query, signal, SUGGESTED);
  setTimeout(() => store(items).catch(() => {}), 0);
  return items.filter(suits(hideAdult));
}

/** The comics the archive has with these words, apart from the app's own. */
export async function findComics(term: string, filters: readonly LookupField[], signal?: AbortSignal): Promise<Item[]> {
  const query = comicsNamedQuery(term, filters);
  if (!query) return [];
  const { items } = await searchPage(query, signal);
  setTimeout(() => store(items).catch(() => {}), 0);
  return items.filter(item => !item.adult && !isLeftOut(item) && (item.files ?? 0) < TOO_MANY).map(asSeries);
}

/** What else the archive has on a subject, for whoever has seen what was chosen for it. */
export async function findOnSubject(
  subject: string,
  side: Side,
  hideAdult: boolean,
  signal?: AbortSignal,
): Promise<Item[]> {
  const query = subjectQuery(subject, KIND[side]);
  if (!query) return [];
  const { items } = await searchPage(query, signal);
  setTimeout(() => store(items, false).catch(() => {}), 0);
  if (isComics(subject))
    return items.filter(item => !item.adult && !isLeftOut(item) && (item.files ?? 0) < TOO_MANY).map(asSeries);
  return hideAdult ? items.filter(isSafe) : items;
}

/** Each issue of a comic comes with some thirteen files. */
const SEVERAL = 45;
/** The list of so many is megabytes long, and takes a phone too long to go through. */
const TOO_MANY = 4000;

/** How many issues are in it takes a question for each, but that there are several can be told. */
const asSeries = (item: ItemRecord): Item =>
  item.issues === undefined && (item.files ?? 0) >= SEVERAL ? { ...item, issues: 0 } : item;

/** Books that came with the app, as archive.org lists them. */
export const addBooks = async (docs: readonly Record<string, unknown>[]): Promise<void> =>
  store(docs.map(mapSearchDoc).filter(item => item !== null));

/** Keeps what the archive said of these. */
export const storeItems = (items: readonly ItemRecord[]) => store(items);

/** The archive's favourites of the week: their ids, the most opened first. Explicit ones have no place at the very front. */
export const fetchPopular = async (query: string, explicitToo = false): Promise<string[]> =>
  storeThese(await openedMost(query), explicitToo);

/** The latest there is, the newest first. */
export const fetchNewest = async (query: string): Promise<string[]> => storeThese(await justAdded(query), false);

async function storeThese(found: readonly ItemRecord[], explicitToo: boolean): Promise<string[]> {
  const items = found.filter(item => explicitToo || !item.adult);
  await store(items);
  return items.map(item => item.itemId);
}

/** The ones among these that the phone knows, and that are fit for a home page. */
export function itemsById(ids: readonly string[], explicitToo = false): Map<string, Item> {
  const wanted = [...new Set(ids)];
  const suitable = explicitToo ? '' : 'adult = 0 AND';
  const sql = `SELECT ${ITEM} FROM books WHERE ${suitable} itemId IN (${placeholders(wanted.length)})`;
  return new Map(booksFrom(sql, wanted).map(item => [item.itemId, item]));
}

/** The books the phone knows that have each of these somewhere in their title or their author's name, the best-loved first. */
export function booksWith(words: readonly string[], hideAdult: boolean, limit: number): Item[] {
  const parts = words.map(word => word.replace(/[%_\\]/g, '')).filter(Boolean);
  if (parts.length === 0) return [];
  const ways = parts.map(part => [part, ...otherSpellings(part, true)]);
  const anyOf = (some: readonly string[]) =>
    `(${some.map(() => 'title LIKE ? OR plain LIKE ? OR people LIKE ?').join(' OR ')})`;
  const known = booksFrom(
    `SELECT ${ITEM} FROM books WHERE ${READ_ALOUD} AND ${ways.map(anyOf).join(' AND ')} ${
      hideAdult ? 'AND adult = 0' : ''
    } ORDER BY downloads DESC LIMIT ?`,
    [...ways.flat().flatMap(way => [`%${way}%`, `%${plainTitle(way) || way}%`, `%${nameKey(way) || way}%`]), limit],
  );
  return known.filter(suits(hideAdult));
}

/* ---- By length ---- */

/** The most fetched first, and of every title only the most fetched. SQLite takes the other columns from the same row. */
const bestOfEach = (where: string) =>
  `SELECT ${ITEM} FROM books WHERE ${where} GROUP BY plain, mediaType ORDER BY MAX(downloads) DESC`;

/** The best-loved recordings that take between so many and so many seconds. */
export const useListensOfLength = (from: number, to: number, limit: number, hideAdult: boolean): Item[] =>
  useLive(
    ['books'],
    () =>
      booksFrom(
        `${bestOfEach("mediaType = 'audio' AND aloud = 1 AND adult = 0 AND seconds >= ? AND seconds < ?")} LIMIT ?`,
        [from, to, limit],
      ).filter(item => !hideAdult || isSafe(item)),
    [from, to, limit, hideAdult],
  );

/* ---- Editions ---- */

/** Popular books are there twenty times over. One of each kind is enough to choose from, and none of the one that's open. */
export function oncePerTitle(items: readonly Item[], except: string): Item[] {
  const open = plainTitle(except);
  const seen = new Set<string>();
  return items.filter(item => {
    const title = titleKey(item);
    const key = `${item.mediaType}/${title}`;
    return (!open || title !== open) && !seen.has(key) && seen.add(key);
  });
}

/** Every edition or recording of one book, the best-loved first. */
export interface Edition {
  item: Item;
  others: Item[];
}

/** The family name of whoever comes first: "austen" for "Jane Austen, Anna Quindlen". */
export const surnameOf = (creator: string | null | undefined) => {
  const [name] = (creator ?? '').split(', ');
  const words = name.replace(/ (?:jr|sr|ii|iii|iv)\.?$/i, '').split(/[\s-]+/);
  return nameKey(words[words.length - 1]);
};

const AUTHOR_AFTER = /^(.{2,}?)(?:,? by|,| [-–—]) ((?:\p{Lu}[\p{L}.'’]* ?){2,4})$/iu;

/**
 * Many titles say who wrote the book: "Emma, Jane Austen", "Emma by Jane Austen [microform]". Some of those that do have no
 * author otherwise.
 */
function apart({ title, creator }: Pick<Item, 'title' | 'creator'>): [title: string, creator: string | null] {
  const bare = title.replace(/\s*\[[^\]]*\]/g, '').trim() || title;
  const [, name, writer] = AUTHOR_AFTER.exec(bare) ?? [];
  if (!name) return [bare, creator];
  const isWriter = creator
    ? surnameOf(writer.trim()) === surnameOf(creator)
    : / by$/i.test(bare.slice(0, -writer.length - 1));
  return isWriter ? [name, creator ?? writer.trim()] : [bare, creator];
}

/**
 * What all editions and recordings of a book have in common. A comic has it to itself, as it's no edition of the book it was
 * made of.
 */
export function bookKey(item: Item): string {
  const [title, creator] = apart(item);
  const plain = plainTitle(title);
  return plain && !isOwnComic(item.itemId) ? `${plain}/${surnameOf(creator)}` : item.itemId;
}

/** One entry for each book, however many times it was found. */
export function byBook(items: readonly Item[]): Edition[] {
  const books = new Map<string, Edition>();
  for (const item of items) {
    const key = bookKey(item);
    const book = books.get(key);
    if (book) book.others.push(item);
    else books.set(key, { item, others: [] });
  }
  return [...books.values()];
}

/** Other books by the same person that are already on the phone. */
export function useMoreBy(creator: string | null, exceptId: string, hideAdult: boolean): Item[] {
  return useLive(
    ['books'],
    () => {
      const name = nameKey(creator ?? '');
      if (!name) return [];
      const known = first<Pick<Item, 'title'>>('SELECT title FROM books WHERE itemId = ?', [exceptId]);
      const open = titleKey({ itemId: exceptId, title: known?.title ?? getDetail(exceptId)?.title ?? '' });
      return booksFrom(
        bestOfEach(
          `itemId IN (SELECT itemId FROM books WHERE instr(people, ?) > 0)
            AND itemId <> ? AND plain <> ? ${hideAdult ? 'AND adult = 0' : ''}`,
        ),
        [`|${name}|`, exceptId, open],
      ).filter(item => !hideAdult || isSafe(item));
    },
    [creator, exceptId, hideAdult],
  );
}

export const fetchMoreBy = async (creator: string, signal?: AbortSignal): Promise<void> => {
  const query = creatorQuery(creator);
  if (query) await store(await search(query, signal), false);
};

/** The same book on the other side: the recording of what you're about to read, or the text of what you're hearing. */
export const useOtherForm = (detail: ItemDetail | null): Item | null =>
  useLive(['books'], () => detail && otherForm(detail.title, detail.mediaType, detail.creators[0]), [detail]);

export function otherForm(name: string, mediaType: string | null, creator: string | null | undefined): Item | null {
  const title = plainTitle(name);
  if (!title) return null;
  const other = sideOf(mediaType) === 'read' ? 'listen' : 'read';
  const sql = `SELECT ${ITEM} FROM books WHERE plain = ? AND mediaType = ? AND adult = 0 ORDER BY downloads DESC`;
  const surname = surnameOf(creator);
  const same = (item: Item) => surnameOf(item.creator) === surname && !isOwnComic(item.itemId);
  return booksFrom(sql, [title, KIND[other]]).find(same) ?? null;
}

/** The best-loved book by the first of these people who wrote one, among those the phone knows. */
export function bookByOneOf(names: readonly string[]): Item | null {
  const sql = `SELECT ${ITEM} FROM books WHERE mediaType = 'texts' AND adult = 0 AND instr(people, ?) > 0
    ORDER BY downloads DESC LIMIT 8`;
  for (const name of names) {
    const book = booksFrom(sql, [`|${nameKey(name)}|`]).find(item => !isOwnComic(item.itemId));
    if (book) return book;
  }
  return null;
}

/* ---- One book and its files ---- */

const isThin = (description: string) => description.length < 140 || description.startsWith('Contents\n');

/** What Open Library says goes above what little the archive does. */
function withAbout(detail: ItemDetail, about: string | null): ItemDetail {
  if (!about || !isThin(detail.description)) return detail;
  return { ...detail, description: [about, detail.description].filter(Boolean).join('\n\n') };
}

const aboutOf = (work: string) => first<{ about: string }>('SELECT about FROM works WHERE work = ?', [work])?.about;

/** With the file of one issue of a comic, it's about that issue. */
export function getDetail(itemId: string, fileId?: string): ItemDetail | null {
  const show = showOf(itemId);
  if (show) return detailOfShow(show);
  const kept = first<{ json: string; about: string | null }>(
    'SELECT json, about FROM details LEFT JOIN works USING (work) WHERE itemId = ?',
    [itemId],
  );
  if (!kept) return null;
  const detail = withAbout(JSON.parse(kept.json) as ItemDetail, kept.about);
  // An earlier version of the app kept a series as one book. It's asked for anew.
  if (!detail.inside && issuesOf(itemId)) return null;
  const issue = fileId && detail.inside?.find(one => one.fileId === fileId);
  return issue ? detailOfIssue(detail, issue) : detail;
}

/** What a file goes by. One issue of a comic has a better name than its file does. */
export function nameOf(file: Parameters<typeof nameOfFile>[0] & { fileId: string }): string {
  const detail = getDetail(file.itemId, file.fileId);
  return detail?.issue ? detail.title : nameOfFile(file);
}

const FILE = `SELECT fileId, itemId, details.title AS itemTitle, name, files.title AS title, extension, format, creator,
  size, seconds, url, coverArt FROM files JOIN details USING (itemId)`;

export function getFile(fileId: string): BookFile | null {
  const show = showOf(fileId.slice(0, fileId.indexOf('/')));
  if (show) return episodesOf(show).find(episode => episode.fileId === fileId) ?? null;
  return first<BookFile>(`${FILE} WHERE fileId = ?`, [fileId]);
}

export function getFiles(itemId: string): BookFile[] {
  const show = showOf(itemId);
  return show ? episodesOf(show) : all<BookFile>(`${FILE} WHERE itemId = ? ORDER BY place`, [itemId]);
}

/** The same book, from whichever of its files shows the first page soonest. */
export const getOnlineCopy = (file: BookFile): BookFile => toReadOnline(file, getFiles(file.itemId));

export const useDetail = (itemId: string): ItemDetail | null =>
  useLive(['details', 'works'], () => getDetail(itemId), [itemId]);

export const useFiles = (itemId: string): BookFile[] => useLive(['details', 'files'], () => getFiles(itemId), [itemId]);

/** Two episodes may well have the same title, so a show is played as it's listed. */
export const getPlayable = (itemId: string): BookFile[] =>
  showOf(itemId) ? getFiles(itemId) : playableFiles(getFiles(itemId));

/** The archive doesn't have it, or doesn't any more. */
export class MissingItemError extends Error {}

const keepingFile = (file: BookFile, place: number): SQLBatchTuple => [
  `INSERT OR REPLACE INTO files (fileId, itemId, place, name, title, extension, format, creator, size, seconds, url)
    VALUES (${placeholders(11)})`,
  [
    file.fileId,
    file.itemId,
    place,
    file.name,
    file.title,
    file.extension,
    file.format,
    file.creator,
    file.size,
    file.seconds,
    file.url,
  ],
];

export async function refreshDetail(itemId: string, signal?: AbortSignal): Promise<ItemDetail> {
  const show = showOf(itemId);
  if (show) return detailOfShow(show);
  const response = await metadata(itemId, signal);
  const known = first<Pick<ItemRecord, 'rating'>>('SELECT rating FROM books WHERE itemId = ?', [itemId]);
  const mapped = mapDetail(response, known?.rating ?? null);
  if (!mapped) throw new MissingItemError(`The archive has no ${itemId}`);
  const { detail, files } = mapped;
  await writeBatch(
    ['details', 'files'],
    [
      [
        'INSERT OR REPLACE INTO details (itemId, title, coverArt, work, json) VALUES (?,?,?,?,?)',
        [detail.itemId, detail.title, detail.coverArt, detail.work ?? null, JSON.stringify(detail)],
      ],
      ...files.map(keepingFile),
      // Last, so that a book that's being read or played is never without its files.
      [
        'DELETE FROM files WHERE itemId = ? AND fileId NOT IN (SELECT value FROM json_each(?))',
        [detail.itemId, JSON.stringify(files.map(file => file.fileId))],
      ],
    ],
  );
  if (!detail.work || !isThin(detail.description)) return detail;
  const about = aboutOf(detail.work);
  if (!about) lookUpWork(detail.work, signal).catch(() => {});
  return withAbout(detail, about ?? null);
}

/** Any less than this is no better than nothing. */
const WORTH_KEEPING = 60;

async function lookUpWork(work: string, signal?: AbortSignal) {
  const about = await aboutWork(work, signal);
  if (about.length >= WORTH_KEEPING) write('works', 'INSERT OR REPLACE INTO works VALUES (?,?)', [work, about]);
}

/* ---- What you love, and what you opened ---- */

type Saved = 'loved' | 'opened';
export type KeptItem = Item & { createdAt: number };

const KEPT = 'itemId, title, creator, mediaType, coverArt';
const NEWEST = 'ORDER BY createdAt DESC, rowid DESC';

const newest = (table: Saved, limit = -1) => booksFrom(`SELECT ${KEPT} FROM ${table} ${NEWEST} LIMIT ?`, [limit]);
const remove = (table: Saved, itemId: string) => write(table, `DELETE FROM ${table} WHERE itemId = ?`, [itemId]);
const ofSide = (items: readonly Item[], side: Side) => items.filter(item => sideOf(item.mediaType) === side);

/** What's bookmarked of the archive's books and recordings, and since when. */
export const useLoved = (): { at: number; item: Item }[] =>
  useLive(
    ['loved'],
    () => {
      const at = new Map(keptItems('loved').map(({ itemId, createdAt }) => [itemId, createdAt]));
      return newest('loved').map(item => ({ at: at.get(item.itemId)!, item }));
    },
    [],
  );

export const useOpened = (limit: number): Item[] => useLive(['opened'], () => newest('opened', limit), [limit]);

/** What was opened last, on one side. */
export const useStarted = (side: Side): Item[] => useLive(['opened'], () => ofSide(newest('opened', 60), side), [side]);

export const useIsLoved = (itemId: string): boolean =>
  useLive(['loved'], () => first('SELECT 1 FROM loved WHERE itemId = ?', [itemId]) !== null, [itemId]);

export const keptItems = (table: Saved): KeptItem[] =>
  all<KeptItem>(`SELECT ${KEPT}, createdAt FROM ${table} ${NEWEST}`);

export const restoreKept = (table: Saved, item: KeptItem): void =>
  write(table, `INSERT OR REPLACE INTO ${table} (${KEPT}, createdAt) VALUES (?,?,?,?,?,?)`, [
    item.itemId,
    item.title,
    item.creator,
    item.mediaType,
    item.coverArt,
    item.createdAt,
  ]);

export const addLoved = (item: Item): void => restoreKept('loved', { ...item, createdAt: Date.now() });
export const removeLoved = (itemId: string): void => remove('loved', itemId);
export const clearLoved = (): void => write('loved', 'DELETE FROM loved');

export const addOpened = (item: Item): void => restoreKept('opened', { ...item, createdAt: Date.now() });
export const removeOpened = (itemId: string): void => remove('opened', itemId);
export const clearOpened = (): void => write('opened', 'DELETE FROM opened');

/* ---- Past searches ---- */

const MOST_SEARCHES = 30;
const wordsOf = (term: string) => term.trim().toLowerCase();

export function rememberSearch({ term, filters, kinds }: PastSearch): void {
  // Replacing a row gives it a new number, so the numbers tell which was last.
  write('past_searches', 'INSERT OR REPLACE INTO past_searches (words, term, filters, kinds) VALUES (?,?,?,?)', [
    wordsOf(term),
    term,
    JSON.stringify(filters),
    JSON.stringify(kinds),
  ]);
  write(
    'past_searches',
    'DELETE FROM past_searches WHERE rowid NOT IN (SELECT rowid FROM past_searches ORDER BY rowid DESC LIMIT ?)',
    [MOST_SEARCHES],
  );
}

export const forgetSearch = (term: string): void =>
  write('past_searches', 'DELETE FROM past_searches WHERE words = ?', [wordsOf(term)]);

export const clearPastSearches = (): void => write('past_searches', 'DELETE FROM past_searches');

export const pastSearches = (): PastSearch[] =>
  all<Record<keyof PastSearch, string>>('SELECT term, filters, kinds FROM past_searches ORDER BY rowid DESC').map(
    ({ term, filters, kinds }) => ({ term, filters: JSON.parse(filters), kinds: JSON.parse(kinds) }),
  );

export const usePastSearches = (): PastSearch[] => useLive(['past_searches'], pastSearches, []);

/* ---- Places ---- */

/** Pages count from 1. Null for a book not opened before. */
export const keptPage = (fileId: string): number | null =>
  first<{ page: number }>('SELECT page FROM places WHERE fileId = ?', [fileId])?.page ?? null;

export const pageOf = (fileId: string): number => keptPage(fileId) ?? 1;

/** `pages` is 0 until something knows how many there are. */
export const keepPage = (fileId: string, page: number, pages = 0): void =>
  write(
    'places',
    `INSERT INTO places (fileId, page, pages) VALUES (?,?,?) ON CONFLICT (fileId) DO UPDATE SET page = excluded.page,
      pages = CASE WHEN excluded.pages > 0 THEN excluded.pages ELSE pages END`,
    [fileId, page, pages],
  );

/** Which issue of each series of comics was opened last. */
const issuesOpened = () => getValue<Record<string, string>>('issueAt', {});

export const keepIssue = ({ itemId }: Pick<Item, 'itemId'>, issue: Issue): void =>
  setValue('issueAt', { ...issuesOpened(), [itemId]: issue.fileId });

/** The issue to go on with: the one that was opened last, or the next if that has been read to its end. */
export function issueToRead({ itemId, inside = [] }: Pick<ItemDetail, 'itemId' | 'inside'>): {
  issue: Issue;
  begun: boolean;
} {
  const opened = issuesOpened()[itemId];
  const at = inside.findIndex(issue => issue.fileId === opened);
  if (at < 0) return { issue: inside[0], begun: false };
  const next = inside[at + 1];
  return next && partRead(opened) === 1 ? { issue: next, begun: false } : { issue: inside[at], begun: true };
}

const partRead = (fileId: string) => {
  const place = first<{ page: number; pages: number }>('SELECT page, pages FROM places WHERE fileId = ?', [fileId]);
  return place && place.pages > 0 ? Math.min(1, place.page / place.pages) : 0;
};

/** What comes after the last line of a book that was photographed: an empty page or two, and the cover. */
const spareOf = (pages: number) => (pages >= 100 ? 3 : pages >= 10 ? 1 : 0);

/** Whether a file was left at its end, or so near it that there's nothing left to read. */
export function isLeftAtEnd(fileId: string): boolean {
  const place = first<{ page: number; pages: number }>('SELECT page, pages FROM places WHERE fileId = ?', [fileId]);
  return place !== null && place.pages > 0 && place.page >= place.pages - spareOf(place.pages);
}

export const useIssueToRead = (detail: ItemDetail | null) =>
  useLive(['places', 'kv'], () => (detail?.inside ? issueToRead(detail) : null), [detail]);

/** How much of each issue has been read, from 0 to 1, for those that have been opened. */
export const useIssuesRead = (itemId: string): Map<string, number> =>
  useLive(
    ['places'],
    () => {
      const rows = all<{ fileId: string; part: number }>(
        // Everything that begins with the id and a stroke, which "0" comes right after.
        `SELECT fileId, MIN(1.0, page * 1.0 / MAX(pages, 1)) AS part FROM places
          WHERE fileId > ? AND fileId < ? AND pages > 0`,
        [`${itemId}/`, `${itemId}0`],
      );
      return new Map(rows.map(({ fileId, part }) => [fileId, part]));
    },
    [itemId],
  );

/**
 * How far along each book is, from 0 to 1. One that's there as several files is as far as the furthest of them, and a series
 * of comics as far as the issue that was opened last.
 */
function progress(): Map<string, number> {
  const read = new Map<string, number>();
  const issues = issuesOpened();
  for (const { fileId, page, pages } of all<{ fileId: string; page: number; pages: number }>(
    'SELECT fileId, page, pages FROM places WHERE pages > 0',
  )) {
    const itemId = fileId.split('/')[0];
    if (issues[itemId] && issues[itemId] !== fileId) continue;
    read.set(itemId, Math.max(read.get(itemId) ?? 0, Math.min(1, page / pages)));
  }
  return read;
}

export const useProgress = (): Map<string, number> => useLive(['places'], progress, []);
