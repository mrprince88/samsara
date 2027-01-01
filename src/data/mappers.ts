import { sortKey, toIssues } from './issues';
import { dressed, isOwnComic, setsOf } from './ours';
import { htmlToText } from './text';
import { authorInTitle, tidyDescription, tidyNames, tidyPublisher, tidySubjects, tidyTitle, yearOf } from './tidy';
import type { BookFile, Item, ItemDetail, ItemRecord, Side } from './types';

/**
 * In order of preference, for a phone that plays over a mobile connection. MP3 comes first: every phone plays it, and
 * it can begin anywhere in a file from what has arrived so far. AAC sounds as good for its size, but some files only
 * say at their very end how to read them. Ogg is rarely better than the MP3 it stands beside, and an hour of FLAC or
 * WAV is hundreds of megabytes that nobody can hear in a voice.
 */
export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'm4b', 'aac', 'opus', 'ogg', 'oga', 'flac', 'wav'];

/** Books that come as a web page or plain text. */
export const TEXT_EXTENSIONS = ['htm', 'html', 'txt'];

export const isAudioFile = (file: Pick<BookFile, 'extension'>) => AUDIO_EXTENSIONS.includes(file.extension);

export const isAudioType = (mediaType: string | null | undefined): mediaType is 'audio' => mediaType === 'audio';

export const sideOf = (mediaType: string | null | undefined): Side => (isAudioType(mediaType) ? 'listen' : 'read');

/** archive.org returns a bare string for one value and an array for several. */
export function asList(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter(part => part !== null && part !== undefined && typeof part !== 'object')
    .map(part => String(part).trim())
    .filter(Boolean);
}

export const coverUrl = (itemId: string) => `https://archive.org/services/img/${itemId}`;

const EXTENSION = /\.([a-z0-9]{1,8})$/i;

export function extensionOf(name: string): string {
  return EXTENSION.exec(name)?.[1].toLowerCase() ?? '';
}

export function withoutExtension(name: string): string {
  return name.replace(EXTENSION, '');
}

/** "754.2", "12:34" and "1:02:03" all occur in the wild. */
export function parseDuration(length: string | null | undefined): number {
  const text = length?.trim() ?? '';
  if (!/^\d+(?::\d+){0,2}(?:\.\d+)?$/.test(text)) return 0;
  return Math.floor(text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0));
}

/** The catalogue has "13:06:44" and "45:30", but also "16:31.09", which is sixteen and a half hours. */
export function parseRuntime(runtime: unknown): number | null {
  const [text = ''] = asList(runtime);
  return parseDuration(text.trim().replace(/^(\d+:[0-5]\d)\.([0-5]\d)$/, '$1:$2')) || null;
}

/** Who made a book and what it's called, as a reader would put it. */
export function nameBook(
  title: string,
  creators: string[],
  language?: string | null,
): { title: string; creators: string[] } {
  const names = tidyNames(creators);
  const tidied = tidyTitle(title, names, language);
  const inside = names.length === 0 ? authorInTitle(tidied) : null;
  if (!inside) return { title: tidied, creators: names };
  return { title: tidyTitle(inside.title, [inside.name], language), creators: [inside.name] };
}

/* ---- What isn't for every shelf ---- */

const STORIES = 'stor(?:y|ies)|tales?|fiction|novels?|comics?|magazines?|confessions?|fantas(?:y|ies)';
const PICTURES = 'pics?|pictures?|photos?|videos?|films?|movies?|clips?';
const WOMEN = 'girls?|teens?|moms?|wives|wife|housewi(?:fe|ves)|aunt(?:y|ies)|bhabh?is?|milfs?';
const KAHANI = 'kahaa?n(?:i|iy+a+n?|iyon?|ia+n?)|katha(?:ye|yen)?';
const HER = 'bhabh?i|aunt[iy]|saa?li|beh[ae]?n|bah[ae]n|didi|maa|mami|chaa?chi|biwi|beti|padosan';
const HIM = 'bhai|devar|jeth|sasur|abbu|papa|pati|mard|dost|naukar';
/** The same in Hindi's own letters, without the dots and marks that `isExplicit` takes off. */
const KAHANI_HINDI = 'कहानी|कहानियां|कहानियों|कहानिया|कथा|कथाएं|किस्सा|किस्से|स्टोरी|स्टोरीज';
const FILM_HINDI = 'वीडियो|विडियो|फिल्म|फिल्में|मूवी|फोटो|चैट';

