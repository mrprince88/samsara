import type { SQLBatchTuple } from '@op-engineering/op-sqlite';
import { articlesApi } from '../config';
import { isSubject, subjectFor, SUBJECTS, type Subject } from '../theme/subjects';
import { isCompleted } from './completed';
import { all, first, getValue, setValue, useLive, write, writeBatch } from './db';
import { placeLinks, readArticle, type Block } from './epub';
import { getJson } from './http';
import type { PageCopy } from './pageCopy';
import { decodeEntities, MONTHS, plainWords } from './text';

export interface Article {
  id: string;
  title: string;
  /** A line or two from its publisher. Empty if there are none. */
  about: string;
  link: string;
  subject: Subject;
  source: string;
  /** When it came out. Zero if nobody says, as for the essays on the curated lists. */
  at: number;
  /** Where its publisher has a picture for it. `pictureOf` says whether it can be shown. */
  picture: string | null;
}

/** An article as the list has it. */
interface Listed {
  id: string;
  title: string;
  description: string | null;
  link: string;
  imageUrl: string | null;
  category: string | null;
  publishedAt: string;
  source: { name: string };
}

interface Page {
  items: Listed[];
  total: number;
}

/* ---- Asking for them ---- */

/** As many as the list gives at a time. */
const EACH = 50;
/** Far more than there has ever been. */
const MOST_PAGES = 40;

const askPage = (page: number, signal?: AbortSignal) =>
  getJson<Page>(`${articlesApi}/feed?page=${page}&limit=${EACH}`, signal);

/** "The post … appeared first on Nautilus.", "- by Ann Smith Read on Aeon" and "Read more" say nothing about an article. */
const TAIL =
  /\s*(?:the post .{0,300} appeared first on .{0,80}|[-–—] by .{1,120} (?:read|watch) on .{1,40}|(?:continue reading|read more)\W*)$/i;

export const tidyAbout = (text: string | null) =>
  decodeEntities(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(TAIL, '')
    .trim();

function read(listed: Listed): Article | null {
  const at = Date.parse(listed.publishedAt);
  const title = decodeEntities(listed.title ?? '').trim();
  if (!listed.id || !title || !/^https:\/\//.test(listed.link) || !isSubject(listed.category) || !at) return null;
  return {
    id: listed.id,
    title,
    about: tidyAbout(listed.description),
    link: listed.link,
    subject: listed.category,
    source: listed.source.name,
    at,
    picture: listed.imageUrl,
  };
}

const readAll = (page: Page) => page.items.flatMap(listed => read(listed) ?? []);

const storing = (article: Article): SQLBatchTuple => [
  'INSERT OR REPLACE INTO articles VALUES (?,?,?,?,?,?,?,?,?)',
  [
    article.id,
    article.title,
    article.about,
    article.link,
    article.subject,
    article.source,
    article.at,
    article.picture,
    plainWords([article.title, article.source, article.subject, article.about].join(' ')),
  ],
];

/**
 * Brings the phone's list up to date. What's no longer listed goes, unless someone saved it, the phone still has its text,
 * or it's one of `keep`.
 */
export async function fetchArticles(keep: readonly string[], signal?: AbortSignal): Promise<void> {
  const newest = await askPage(1, signal);
  const articles = readAll(newest);
  if (articles.length === 0) throw new Error('The list of articles is empty.');
  const pages = Math.min(Math.ceil(newest.total / EACH), MOST_PAGES);
  const others = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => askPage(i + 2, signal)));
  articles.push(...others.flatMap(readAll));
  const ids = [...new Set([...articles.map(({ id }) => id), ...keep])];
  await writeBatch(
    ['articles', 'article_marks', 'article_texts'],
    [
      ...articles.map(storing),
      dropOldTexts(Date.now()),
      [
        `DELETE FROM articles WHERE id NOT IN (SELECT value FROM json_each(?))
          AND id NOT IN (SELECT id FROM article_marks WHERE savedAt IS NOT NULL)
          AND id NOT IN (SELECT id FROM completed)
          AND id NOT IN (SELECT id FROM article_texts WHERE json <> 'null')`,
        [JSON.stringify(ids)],
      ],
      ...['article_marks', 'article_texts'].map(
        (table): SQLBatchTuple => [
          `DELETE FROM ${table} WHERE id NOT IN (SELECT id FROM articles UNION SELECT id FROM entries)`,
        ],
      ),
    ],
  );
}

/* ---- What the phone has ---- */

const ARTICLE = 'id, title, about, link, subject, source, at, picture';

export const getArticle = (id: string): Article | null =>
  first<Article>(`SELECT ${ARTICLE} FROM articles WHERE id = ?`, [id]) ?? getEssay(id);

