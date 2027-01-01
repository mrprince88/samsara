import { drawnCover, type Motif } from '../theme/jackets';
import type { Entry, EntryKind, EntryLink, Placed } from './lists';
import { shortTitle } from './text';

/** What entries of the curated lists are called, and what they look like. */

interface Kind {
  name: string;
  /** What several are called. */
  many: string;
  sign: 'book' | 'article' | 'watch' | 'audio';
  /** How high its picture is for its width. */
  shape: number;
}

const POSTER = 1.48;
const WIDE = 9 / 16;
const kind = (name: string, many: string, sign: Kind['sign'], shape: number): Kind => ({
  name,
  many,
  sign,
  shape,
});

export const KIND: Record<EntryKind, Kind> = {
  book: kind('Book', 'books', 'book', POSTER),
  comic: kind('Comic', 'comics', 'book', POSTER),
  manga: kind('Manga', 'manga', 'book', POSTER),
  essay: kind('Essay', 'essays', 'article', 1),
  film: kind('Film', 'films', 'watch', POSTER),
  tv: kind('Series', 'shows', 'watch', POSTER),
  anime: kind('Anime', 'anime', 'watch', POSTER),
  doc: kind('Documentary', 'documentaries', 'watch', POSTER),
  talk: kind('Talk', 'talks', 'watch', WIDE),
  podcast: kind('Podcast', 'podcasts', 'audio', 1),
};

/** "1 book", "160 books" */
export const manyOf = (of: EntryKind, count: number): string =>
  `${count} ${count === 1 ? KIND[of].name.toLowerCase() : KIND[of].many}`;

/** Drawn covers in these colours and shapes, one section after the other. Straw and pink are too light to stand in a row. */
const LOOKS: readonly [colours: number, motif: Motif][] = [
  [4, 'waves'],
  [3, 'rings'],
  [5, 'sun'],
  [2, 'bars'],
  [1, 'arch'],
  [0, 'moon'],
  [9, 'hills'],
  [8, 'steps'],
];

const numberOf = (text: string) => {
  let hash = 7;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
};

/** One drawing for each section, so that what belongs together looks like it. */
const drawnFor = (section: string, words = section): string => {
  const [colours, motif] = LOOKS[numberOf(section) % LOOKS.length];
  return drawnCover(colours, motif, words);
};

/** Its own picture, or a drawn cover with its name. */
export const pictureFor = ({ cover, title }: Pick<Entry, 'cover' | 'title'>): string => cover ?? drawnFor(title);

/** The same picture, large enough for a whole page. Not every website keeps one. */
export const wholePage = (cover: string): string =>
  cover
    .replace(/_UX\d+_(?=\.\w+$)/, '_UX1000_')
    .replace(/\/mqdefault\.jpg$/, '/maxresdefault.jpg')
    .replace('-0-230-0-345-crop', '-0-1000-0-1500-crop');

const SHOWS_IT = /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be|vimeo\.com|pbs\.org)\//i;

/** Where it can be seen or heard right away, and not only read about. */
export function playsAt({ kind: of, links }: Pick<Entry, 'kind' | 'links'>): EntryLink | null {
  // A talk or a podcast is on the web itself, wherever its link leads.
  if (of === 'talk' || of === 'podcast') return links[0] ?? null;
  if (KIND[of].sign !== 'watch') return null;
  return links.find(({ name, url }) => /^watch\b/i.test(name) || SHOWS_IT.test(url)) ?? null;
}

/** Its page in Nuvio, which knows films and shows by their number at IMDb. Talks and podcasts aren't there. */
export function nuvioLink({ kind: of, links, episodes }: Pick<Entry, 'kind' | 'links' | 'episodes'>): string | null {
  if (KIND[of].sign !== 'watch' || of === 'talk') return null;
  const numbers = links.map(({ url }) => /^https?:\/\/(?:\w+\.)?imdb\.com\/title\/(tt\d+)/.exec(url)?.[1]);
  const number = numbers.find(Boolean);
  if (!number) return null;
  // Letterboxd has films only, those among the anime too.
  const isFilm = links.some(({ name }) => name === 'Letterboxd');
  const isSeries = of === 'tv' || (of === 'anime' ? !isFilm : (episodes ?? 0) > 1);
  return `nuvio://meta?type=${isSeries ? 'series' : 'movie'}&id=${number}`;
}

/** What lights a page with it: its colour where that's known, as its picture needn't be looked at then. */
export const lightOf = (entry: Pick<Entry, 'id' | 'colour' | 'cover' | 'title'>) => ({
  key: entry.id,
  picture: entry.colour ?? pictureFor(entry),
});

/** "8.3", as its website has it. */
export const scoreOf = ({ score }: Pick<Entry, 'score'>): string | null => (score ? score.toFixed(1) : null);

/** Whose number that is. */
export const scoredBy = ({ kind: of, links }: Pick<Entry, 'kind' | 'links'>): string | null => {
  const names = links.map(({ name }) => name);
  if (of === 'book' || of === 'comic') return names.includes('Goodreads') ? 'Goodreads' : null;
  return ['IMDb', 'AniList'].find(name => names.some(one => one.startsWith(name))) ?? null;
};

/** What the main button of its page opens. */
export const opensAt = (entry: Pick<Entry, 'kind' | 'links' | 'episodes'>, hasNuvio: boolean): string | null =>
  (hasNuvio ? nuvioLink(entry) : null) ?? playsAt(entry)?.url ?? null;

/** What stands under its title: who made it, or when it came out. */
export const lineFor = ({ creator, year, kind: of }: Pick<Entry, 'creator' | 'year' | 'kind'>): string =>
  (KIND[of].sign === 'watch' && year ? String(year) : creator) ?? (year ? String(year) : KIND[of].name);

/** What a screen reader says for it. */
export function entryLabel(entry: Placed, signed = false): string {
  const { title, creator, kept, free, aloud } = entry;
  return [
    title,
    creator,
    KIND[entry.kind].name,
    signed && 'curated',
    kept && 'bookmarked',
    free ? 'free to read' : aloud ? 'free to listen to' : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * Where to look for a book that isn't free to read. Two catalogues of libraries: one lends books itself, and the other
 * knows who near by has them. All they're asked for is its title and its first author.
 */
export function librariesFor({ title, creator }: Pick<Entry, 'title' | 'creator'>) {
  const author = (creator ?? '').split(/,|&| and | with /)[0];
  const words = `${shortTitle(title)} ${author}`.replace(/[^\p{L}\p{M}\p{N}']+/gu, ' ').trim();
  const about = encodeURIComponent(words);
  return [
    { name: 'Open Library', note: 'Borrow it online', url: `https://openlibrary.org/search?q=${about}` },
    { name: 'WorldCat', note: 'Libraries near you', url: `https://search.worldcat.org/search?q=${about}` },
  ];
}