/**
 * Titles that say outright what they're for. "Sex" by itself isn't one: it's also in Havelock Ellis, in botany and in
 * parish registers. It's the word beside it that tells. These are matched against small letters and single spaces.
 */
const EXPLICIT = [
  'porno?|pornstars?|erotica|hentai|my secret life|milfs?|bdsm|femdom|sexcapades|blow ?jobs?|hand ?jobs?|gang ?bangs?|cum ?shots?|creampies?|threesomes?',
  `(?<!(?:same|opposite|fair|fairer|gentle|weaker) )sex (?:${STORIES}|${PICTURES}|chat|tapes?|positions?|orgy|orgies|${KAHANI})`,
  '(?:hot|hard ?core|group|anal|kinky|hindi|urdu|desi|bhabh?i|aunty) sex(?! (?:education|and|in|differences|ratio|roles?))',
  `sexy (?:${STORIES}|${PICTURES}|${WOMEN}|${KAHANI}|models?|hindi|urdu|desi)`,
  `erotic (?:${STORIES}|${PICTURES}|adventures?|encounters?|romances?|massage)`,
  `(?:nude|naked) (?:pics?|photos?|videos?|girls|teens?|models?|aunt(?:y|ies)|bhabh?is?|celebs|celebrities)`,
  `(?:horny|slutty|busty) (?:${WOMEN})|hot (?:aunt(?:y|ies)|bhabh?is?|milfs?|housewives)`,
  `(?:incest|cuckold|bondage) (?:sex|${STORIES}|${PICTURES})`,
  `(?<!young )adults? (?:only|jokes|xxx|stor(?:y|ies)|comics?|magazines?|${PICTURES})`,
  // By itself it's thirty.
  `(?:hot|sexy?|adult|desi|hindi|free|triple) xxx|xxx (?:sex|hot|adult|hindi|desi|parody|comics?|${PICTURES})`,
  'fuck(?:ed|ing|s)? (?:my|me|her|his|by)',
  '(?:playboy|penthouse|hustler) (?:magazine|letters|forum|variations|(?:19|20)\\d\\d)',
  '18 ?\\+',
  // The men's magazines, whatever the issue calls itself. "The Playboy of the Western World" is a play.
  '(?:letters to|best of) (?:penthouse|playboy|hustler)|playboy s (?:playmates?|girls|nudes)|playboy (?:channel|specials?)',
  '(?:my|her|wet|tight|hairy|shaved|teen|ki) puss(?:y|ies)|x rated|(?:truyen|phim) sex|cam ?girls?',
  // Hindi and Urdu, however they're spelled.
  'ant[ae]?r[ae]?[vw]aa?sa?naa?\\w*|chudaa*[iy]i?|chudaee|chud[vw]a\\w*|chudakkad\\w*|(?:madar|bh?[ae]h?[ae]?n|bahan)chod\\w*',
  'kamukta|(?:savv?ita|sabita|velamma) (?:bhabh?i|aunty)|bhosd\\w*|gaand|phudd?i|mastram(?! ka?poo?r)',
  `(?:gandi|garam|kamuk|nangi|hawas ki|sex ki) (?:hindi |urdu )?(?:${KAHANI})`,
  `(?:${HER}) ki (?:chut|choot|gand)|(?:chut|choot) (?:chaa?t|maa?r|phaa?d)\\w*|lund (?:chus|choos)\\w*`,
  `(?:${HIM}) se chudi?|chud (?:ga(?:i|yi|ya)|kar)|chudne|gand chud\\w*|(?:gand|chut|choot) (?:me|mai|mein|main) lund`,
  // Bangles, a witch and the Chudasamas are spelled with another letter, and usually with a longer vowel.
  'चुद(?!ासमा)[^ ]*|चोद(?:ा|ी|ू|ो|कर|ते|ती|ने)|(?:मादर|बहन|भैन) ?चोद[^ ]*|चूत|गांड|गाण्ड|भोसड[^ ]*',
  '(?:अंतर्|अन्तर्)वासना[^ ]*|सविता भाभी|(?:मोटा|बडा|लंबा|काला) (?:लंड|लण्ड|लौडा)|(?:लंड|लण्ड) (?:चूस|चुस)[^ ]*',
  `(?:सेक्स|सेक्सी|कामुक|गंदी|गरम|हवस की|पोर्न) (?:(?:हिंदी|हिन्दी|ऑडियो) )?(?:${KAHANI_HINDI}|${FILM_HINDI})`,
  `मस्तराम (?:(?:की|के|का) )?(?:(?:हिंदी|हिन्दी) )?(?:${KAHANI_HINDI})|नंगी (?:भाभी|आंटी|लडकी|लडकियां|${FILM_HINDI})`,
  '(?:हॉट|देसी|ग्रुप|भाभी|आंटी|हिंदी|हिन्दी) सेक्स(?! (?:शिक्षा|और|में))|सेक्सी (?:भाभी|आंटी|लडकी|लडकियां)',
].map(words => new RegExp(`(?:^| )(?:${words})(?= |$)`));

