import { EXPLICIT, MANGA, SAID } from './comicsLeftOut';
import { inEnglishLetters } from './letters';
import { otherSpellings } from './spellings';
import { LOOKUP_FIELDS, type LookupField, type MediaType } from './types';

/** The app is for books in English and Hindi. These are all the ways the archive writes that. */
const OURS = 'language:(eng OR english OR en OR hin OR hindi OR hi)';

/**
 * Keeps other languages out of a question. Many books don't say what language they're in, the best-known Hindi novels
 * among them, so where only marked ones will do, the question has to say so itself.
 */
export const withoutOtherLanguages = (query: string) =>
  query.includes(OURS) ? query : `${query} AND NOT (language:* AND NOT ${OURS})`;

/** Letters from Greek to Arabic, from Bengali to Mongolian, and those of East Asia. */
const OTHER_LETTERS = /[\u0370-\u08ff\u0980-\u1cff\u3040-\ud7ff\uf900-\ufaff\ufb1d-\ufdff\ufe70-\ufeff]/;

/** Whether a book shows by its title that it's in another language. One that says it's in ours may quote a word of it. */
export const looksForeign = ({ title, language }: { title: string; language: string | null }) =>
  OTHER_LETTERS.test(title) && !(language && /[a-z\u0900-\u097f]/i.test(title));

const IN_HINDI = 'language:(hin OR hindi OR hi)';

const FIELD: Record<LookupField, string> = { title: 'title', author: 'creator', subject: 'subject' };

/** Words that are in every other subject's name, and tell it from none. */
const SMALL = new Set('a an and as at by for from in into of on or the to with'.split(' '));