/** An essay on the curated lists, which is read the same way. */
function getEssay(id: string): Article | null {
  const essay = first<{ title: string; creator: string | null; links: string; section: string }>(
    `SELECT title, creator, links, section FROM entries JOIN entry_places USING (id)
      WHERE entries.id = ? AND entries.kind = 'essay' ORDER BY place LIMIT 1`,
    [id],
  );
  const [link] = essay ? (JSON.parse(essay.links) as { url: string }[]) : [];
  if (!essay || !link) return null;
  const { title, creator, section } = essay;
  const source = creator ?? link.url.replace(/^https?:\/\/(?:www\.)?|\/.*$/g, '');
  return { id, title, about: '', link: link.url, subject: subjectFor(section), source, at: 0, picture: null };
}

export const allArticles = (): Article[] => all<Article>(`SELECT ${ARTICLE} FROM articles ORDER BY at DESC, id`);

/** Those of them that the phone has. */
export const allArticlesById = (ids: readonly string[]): Map<string, Article> =>
  new Map(
    all<Article>(`SELECT ${ARTICLE} FROM articles WHERE id IN (SELECT value FROM json_each(?))`, [
      JSON.stringify(ids),
    ]).map(article => [article.id, article]),
  );

export const useArticle = (id: string): Article | null => useLive(['articles', 'entries'], () => getArticle(id), [id]);

/** These articles, in this order. */
export function useArticles(ids: readonly string[]): Article[] {
  return useLive(['articles'], () => ids.flatMap(id => getArticle(id) ?? []), [ids]);
}

const articlesOn = (subject: Subject) =>
  all<Article>(`SELECT ${ARTICLE} FROM articles WHERE subject = ? ORDER BY at DESC, id`, [subject]);

export const useArticlesOn = (subject: Subject): Article[] =>
  useLive(['articles'], () => articlesOn(subject), [subject]);

/** How many there are on each subject. */
export const useSubjectCounts = (): Record<Subject, number> =>
  useLive(
    ['articles'],
    () => {
      const rows = all<{ subject: Subject; count: number }>(
        'SELECT subject, COUNT(*) AS count FROM articles GROUP BY subject',
      );
      const counts = new Map(rows.map(({ subject, count }) => [subject, count]));
      return Object.fromEntries(SUBJECTS.map(subject => [subject, counts.get(subject) ?? 0])) as Record<
        Subject,
        number
      >;
    },
    [],
  );