/** The magazines again, by a title that begins with their name. An interview out of one is only an interview. */
const MAGAZINE =
  /^(?:rutor is |all |weekly |the |revista |colecci[oó]n |pocket )*(?:playboy|penthouse|hustler)(?= (?!of |prophet|rag|interview|theat|murder|apartment)|$)/;

/** Books about it, which are only that. */
const ABOUT = / (?:history|psychology|philosophy|sociology|addict\w*|myth|brain|recovery|industry|culture|debate) /;

/** Classics, handbooks and picture books that are no secret, but that safe mode is there to leave out. */
const FOR_GROWN_UPS =
  /(?:^| )(?:kama ?su[tr]+a\w*|joy of (?:\w+ )?sex|sex(?:ual)? (?:moves|bible|manual|gods?|secrets|techniques|toys?|positions?|practi[cs]es|magic?k?)|sex with|extreme sex|future sex|sex (?:to sexty|every day|talk)|sexy girls|(?:tantric|taoist|tantra|oral|anal) sex|erotic (?:photograph(?:y|s|er)|arts?|artists|figures|women|massage)|(?:nudes?|naked) (?:\w+ )?(?:photography|photographs|women|girls|collection|magazine|places|living)|(?:photographing|lighting|male|glamou?r|digital|big) (?:the )?nudes?|make love|(?:सम्पूर्ण |संपूर्ण )?कामसूत्र)(?= |$)/;

/** A title in small letters and single spaces, without what's written by some and left out by others. */
const plainly = (title: string) =>
  title
    .toLowerCase()
    // Hindi's dots below, and marks that only say how letters join, are written by some and left out by others.
    .normalize('NFC')
    .replace(/[\u093c\u200c\u200d]/g, '')
    .replace(/\u0901/g, '\u0902')
    .replace(/[^\p{L}\p{M}\p{N}+]+/gu, ' ')
    .trim();

/** Anyone can add to the archive, and few say so when it isn't for everyone. */
export function isExplicit(title: string): boolean {
  const words = plainly(title);
  return !ABOUT.test(` ${words} `) && (MAGAZINE.test(words) || EXPLICIT.some(kind => kind.test(words)));
}

/**
 * Titles that offer children. Nobody ever gets to see those, whatever they have chosen: they don't come into the app at all.
 * First the words that are only used for it, then an age or a word for a child beside one for sex.
 */
const OFFERS_CHILDREN = [
  /(?:^| )(?:pthc|ptsc|jail ?bait|siberian mouse|loli ?con|shota ?con|kidd(?:y|ie) ?(?:porn|sex|mov)\w*|pa?edo ?(?:porn|sex|mov)\w*)(?= |$)/,
  /(?=.*(?:^| )(?:pre ?teens?|under ?age|lolitas?|toddlers?|(?:[1-9]|1[0-7]) ?(?:yo|y o|y|yrs?(?: olds?)?|years? olds?))(?= |$))(?=.*(?:^| )(?:nudes?|naked|topless|porn\w*|xxx|hard ?core|erotic\w*|sexy|sex|fuck\w*|chud\w*)(?= |$))/,
];
/** The law, and whoever protects children or teaches them, have to use the same words. */
const PROTECTS =
  /(?:^| )(?:abuse\w*|traffick\w*|prevent\w*|protect\w*|educat\w*|exploit\w*|offen[cds]\w*|crimes?|laws?|court|versus|v|vs|report|against|health|parents?|parenting|nabokov|safety|rescue\w*|victims?|surviv\w*)(?= |$)/;