/** Everything that means something to Lucene is a space here, and its three words of command are ordinary words. */
const harmless = (text: string) =>
  text
    .replace(/[-+&|!(){}[\]^"~*?:\\/=<>]+/g, ' ')
    .replace(/\b(?:AND|OR|NOT)\b/g, word => word.toLowerCase())
    .replace(/\s+/g, ' ')
    .trim();

/** A word that's only punctuation is never found, and would leave the whole search with nothing. */
const wordsOf = (text: string) =>
  harmless(text)
    .split(/[\s,;]+/)
    .map(word => word.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ''))
    .filter(Boolean);

/** `unfinished`: someone is still typing, so the last word may be the beginning of one. */
export function searchQuery(
  keyword: string,
  filters: readonly LookupField[],
  kinds: readonly MediaType[],
  unfinished = false,
): string {
  const typed = wordsOf(keyword);
  const telling = typed.filter(word => !SMALL.has(word.toLowerCase()));
  const bySubject = filters.length === 1 && filters[0] === 'subject';
  const words = bySubject && telling.length > 0 ? telling : typed;
  if (words.length === 0) return '';
  const fields = (filters.length > 0 ? filters : LOOKUP_FIELDS).map(filter => FIELD[filter]);
  const inAny = (word: string) => `(${fields.map(field => `${field}:${word}`).join(' OR ')})`;
  const orMore = (ways: readonly string[], i: number) => {
    const isBegun = unfinished && i === words.length - 1;
    const all = ways.flatMap(way => [way, ...(isBegun ? [`${way}*`] : []), ...otherSpellings(way, isBegun)]);
    return all.length > 1 ? `(${[...new Set(all)].join(' OR ')})` : all[0];
  };
  const found = words.map((word, i) => inAny(orMore([word], i))).join(' ');
  const kind = kinds.length > 0 ? ` AND mediatype:(${kinds.join(' OR ')})` : '';
  const spelled = words.map(inEnglishLetters);
  if (spelled.every(ways => ways.length === 0)) return `${found}${kind}`;
  // The same words in English letters, but only for books in Hindi: राम isn't what an English book means by "ram".
  const either = words.map((word, i) => inAny(orMore([word, ...spelled[i]], i)));
  return `((${found}) OR (${either.join(' ')} AND (${IN_HINDI} OR (*:* AND NOT language:*))))${kind}`;
}

/** Everything by one person. Empty for a name without a letter in it. */
export function creatorQuery(creator: string): string {
  const name = harmless(creator);
  return /[\p{L}\p{N}]/u.test(name) ? `creator:(${name}) AND mediatype:(texts OR audio)` : '';
}

/**
 * Books to browse on one subject, from the archive's libraries. Anyone can add to the archive, and going by downloads
 * alone, what was put there last week under every subject there is would come first.
 */
export function subjectQuery(subject: string, kind: MediaType): string {
  if (subject === HINDI && kind === 'texts') return hindiBooksQuery;
  if (isComics(subject)) return comicsQuery(subject);
  const query = searchQuery(subject, ['subject'], [kind]);
  if (!query) return '';
  const uploads = kind === 'audio' ? 'opensource_audio' : 'opensource OR inlibrary OR printdisabled';
  return `${query} AND ${OURS} AND NOT collection:(${uploads})`;
}

/** Free copies of certain books, to read or to hear. Their titles and their authors both have to be right. */
export function copiesQuery(books: readonly { title: string; author: string }[]): string {
  const each = books.flatMap(({ title, author }) => {
    const all = wordsOf(title.replace(/['’]/g, ' '));
    const telling = all.filter(word => !SMALL.has(word.toLowerCase()) && word.length > 1);
    const words = telling.length > 0 ? telling : all;
    const [name] = wordsOf(author);
    if (words.length === 0 || !name) return [];
    const named = [name, ...otherSpellings(name)].join(' OR ');
    return `(title:(${words.join(' AND ')}) AND creator:(${named}))`;
  });
  return each.length === 0
    ? ''
    : `(${each.join(' OR ')}) AND (mediatype:texts OR collection:(librivoxaudio OR audio_bookspoetry)) AND ${NOT_LENT}`;
}

/** The same for comics, which seldom say who made them. A title of one word would find anything, so that one needs more. */
export function comicCopiesQuery(comics: readonly { title: string; author: string }[]): string {
  const each = comics.flatMap(({ title, author }) => {
    const all = wordsOf(title.replace(/['’]/g, ' '));
    const words = all.filter(word => !SMALL.has(word.toLowerCase()) && word.length > 1);
    if (words.length === 0) return [];
    const [name] = wordsOf(author);
    const sure = [...(name ? [`creator:(${name})`] : []), 'title:(manga OR comic OR comics OR graphic)'];
    const more = words.length === 1 ? ` AND (${sure.join(' OR ')})` : '';
    return `(title:(${words.join(' AND ')})${more})`;
  });
  return each.length === 0 ? '' : `(${each.join(' OR ')}) AND mediatype:texts AND ${NOT_LENT}`;
}

/* ---- Hindi ---- */

/** Novels, stories, plays and poems. Without these words, what's in Hindi is mostly scripture and horoscopes. */
const LITERATURE = 'उपन्यास OR कहानी OR कहानियाँ OR कहानियां OR कविता OR कविताएँ OR नाटक';
const IN_ENGLISH_LETTERS = 'upanyas OR kahani OR kahaniya OR kahaniyan OR natak OR kavita';
const CHILDREN =
  'children OR childrens OR kids OR bal OR baal OR bachchon OR panchatantra OR panchtantra OR birbal OR बाल OR बालसाहित्य ' +
  'OR बच्चों OR बच्चे OR पंचतंत्र OR पंचतन्त्र OR बीरबल';
/** Fairy tales read by one voice, which don't say who they're for. */
const FAIRY_TALES = 'चक्रधर';
/** What's for grown-ups may be there, but nothing that makes a child or a parent part of it. */
const FAMILY =
  'title:((chudai OR चुदाई OR sex OR सेक्स) AND (baap OR beti OR maa OR mummy OR sasur OR बाप OR बेटी OR माँ OR मां OR मम्मी OR ससुर))';
const FOR_ADULTS = `NOT title:(${CHILDREN}) AND NOT subject:(${CHILDREN}) AND NOT creator:(${FAIRY_TALES}) AND NOT ${FAMILY}`;
const NOT_LENT = 'NOT collection:(inlibrary OR printdisabled OR no-preview OR newspapers OR magazine_rack)';
const OFTEN = 'downloads:[500 TO 999999999]';

/** The chip for Hindi books stands among the subjects, but it's a language. */
export const HINDI = 'hindi';
const hindiBooksQuery = `mediatype:texts AND ${IN_HINDI} AND title:(${LITERATURE} OR ${IN_ENGLISH_LETTERS}) AND ${FOR_ADULTS} AND ${NOT_LENT}`;

/** Asked every two days, for what goes first on the shelves the app put together itself. */
export const WEEKLY = {
  /** Titles in English letters are mostly studies of novels, and not novels. */
  hindiBooks: `mediatype:texts AND ${IN_HINDI} AND format:"Text PDF" AND ${OFTEN} AND title:(${LITERATURE}) AND ${FOR_ADULTS} AND ${NOT_LENT}`,
  hindi:
    `mediatype:audio AND ${IN_HINDI} AND format:"VBR MP3" AND ${OFTEN} AND (title:(${LITERATURE} OR ${IN_ENGLISH_LETTERS} ` +
    `OR audiobook) OR subject:(${LITERATURE} OR ${IN_ENGLISH_LETTERS} OR audiobook OR audiobooks OR literature OR sahitya) ` +
    `OR collection:librivoxaudio) AND ${FOR_ADULTS}`,
};

/* ---- Books and audiobooks ---- */

/** Where recordings are of somebody reading, or of a play. */
const READ_ALOUD =
  'collection:(librivoxaudio OR audio_bookspoetry OR oldtimeradio OR hifidelity_audiobooks OR gutenberg)';
const SAYS_SO = 'audiobook OR audiobooks OR "audio book" OR "audio books"';
const SUNG = 'song OR songs OR bhajan OR bhajans OR music OR soundtrack OR गीत OR गाना OR गाने OR भजन';
/**
 * Most of what can be heard at the archive is music, and much of the rest are podcasts. What's in Hindi seldom says that it's
 * an audiobook, so there it's enough if it isn't sung.
 */
const AUDIOBOOKS =
  `(${READ_ALOUD} OR ((title:(${SAYS_SO}) OR subject:(${SAYS_SO}) OR ${IN_HINDI}) AND NOT collection:(podcasts OR audio_music ` +
  'OR hifidelity_soundtracks OR hifidelity_potpourri OR folksoundomy_podfic OR netlabels OR etree OR 78rpm OR ' +
  `album_recordings OR stream_only) AND NOT subject:(${SUNG} OR podcast OR podcasts OR podfic) AND NOT title:(${SUNG} OR podcast)))`;
/** Papers that are filed among the books. */
const PAPERS = 'usfederalcourts OR uspto OR manuals OR strategyguides OR newspapers';

export type Wanted = 'books' | 'audiobooks' | 'recordings';

/** What's found for someone who looks for a book, an audiobook, or whatever else can be heard. */
export function foundQuery(keyword: string, filters: readonly LookupField[], wanted: Wanted): string {
  const query = searchQuery(keyword, filters, [wanted === 'books' ? 'texts' : 'audio']);
  if (!query) return '';
  if (wanted === 'books') return `${query} AND NOT collection:(${PAPERS})`;
  return `${query} AND ${wanted === 'audiobooks' ? '' : 'NOT '}${AUDIOBOOKS}`;
}

/* ---- Comics ---- */

/** What the chips over the comics ask for, as if they were subjects. */
export const COMICS = { all: 'comics/all', hin: 'comics/hin', eng: 'comics/eng' } as const;
type Comics = (typeof COMICS)[keyof typeof COMICS];
export const isComics = (subject: string): subject is Comics => Object.values<string>(COMICS).includes(subject);

const NAMED = 'comic OR comics OR कॉमिक OR कॉमिक्स';
const HINDI_COMICS = `(${IN_HINDI} AND (collection:comics OR subject:(${NAMED}) OR title:(${NAMED})))`;
/** Of the English ones there are 18,000, so only those that are opened often. */
const IN_ENGLISH = 'language:(eng OR english OR en)';
const ENGLISH_COMICS = `(collection:comics AND ${IN_ENGLISH} AND downloads:[5000 TO 999999999])`;

/**
 * What someone who is still typing may be after: titles and names. Only what can be opened at once, and of what can be heard
 * only what was read aloud, as most of the archive's audio is music.
 */
export function suggestionQuery(typed: string): string {
  const query = searchQuery(typed, ['title', 'author'], [], true);
  return query && `${query} AND (mediatype:texts OR collection:(librivoxaudio OR audio_bookspoetry)) AND ${NOT_LENT}`;
}

/** The comics among what a search for books finds, also those that are seldom opened. */
export function comicsNamedQuery(keyword: string, filters: readonly LookupField[]): string {
  const query = searchQuery(keyword, filters, ['texts']);
  const isComic = `(collection:comics OR subject:(${NAMED}) OR title:(${NAMED}))`;
  return query && `${query} AND ${isComic} AND ${suitable([...EXPLICIT, ...MANGA])}`;
}

function comicsQuery(which: Comics): string {
  const kinds = {
    [COMICS.all]: `(${HINDI_COMICS} OR ${ENGLISH_COMICS})`,
    [COMICS.hin]: HINDI_COMICS,
    [COMICS.eng]: ENGLISH_COMICS,
  };
  return `mediatype:texts AND ${kinds[which]} AND ${suitable([
    ...EXPLICIT,
    ...MANGA,
  ])} AND NOT collection:(manga OR manga_unsorted OR manga_library)`;
}

/** With pages to read, and nothing that says it's explicit. */
const suitable = (words: readonly string[]) =>
  `format:"Single Page Processed JP2 ZIP" AND NOT subject:(${words.map(quoted).join(' OR ')}) AND NOT description:(` +
  `${SAID.map(quoted).join(' OR ')}) AND NOT collection:(manga_novels OR inlibrary OR printdisabled OR no-preview)`;

/**
 * Series that were uploaded since the app's own were chosen, for the shelf of comics. Asked every two days. Each issue comes
 * with some thirteen files, and the list of more than 1500 takes a phone too long to go through.
 */
const SINCE = 'files_count:[45 TO 1500] AND addeddate:[2026-07-01 TO null]';
const often = (times: number) => `downloads:[${times} TO 999999999]`;
export const newSeriesQuery = () => ({
  comics:
    `mediatype:texts AND ((${HINDI_COMICS} AND ${often(100)}) OR (collection:comics AND ${IN_ENGLISH} AND ${often(
      300,
    )})) ` + `AND ${SINCE} AND ${suitable([...EXPLICIT, ...MANGA])}`,
  /** Only the ones that are known by name are of use. */
  manga:
    `mediatype:texts AND ${IN_ENGLISH} AND (collection:(manga OR manga_unsorted OR manga_library) OR title:manga OR ` +
    `subject:manga) AND ${often(100)} AND ${SINCE} AND ${suitable(EXPLICIT)}`,
});

const quoted = (words: string) => (words.includes(' ') ? `"${words}"` : words);

export const theseQuery = (ids: readonly string[]) => `identifier:(${ids.map(id => `"${id}"`).join(' OR ')})`;

/** Subjects that say outright what isn't for every shelf, whatever its title says. */
export const TELLING =
  'antarvasna OR antarvasnamp3 OR kamvasna OR kamukta OR chudai OR "sex story" OR "sex stories" OR "sex kahani" OR ' +
  '"erotic audio" OR "audio porn" OR "phone sex"';

/** More of them, which no question for the home pages has room for. */
export const SAYING =
  'erotica OR porn OR porno OR hentai OR nsfw OR softcore OR xxx OR pornstar OR ' +
  '"adult comics" OR "adult magazine" OR "adult magazines" OR "erotic stories" OR "erotic fiction" OR "savita bhabhi"';

/** What's opened often but doesn't belong on the home pages. */
const LEFT_OUT = [
  // In Urdu, though marked as English.
  ...['Surah-al-waqiah', 'quran-roman-urdu-hindi'],
  // Nothing to read: one that falls apart, lists of words, bundles, a manual for the police, pictures of an accident.
  ...['theprojectgutenb41450gut', 'mobymultiplelang03206gut', 'ddf_20220304', '340freeoccultbooks'],
  ...['AtlantaPoliceDepartmentPolicyManualHTML', 'byford-dolphin'],
  // Explicit, with children in them.
  ...['mysecretlifevolu30360gut', 'forbiddenfruitlu28520gut', 'theromanceoflust30254gut'],
];
const others = `NOT identifier:(${LEFT_OUT.map(id => `"${id}"`).join(' OR ')})`;

/**
 * Where the home pages get what people open most: the archive's books, whoever put them there, those of Project
 * Gutenberg among them, and LibriVox's recordings. What only the archive's own page can open stays out, and so do papers
 * that aren't books. Nothing above 4 GB is a book either, but somebody's whole library. Going only by what's been opened
 * often before, the archive answers in two seconds instead of forty.
 */
export const POPULAR = {
  'archive-books':
    `mediatype:texts AND ${OURS} AND ${others} AND format:EPUB AND downloads:[50000 TO 999999999] AND NOT ` +
    'collection:(inlibrary OR printdisabled OR no-preview OR usfederalcourts OR newspapers OR magazine_rack OR manuals OR ' +
    'uspto OR publicsafetycode OR strategyguides OR comics OR manga_library) AND item_size:[0 TO 4000000000] ' +
    `AND NOT title:(collection OR collections) AND NOT subject:(${TELLING})`,
  'gutenberg-books': `mediatype:texts AND ${OURS} AND ${others} AND collection:gutenberg`,
  'librivox-recordings': `mediatype:audio AND ${OURS} AND collection:librivoxaudio`,
};

/** What LibriVox's readers have just finished. There are a few every day. */
export const NEWEST = { 'librivox-new': POPULAR['librivox-recordings'] };