/** What has every word in it, those with the words in their title first. */
export function findArticles(term: string): Article[] {
  const words = plainWords(term).match(/[\p{L}\p{N}']+/gu) ?? [];
  if (words.length === 0) return [];
  const found = all<Article>(
    `SELECT ${ARTICLE} FROM articles WHERE ${words
      .map(() => 'instr(plain, ?) > 0')
      .join(' AND ')} ORDER BY at DESC, id`,
    words,
  );
  const inTitle = (article: Article) => words.every(word => plainWords(article.title).includes(word));
  return [...found.filter(inTitle), ...found.filter(article => !inTitle(article))];
}

/* ---- What someone did with them ---- */

interface Mark {
  savedAt: number | null;
  part: number;
}

const markOf = (id: string) => first<Mark>('SELECT savedAt, part FROM article_marks WHERE id = ?', [id]);

export const saveArticle = (id: string, save: boolean, now = Date.now()): void =>
  write(
    'article_marks',
    `INSERT INTO article_marks (id, savedAt) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET savedAt = excluded.savedAt`,
    [id, save ? now : null],
  );

export const useIsSaved = (id: string): boolean => useLive(['article_marks'], () => Boolean(markOf(id)?.savedAt), [id]);

/** What's bookmarked of them, and since when. */
export const useSavedArticles = (): { at: number; article: Article }[] =>
  useLive(
    ['articles', 'article_marks'],
    () =>
      all<Article & { savedAt: number }>(
        `SELECT ${ARTICLE}, savedAt FROM articles JOIN article_marks USING (id) WHERE savedAt IS NOT NULL`,
      ).map(({ savedAt, ...article }) => ({ at: savedAt, article })),
    [],
  );

/** How much of an article has been read, from 0 to 1. */
export const partRead = (id: string): number => markOf(id)?.part ?? 0;
export const usePartRead = (id: string): number => useLive(['article_marks'], () => partRead(id), [id]);

export const keepPart = (id: string, part: number): void =>
  write(
    'article_marks',
    'INSERT INTO article_marks (id, part) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET part = excluded.part',
    [id, part],
  );

/** From here on an article counts as begun, and as read. */
export const BEGUN = 0.03;
export const FINISHED = 0.95;

const isRead = (id: string) => partRead(id) >= FINISHED || isCompleted(id);

/** The ones that have been read here to their end. */
export const readToTheEnd = (): Set<string> =>
  new Set(all<{ id: string }>('SELECT id FROM article_marks WHERE part >= ?', [FINISHED]).map(({ id }) => id));

/**
 * What to read after an article: the next of the day's if it's one of those, and otherwise the next older one on its
 * subject. One that has been read or completed already is passed over.
 */
export function articleAfter(id: string, today: readonly string[]): Article | null {
  const at = today.indexOf(id);
  const rest = at < 0 ? [] : [...today.slice(at + 1), ...today.slice(0, at)];
  const next = rest.find(other => !isRead(other));
  if (next) return getArticle(next);
  const article = getArticle(id);
  if (!article) return null;
  if (!article.at) return essayAfter(id);
  const others = articlesOn(article.subject).filter(other => other.id !== id && !isRead(other.id));
  return others.find(other => other.at <= article.at) ?? others[0] ?? null;
}

/** The next essay in the same section of someone's list that they haven't read, and after the last one the first again. */
function essayAfter(id: string): Article | null {
  const section = all<{ id: string }>(
    `SELECT id FROM entry_places
      WHERE kind = 'essay' AND (list, section) = (SELECT list, section FROM entry_places WHERE id = ? LIMIT 1)
      ORDER BY place`,
    [id],
  );
  const at = section.findIndex(essay => essay.id === id);
  const next = [...section.slice(at + 1), ...section.slice(0, Math.max(0, at))].find(essay => !isRead(essay.id));
  return next ? getArticle(next.id) : null;
}

/* ---- Its text ---- */

export interface ArticleText {
  /** Empty if the website doesn't say. */
  author: string;
  blocks: Block[];
  /** It's from the archive's copy, as its website doesn't have it any more. */
  copy?: PageCopy;
}

/** What stood over an ad that isn't there. */
const AD_LABEL = /^(?:advertisements?|ad|sponsored)$/i;

/** What the reader shows of a website's text. Titles are repeated at its beginning, and lines are left over at its end. */
export function textOf(html: string, author: string, title: string): ArticleText {
  const all = readArticle(html);
  const blocks = all.filter(block => !('text' in block && AD_LABEL.test(block.text.trim())));
  const [top] = blocks;
  if (top?.type === 'heading' && plainWords(top.text) === plainWords(title)) blocks.shift();
  while (blocks[blocks.length - 1]?.type === 'rule') blocks.pop();
  // What has gone from above a place has moved it up.
  const stays = new Set(blocks);
  const moved = placeLinks(blocks, place => all.slice(0, Number(place)).filter(block => stays.has(block)).length);
  return { author: author.replace(/^by\s+/i, ''), blocks: moved };
}

/**
 * An article that has been opened isn't fetched again for a week, and can be read without a connection. Null if its
 * website asked for a subscription instead, and undefined if the phone has nothing.
 */
export function keptText(id: string): ArticleText | null | undefined {
  const kept = first<{ json: string }>('SELECT json FROM article_texts WHERE id = ?', [id]);
  return kept ? (JSON.parse(kept.json) as ArticleText | null) : undefined;
}

/** Null for one that only its website shows. */
export const keepText = (id: string, text: ArticleText | null, now = Date.now()): void =>
  write('article_texts', 'INSERT OR REPLACE INTO article_texts VALUES (?,?,?)', [id, JSON.stringify(text), now]);

const A_WEEK = 7 * 24 * 60 * 60 * 1000;

/** The text of a saved article stays for as long as it's saved. */
const dropOldTexts = (now: number): SQLBatchTuple => [
  `DELETE FROM article_texts WHERE at < ?
    AND (json = 'null' OR id NOT IN (SELECT id FROM article_marks WHERE savedAt IS NOT NULL))`,
  [now - A_WEEK],
];

/** What was read in the last few articles that were left before it was certain that everyone gets it. */
const early = new Map<string, ArticleText>();
const MOST_EARLY = 5;

export const earlyText = (id: string): ArticleText | null => early.get(id) ?? null;

export function keepEarly(id: string, text: ArticleText | null): void {
  early.delete(id);
  if (text) early.set(id, text);
  if (early.size > MOST_EARLY) early.delete(early.keys().next().value!);
}

/** Two to four words that each begin with a capital: "Henry David Thoreau", "Ludwig van Beethoven". */
const NAME = /\p{Lu}[\p{L}.'’-]+(?: (?:(?:de|da|von|van|der|la|le|du) )*\p{Lu}[\p{L}.'’-]*){1,3}/gu;
/** How often someone has to come up for an article to be about them. */
const OFTEN = 3;

/** The people an article keeps coming back to, the most often named first. */
export function peopleIn(title: string, text: ArticleText): string[] {
  const words = [title, ...text.blocks.flatMap(block => (block.type === 'text' ? [block.text] : []))].join('\n');
  const names = new Set(
    Array.from(words.matchAll(NAME), ([name]) => name.replace(/['’]s$/, '').replace(/[.'’-]+$/, '')),
  );
  const times = (name: string) => words.split(name.slice(name.lastIndexOf(' ') + 1)).length - 1;
  return [...names]
    .filter(name => name !== text.author)
    .map(name => ({ name, count: times(name) }))
    .filter(({ count }) => count >= OFTEN)
    .sort((a, b) => b.count - a.count)
    .map(({ name }) => name);
}

/* ---- When it came out ---- */

const DAY = 24 * 60 * 60 * 1000;
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** "Today", "Yesterday", "24 December", and for older ones "June 1862". */
export function sayWhen(at: number, now = Date.now()): string {
  const days = Math.round((midnight(now) - midnight(at)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const date = new Date(at);
  const month = MONTHS[date.getMonth()];
  return days < 330 ? `${date.getDate()} ${month}` : `${month} ${date.getFullYear()}`;
}

/** Where it's from, and when that was if somebody knows. */
export const originOf = (article: Article) =>
  article.at ? `${sourceOf(article)} · ${sayWhen(article.at)}` : sourceOf(article);

/** Films are for watching, so there's nothing in them for the reader. */
export const isFilm = ({ link }: Pick<Article, 'link'>) => /^https:\/\/[^/]+\/videos?\//.test(link);

export const sourceOf = (article: Article) => (isFilm(article) ? `${article.source} video` : article.source);

/** "theatlantic.com" */
export const siteOf = (link: string) => /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(link)?.[1].toLowerCase() ?? '';

const ASKING = 'articles/asking';

/** Does this website ask its readers to subscribe? It counts as one that does if it did the last time. */
export const asksReaders = (link: string) => asking().includes(siteOf(link));

const asking = () => getValue<string[]>(ASKING, ['newyorker.com', 'theatlantic.com']);

export function keepAsking(link: string, asks: boolean): void {
  const site = siteOf(link);
  const sites = asking();
  if (sites.includes(site) !== asks) setValue(ASKING, asks ? [...sites, site] : sites.filter(other => other !== site));
}

/* ---- Its picture ---- */

/** About as wide as a phone, and about as wide as a picture in a list, in dots. */
const WIDTHS = { large: 960, small: 240 };

/**
 * The address of a picture in the size it's needed in, or null where it's better drawn. Publishers' own can be 30 MB of
 * moving pictures, or larger than any screen. Most have smaller ones for whoever asks. The Atlantic doesn't, so its
 * pictures are for the top of an article and not for a list of a hundred.
 */
export function pictureOf(picture: string | null, size: keyof typeof WIDTHS): string | null {
  if (!picture || !/^https:\/\/[^?#]+\.(?:jpe?g|png|webp)(?:[?#]|$)/i.test(picture)) return null;
  const width = WIDTHS[size];
  switch (siteOf(picture)) {
    case 'media.newyorker.com':
      return picture.replace('/master/pass/', `/master/w_${width},c_limit/`);
    case 'images.aeonmedia.co':
      return picture.replace(/([?&]width=)\d+/, `$1${width}`);
    case 'lede-admin.nautil.us':
      return picture.replace(/([?&]w=)\d+/, `$1${width}`);
    case 'webapi.project-syndicate.org':
      return size === 'small' ? picture.replace('.16-9-xlarge.', '.16-9-small.') : picture;
    default:
      return size === 'small' ? null : picture;
  }
}

/* ---- Today's ---- */

/** As many as someone might finish in a day: one on each subject. */
export const A_DAY = SUBJECTS.length;
/** How many of the newest are looked at for one from a publisher who isn't there yet. */
const AMONG = 6;

/**
 * One article on each subject, the newest that hasn't been shown before. Where there's a choice, the publishers take turns.
 * A subject with nothing new gives its place to the newest of any other. `day` says which subject goes first.
 */
export function chooseToday(articles: readonly Article[], shown: ReadonlySet<string>, day: number): Article[] {
  const newest = articles.filter(article => !isFilm(article)).sort((a, b) => b.at - a.at);
  const fresh = newest.filter(({ id }) => !shown.has(id));
  const chosen: Article[] = [];
  const times = (source: string) => chosen.filter(article => article.source === source).length;
  const take = (from: readonly Article[]) => {
    const among = from.filter(article => !chosen.includes(article)).slice(0, AMONG);
    const fewest = Math.min(...among.map(({ source }) => times(source)));
    const next = among.find(({ source }) => times(source) === fewest);
    if (next) chosen.push(next);
  };
  const first = ((day % A_DAY) + A_DAY) % A_DAY;
  for (let i = 0; i < A_DAY; i++) {
    const subject = SUBJECTS[(first + i) % A_DAY];
    take(fresh.filter(article => article.subject === subject));
  }
  while (chosen.length < A_DAY && chosen.length < fresh.length) take(fresh);
  while (chosen.length < A_DAY && chosen.length < newest.length) take(newest);
  return chosen;
}