export function isForbidden(title: string): boolean {
  const words = plainly(title);
  return OFFERS_CHILDREN.some(offer => offer.test(words)) && !PROTECTS.test(words);
}

export const isForGrownUps = (title: string) => FOR_GROWN_UPS.test(plainly(title));

/** What safe mode shows. Books the phone has known for long were marked by an earlier version, so their titles count too. */
export const isSafe = ({ title, adult }: { title: string; adult?: boolean }) =>
  !adult && !isExplicit(title) && !isForGrownUps(title);

/* ---- Search results ---- */

const MOST_CREATORS = 5;

const above = (value: unknown): number | null => (Number(asList(value)[0]) > 0 ? Number(asList(value)[0]) : null);

export function mapSearchDoc(doc: Record<string, unknown>): ItemRecord | null {
  const [itemId] = asList(doc.identifier);
  if (!itemId) return null;
  const written = asList(doc.title).join(', ') || itemId;
  if (isForbidden(written) || isForbidden(itemId)) return null;
  const [language = null] = asList(doc.language);
  const [mediaType = null] = asList(doc.mediatype);
  const { title, creators } = nameBook(written, asList(doc.creator), language);
  const [year] = asList(doc.year);
  return dressed({
    itemId,
    title,
    creator: creators.slice(0, MOST_CREATORS).join(', ') || null,
    mediaType,
    coverArt: coverUrl(itemId),
    seconds: parseRuntime(doc.runtime),
    // A recording's is the year it was uploaded.
    year: /^\d{4}$/.test(year) && !isAudioType(mediaType) ? year : null,
    pages: above(doc.imagecount),
    language,
    downloads: above(doc.downloads) ?? 0,
    rating: above(doc.avg_rating),
    files: above(doc.files_count),
    adult: asList(doc.collection).includes('no-preview') || isExplicit(written),
  });
}

/* ---- One item and its files ---- */

