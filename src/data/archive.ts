import { getJson } from './http';
import { mapSearchDoc, type MetadataResponse } from './mappers';
import { looksForeign, SAYING, TELLING, theseQuery, withoutOtherLanguages } from './query';
import { htmlToText } from './text';
import type { ItemRecord } from './types';

/**
 * What `mapSearchDoc` reads. Not a book's subjects and collections: it can have hundreds, which makes an answer ten
 * times as large and up to half a minute slower.
 */
const FIELDS = [
  'identifier',
  'title',
  'creator',
  'mediatype',
  'language',
  'downloads',
  'avg_rating',
  'runtime',
  'year',
  'imagecount',
  'files_count',
];
/** The one collection that matters: books that aren't for every shelf. */
const UNSUITABLE = 'no-preview';
/** Few are in it. Many more only say what they are in the words they're filed under. */
const UNSUITABLE_QUERY =
  `(collection:${UNSUITABLE} OR subject:(${TELLING} OR ${SAYING}) OR creator:(antarvasna OR kamukta) OR ` +
  // Jazz was played at festivals and in clubs by those names.
  '(mediatype:texts AND subject:(playboy OR penthouse OR hustler)))';

interface SearchResponse {
  response?: { numFound?: number; docs?: Record<string, unknown>[] };
}

/** What comes first: what was opened most in all, or most in the last week that was counted, or what's new. */
type Order = 'downloads desc' | 'week desc' | 'publicdate desc';

function searchUrl(query: string, fields: readonly string[], order: Order, rows: number): string {
  const params = [
    ['q', query],
    ...fields.map(field => ['fl[]', field]),
    ['sort[]', order],
    // There are weeks when nothing is counted.
    ...(order === 'week desc' ? [['sort[]', 'downloads desc']] : []),
    ['rows', String(rows)],
    ['page', '1'],
    ['output', 'json'],
  ];
  const text = params.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&');
  return `https://archive.org/advancedsearch.php?${text}`;
}

async function answer(
  query: string,
  fields: readonly string[],
  signal?: AbortSignal,
  order: Order = 'downloads desc',
  rows = 200,
) {
  const { response } = await getJson<SearchResponse>(
    searchUrl(withoutOtherLanguages(query), fields, order, rows),
    signal,
  );
  // A query it can't work with is answered too, but without this.
  if (!response?.docs) throw new Error('The archive sent no results.');
  return { docs: response.docs, total: response.numFound ?? response.docs.length };
}

const booksOf = (docs: Record<string, unknown>[]) =>
  docs.map(mapSearchDoc).filter((item): item is ItemRecord => item !== null && !looksForeign(item));

/** What a query finds, with the ones marked that aren't for everyone. They come in the same order, so none is missed. */
async function marked(query: string, signal?: AbortSignal, order?: Order, rows?: number) {
  const [found, unsuitable] = await Promise.all([
    answer(query, FIELDS, signal, order, rows),
    answer(`${query} AND ${UNSUITABLE_QUERY}`, ['identifier'], signal, order, rows),
  ]);
  const those = new Set(unsuitable.docs.map(doc => doc.identifier));
  const items = booksOf(found.docs.map(doc => (those.has(doc.identifier) ? { ...doc, collection: UNSUITABLE } : doc)));
  return { items, total: found.total };
}

/** The most popular books a query finds, and how many there are altogether. */
export const searchPage = (query: string, signal?: AbortSignal, rows?: number) =>
  marked(query, signal, 'downloads desc', rows);

/** The books people open most this week, of those a query finds. */
export async function openedMost(query: string): Promise<ItemRecord[]> {
  return (await marked(query, undefined, 'week desc', 100)).items;
}

/** The latest that a query finds. */
export async function justAdded(query: string): Promise<ItemRecord[]> {
  return (await marked(query, undefined, 'publicdate desc', 40)).items;
}

/** Which of these items people open most this week. */
export async function orderOfWeek(ids: readonly string[]): Promise<string[]> {
  const groups = Array.from({ length: Math.ceil(ids.length / AT_ONCE) }, (_, i) =>
    ids.slice(i * AT_ONCE, (i + 1) * AT_ONCE),
  );
  const fields = ['identifier', 'week', 'downloads'];
  const answers = await Promise.all(
    groups.map(group => answer(theseQuery(group), fields, undefined, 'week desc', group.length)),
  );
  const times = (doc: Record<string, unknown>, field: string) => Number(doc[field]) || 0;
  return answers
    .flatMap(({ docs }) => docs)
    .sort((a, b) => times(b, 'week') - times(a, 'week') || times(b, 'downloads') - times(a, 'downloads'))
    .map(doc => String(doc.identifier));
}

/** The archive refuses a question with more names in it than some fifty. */
const AT_ONCE = 30;

export const search = async (query: string, signal?: AbortSignal): Promise<ItemRecord[]> =>
  (await searchPage(query, signal)).items;

export const metadata = (itemId: string, signal?: AbortSignal) =>
  getJson<MetadataResponse>(`https://archive.org/metadata/${encodeURIComponent(itemId)}`, signal);

/** Words in square brackets with an address, or the number of one, behind them. */
const LINK = /!?\[(?!\^?\d+\])([^\]]*)\](?:\((?:[^()\s]|\([^()]*\))*(?:\s+"[^"]*")?\)|\[[^\]]*\])/g;

/** Open Library's descriptions are written in Markdown, by many hands. */
function plainText(markdown: string): string {
  const text = markdown
    .replace(/\r\n?/g, '\n')
    // What comes after a line across the page is where else the book can be found.
    .replace(/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$[\s\S]*/m, '')
    // "[1]: https://…" says where a link goes, which is no use once it's words.
    .replace(/^[ \t]*\[[^\]]+\]:[ \t]*\S.*$/gm, '')
    .replace(LINK, (link, words: string) => (link[0] === '!' ? '' : words))
    .replace(/[ \t]*\[\^?\d+\]/g, '')
    .replace(/(?<!\\)(\*{1,3})(?=[^\s*])([^*]+?)(?<=[^\s\\])\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}\\_])(_{1,3})(?=[^\s_])(.+?)(?<=[^\s\\])\1(?![\p{L}\p{N}_])/gu, '$2')
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]?)/gm, '')
    .replace(/\\([\\`*_{}[\]()#+.!>~-])/g, '$1')
    .replace(/^[ \t]*contains:[\s\S]*/im, '');
  return htmlToText(text)
    .replace(/\s*\(source\b[^)]*\)[\s.]*$/i, '')
    .trim();
}

/** What a book is about, from Open Library, the archive's own catalogue of every book. */
export async function aboutWork(work: string, signal?: AbortSignal): Promise<string> {
  if (!/^OL\d+W$/.test(work)) return '';
  const { description } = await getJson<{ description?: string | { value?: string } }>(
    `https://openlibrary.org/works/${work}.json`,
    signal,
  );
  const text = typeof description === 'object' ? description?.value : description;
  return plainText(text ?? '');
}