export interface MetadataResponse {
  server?: string;
  workable_servers?: string[];
  dir?: string;
  metadata?: Record<string, unknown>;
  files?: Record<string, unknown>[];
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** Books the archive has pictures of every page of, by name. The untouched and raw sets aren't meant for reading. */
export function scannedBooks(names: readonly string[]): string[] {
  const sets = names.map(name => /^(.+)_(?:jp2|tif|jpg)\.(?:zip|tar)$/i.exec(name)?.[1] ?? '');
  return [...new Set(sets.filter(set => set && !/_(?:orig|raw)$/i.test(set)))];
}

/** A file, and whether somebody made it or the archive did, out of another. */
interface Entry {
  file: BookFile;
  original: boolean;
}

/** Text that comes with a book without being the book, or that a computer read off its pages. */
const BESIDE = /(?:^|\/)(?:old\/|(?:read[-_ ]?me(?![a-z])[^/]*|licen[cs]e|copying)\.\w+$)|_djvu\.txt$/i;

function isUseful(name: string, original: boolean, audio: boolean): boolean {
  const extension = extensionOf(name);
  if (TEXT_EXTENSIONS.includes(extension)) return !audio && original && !BESIDE.test(name);
  return AUDIO_EXTENSIONS.includes(extension) || extension === 'pdf' || extension === 'epub';
}

/** For an e-book, which a phone unpacks before it shows the first page, and for a PDF that has a lighter copy. */
const TOO_LARGE = 60_000_000;

type Book = Pick<ItemDetail, 'itemId' | 'title' | 'creator' | 'coverArt' | 'home' | 'lent' | 'mediaType'>;
type RawFile = Record<string, unknown>;

const first = (file: RawFile | undefined, field: string): string | undefined => asList(file?.[field])[0];

/** Exactly as it is, since a few begin or end with a space and aren't found without it. */
const nameOf = (file: RawFile | undefined): string => (typeof file?.name === 'string' ? file.name : '');

/** `source` is the file it was made from, if it was. */
function mapFile(book: Book, raw: RawFile, source: RawFile | undefined): BookFile {
  const { itemId, home } = book;
  const name = nameOf(raw);
  const by = asList(raw.creator);
  return {
    fileId: `${itemId}/${name}`,
    itemId,
    itemTitle: book.title,
    name,
    title: first(raw, 'title') ?? first(source, 'title') ?? withoutExtension(nameOf(source) || name),
    extension: extensionOf(name),
    format: first(raw, 'format') ?? '',
    creator: tidyNames(by.length > 0 ? by : asList(raw.artist).slice(0, 1)).join(', ') || book.creator,
    size: Number(first(raw, 'size')) || 0,
    seconds: parseDuration(first(raw, 'length')) || parseDuration(first(source, 'length')),
    url: home
      ? `https://${home.server}${encodePath(`${home.dir}/${name}`)}`
      : `https://archive.org/download/${itemId}/${encodePath(name)}`,
    coverArt: book.coverArt,
  };
}

/**
 * Of a few scans the archive has a PDF of a gigabyte, and the same pages again in ten megabytes. The light one is sent in
 * place of the other. It goes by the other's name, so that the place in the book and a copy on the phone are still found.
 */
function lighten(entries: readonly Entry[]): Entry[] {
  const byName = new Map(entries.map(({ file }) => [file.name, file]));
  const stoodIn = new Set<string>();
  const lighter = entries.map(entry => {
    const { file } = entry;
    if (file.extension !== 'pdf' || file.size < TOO_LARGE) return entry;
    const light = byName.get(`${withoutExtension(file.name)}_text.pdf`);
    if (!light?.size || light.size * 2 > file.size) return entry;
    stoodIn.add(light.name);
    return { ...entry, file: { ...file, url: light.url, size: light.size } };
  });
  return lighter.filter(({ file }) => !stoodIn.has(file.name));
}

function mapFiles(book: Book, files: readonly RawFile[]): Entry[] {
  const byName = new Map(files.map(file => [nameOf(file), file]));
  const seen = new Set<string>();
  const shared = new Set<string>();
  const entries = files.flatMap(raw => {
    const original = first(raw, 'source') === 'original';
    // The archive refuses to send these. A lent book has nothing else, and is read on its own pages.
    const withheld = first(raw, 'private') === 'true' && !book.lent;
    if (withheld || !isUseful(nameOf(raw), original, isAudioType(book.mediaType))) return [];
    const source = typeof raw.original === 'string' ? byName.get(raw.original) : undefined;
    const file = mapFile(book, raw, source);
    const key = `${kindOf(file)}/${file.title}`;
    if (isAudioFile(file) && seen.has(key)) shared.add(file.title);
    seen.add(key);
    return [{ file, original, ownName: withoutExtension(nameOf(source) || file.name) }];
  });
  // Where every part has the title of the whole book, they go by the names of their files.
  return lighten(
    entries.map(({ file, original, ownName }) => ({
      original,
      file: shared.has(file.title) ? { ...file, title: ownName } : file,
    })),
  );
}

const isAtTop = (file: BookFile) => !file.name.includes('/');

/** Numbers in names count as numbers: "Chapter 10" comes after "Chapter 2". */
const inOrder = (files: readonly BookFile[]): BookFile[] =>
  files
    .map(file => ({ file, key: sortKey(file.name) }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ file }) => file);

const largest = (files: readonly BookFile[]): BookFile | undefined => [...files].sort((a, b) => b.size - a.size)[0];

/** The one with the most in it, before any that are tucked away in a folder. */
const fullest = (files: readonly BookFile[]) => largest(files.filter(isAtTop)) ?? largest(files);

/** Which of a book's web pages it starts at. */
function firstWebPage(files: readonly BookFile[]): BookFile | undefined {
  const most = largest(files)?.size ?? 0;
  const isWhole = (file: BookFile) => file.size * 5 >= most;
  const gutenberg = files.find(file => /(?:^|\/)(\d+)-h\/\1-h\.html?$/i.test(file.name));
  // A small one is only the table of contents, and the chapters have pages of their own.
  return gutenberg && isWhole(gutenberg) ? gutenberg : inOrder(files.filter(isWhole))[0];
}

/** Of Project Gutenberg's texts, these two kept their accents. */
const plainText = (files: readonly BookFile[]) =>
  files.find(file => /(?:^|\/)\d+-[08]\.txt$/i.test(file.name)) ?? largest(files.filter(f => f.extension === 'txt'));

/** Some of Project Gutenberg's books are cut into many pages, and none of those is the whole of it. */
const isCutUp = (page: BookFile, text: BookFile | undefined) =>
  text !== undefined && /(?:^|\/)\d+-h\//.test(page.name) && page.size < text.size * 0.6;

/** From here on an e-book takes longer to arrive than anyone wants to look at its cover. */
const HEAVY = 1_000_000;

/**
 * What to read a book from while it isn't on the phone. With its drawings one of Project Gutenberg's e-books can be tens
 * of megabytes, and the first page only shows once the last has come. The same book is there as a web page, paragraph
 * for paragraph, and that sends its pictures one at a time.
 */
export function toReadOnline(file: BookFile, files: readonly BookFile[]): BookFile {
  const number = /(?:^|\/)pg(\d+)[^/]*\.epub$/i.exec(file.name)?.[1];
  if (!number || file.size < HEAVY) return file;
  const page = firstWebPage(files.filter(({ extension }) => extension === 'htm' || extension === 'html'));
  return page?.name.includes(`${number}-h/${number}-h.`) && !isCutUp(page, plainText(files)) ? page : file;
}

/** What opens when someone presses Read. */
function bookToOpen(entries: readonly Entry[], sets: readonly string[]): BookFile | undefined {
  const files = entries.map(entry => entry.file);
  const of = (...extensions: string[]) => files.filter(file => extensions.includes(file.extension));
  const published = entries.filter(
    ({ file, original }) => original && file.extension === 'epub' && file.size < TOO_LARGE,
  );
  const pdfs = of('pdf');
  const page = firstWebPage(of('htm', 'html'));
  const text = plainText(files);
  return (
    // An e-book made from a scan is full of misread words, but a publisher's is the best there is.
    fullest(published.map(entry => entry.file)) ??
    pdfs.find(file => sets.includes(withoutExtension(file.name))) ??
    pdfs.find(isAtTop) ??
    pdfs[0] ??
    fullest(of('epub')) ??
    (page && !isCutUp(page, text) ? page : text)
  );
}

const COMIC = /(?<![a-z])comics?(?![a-z])|कॉमिक/i;
const MANGA = /(?<![a-z])(?:mangas?|manhwa)(?![a-z])/i;

/** Where it's filed, or what it says of itself. The archive files the novels that manga is made of next to the manga. */
const saysOf = (metadata: Record<string, unknown>, collection: RegExp, word: RegExp) =>
  asList(metadata.collection).some(name => collection.test(name)) ||
  [...asList(metadata.title), ...asList(metadata.subject)].some(words => word.test(words));
const isManga = (metadata: Record<string, unknown>) =>
  !asList(metadata.collection).includes('manga_novels') && saysOf(metadata, /^manga(?:_|$)/, MANGA);
const CHAPTER = /(?<![a-z])ch(?:ap(?:ter)?)?[ ._-]*\d/i;
/** Manga comes in volumes, unless most of its files say otherwise. */
const partIn = (sets: readonly string[]) =>
  sets.filter(set => CHAPTER.test(set)).length > sets.length / 2 ? 'chapter' : 'volume';
const isComic = (metadata: Record<string, unknown>) => saysOf(metadata, /^comics(?:_|$)/, COMIC) || isManga(metadata);

export function mapDetail(
  response: MetadataResponse,
  rating: number | null,
): { detail: ItemDetail; files: BookFile[] } | null {
  const { metadata, server, workable_servers: working = [], dir, files: raw = [] } = response;
  const itemId = asList(metadata?.identifier)[0];
  if (!metadata || !itemId) return null;
  const one = (field: string): string | undefined => asList(metadata[field])[0];
  const mediaType = one('mediatype') ?? null;
  const audio = isAudioType(mediaType);
  const language = one('language') ?? null;
  const written = nameBook(asList(metadata.title).join(', ') || itemId, asList(metadata.creator), language);
  // A link may lead to one as well.
  if (isForbidden(asList(metadata.title).join(', ')) || isForbidden(itemId)) return null;
  const names = raw.map(nameOf);
  const cover = names.find(name => /^cover_[^/]*\.(?:jpe?g|png)$/i.test(name));
  const publisher = one('publisher');
  const book = {
    ...dressed({
      itemId,
      title: written.title,
      creator: written.creators.slice(0, MOST_CREATORS).join(', ') || null,
      mediaType,
      coverArt: cover ? `https://archive.org/download/${itemId}/${encodePath(cover)}` : coverUrl(itemId),
      part: undefined as Item['part'],
    }),
    lent: one('access-restricted-item') === 'true',
    home: server && dir ? { server, dir, twin: working.find(other => other !== server) } : null,
  };
  // One that the app gave its own name has one author.
  const creators = book.title === written.title ? written.creators.slice(0, MOST_CREATORS) : asList(book.creator);
  const entries = mapFiles(book, raw);
  const files = entries.map(entry => entry.file);
  const parts = playableFiles(files);
  const sets = setsOf(itemId, scannedBooks(names));
  const comic = mediaType === 'texts' && (isOwnComic(itemId) || isComic(metadata));
  const inside = comic && sets.length > 1 && !book.lent ? toIssues(itemId, sets, names) : undefined;
  const main = audio ? parts[0] : inside ? undefined : bookToOpen(entries, sets);
  const scans = inside?.[0].set ?? sets.find(set => main && set === withoutExtension(main.name)) ?? sets[0] ?? null;
  const detail: ItemDetail = {
    ...book,
    creators,
    language,
    description: tidyDescription(htmlToText(asList(metadata.description).join('\n\n')), written.title),
    collection: asList(metadata.collection),
    mainFile: inside?.[0].fileId ?? main?.fileId ?? (scans ? `${itemId}/${scans}` : null),
    subjects: tidySubjects(asList(metadata.subject), creators),
    rating,
    scans,
    bare: inside?.[0].bare,
    comic,
    inside,
    issues: inside?.length,
    part: inside && (book.part ?? (isManga(metadata) ? partIn(sets) : undefined)),
    // A date that comes with a publisher is when it was published.
    year: audio ? null : yearOf(one('date') ?? one('year'), publisher !== undefined),
    publisher: tidyPublisher(publisher),
    pages: above(metadata.imagecount) ?? undefined,
    seconds: parts.reduce((sum, file) => sum + file.seconds, 0),
    parts: parts.length,
    work: one('openlibrary_work') ?? null,
  };
  return { detail, files };
}

/* ---- Playing ---- */

const kindOf = (file: BookFile) => `${file.extension}/${file.format}`;
const soundOf = (file: BookFile) => `${withoutExtension(file.name).replace(/_(?:\d+kb|vbr)$/i, '')}/`;
const weightOf = (files: readonly BookFile[]) => files.reduce((sum, file) => sum + file.size, 0);
const rankOf = ([file]: readonly BookFile[]) => AUDIO_EXTENSIONS.indexOf(file.extension);

/**
 * An item often carries every chapter in several formats; play one of them, once each. The one that has the most
 * chapters wins, as the others leave some out. Between equals it's the order of `AUDIO_EXTENSIONS`, and then whichever
 * is smallest: a voice loses nothing at 64 kbps, which starts sooner and takes half the data of 128.
 */
export function playableFiles(files: readonly BookFile[]): BookFile[] {
  const kinds = new Map<string, Map<string, BookFile>>();
  for (const file of files.filter(isAudioFile)) {
    const parts = kinds.get(kindOf(file)) ?? new Map<string, BookFile>();
    if (!parts.has(file.title)) parts.set(file.title, file);
    kinds.set(kindOf(file), parts);
  }
  const [chosen, ...others] = [...kinds.values()]
    .map(parts => [...parts.values()])
    .sort((a, b) => b.length - a.length || rankOf(a) - rankOf(b) || weightOf(a) - weightOf(b));
  if (!chosen) return [];
  // Someone who uploads a book over several weeks may have changed the quality halfway. The same part in another quality
  // can have another title, but not another name.
  const known = new Set(chosen.flatMap(file => [file.title, soundOf(file)]));
  for (const file of others.flat()) {
    if (file.extension !== chosen[0].extension || known.has(file.title) || known.has(soundOf(file))) continue;
    known.add(file.title);
    chosen.push(file);
  }
  return inOrder(chosen);
}
