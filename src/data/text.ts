const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  eacute: 'é',
};

const capital = (word: string) => word.replace(/\p{L}/u, first => first.toUpperCase());

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X';
      const point = hex ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return ENTITIES[code] ?? ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Descriptions on archive.org are HTML fragments. This keeps their line breaks. */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|ul|ol|blockquote)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const MONTHS = 'January February March April May June July August September October November December'.split(
  ' ',
);

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** A clock reads "3:55" out as a time of day, so this is what screen readers get. */
export function sayClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const parts = [
    [Math.floor(s / 3600), 'hour'],
    [Math.floor((s % 3600) / 60), 'minute'],
    [s % 60, 'second'],
  ] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? '' : 's'}`);
  return said.join(' ') || '0 seconds';
}

export function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.round(bytes / 1e3)} KB`;
}

/** "3 h 53 min": how long a recording lasts, to the minute. */
export function formatLength(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return [hours > 0 ? `${hours} h` : '', minutes % 60 > 0 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
}

const LANGUAGES: Record<string, string> = {
  ara: 'Arabic',
  ben: 'Bengali',
  chi: 'Chinese',
  dut: 'Dutch',
  eng: 'English',
  fre: 'French',
  ger: 'German',
  gre: 'Greek',
  guj: 'Gujarati',
  heb: 'Hebrew',
  hin: 'Hindi',
  ita: 'Italian',
  jpn: 'Japanese',
  kan: 'Kannada',
  lat: 'Latin',
  mal: 'Malayalam',
  mar: 'Marathi',
  pan: 'Punjabi',
  per: 'Persian',
  pol: 'Polish',
  por: 'Portuguese',
  rus: 'Russian',
  san: 'Sanskrit',
  spa: 'Spanish',
  swe: 'Swedish',
  tam: 'Tamil',
  tel: 'Telugu',
  tur: 'Turkish',
  urd: 'Urdu',
};
const LANGUAGE_NAMES = new Set(Object.values(LANGUAGES).map(name => name.toLowerCase()));

/** The archive writes some languages as codes and some as words. */
export function languageName(language: string): string {
  const code = language.trim().toLowerCase();
  return LANGUAGES[code] ?? (code.length <= 3 ? '' : capital(language.trim()));
}

/** A shelf's label as a heading: "featured in english" becomes "Featured in English". */
export function headline(label: string): string {
  return capital(label.replace(/\p{L}+/gu, word => (LANGUAGE_NAMES.has(word.toLowerCase()) ? capital(word) : word)));
}

/**
 * What to call a file. Many are named for computers: "36308-h/images/jabberwocky" is shown as "Jabberwocky",
 * and one that's only a code, like "pg36308", takes the name of its book.
 */
export function fileTitle(title: string, bookTitle: string): string {
  if (/\s/.test(title.trim())) return title;
  const name = (title.split('/').pop() ?? '').replace(/[-_]+/g, ' ').trim();
  if (!name || /\d{3}/.test(name) || (!name.includes(' ') && /\d/.test(name))) return bookTitle;
  return capital(name);
}

/** The same for a whole file. The archive names those it makes after the book's address: "emma00aust page numbers". */
export const nameOfFile = ({ title, itemTitle, itemId }: { title: string; itemTitle: string; itemId: string }) =>
  title.toLowerCase().startsWith(itemId.toLowerCase()) ? itemTitle : fileTitle(title, itemTitle);

/** What a part of a recording is called, without the number that stands in front of it wherever it's listed. */
export const partTitle = (title: string, bookTitle: string) =>
  fileTitle(title.replace(/\\(?=\W)/g, ''), bookTitle).replace(/^\d{1,3}\s*[-–.:]\s*(?=['"‘“(]?\p{L})/u, '');

/** As much as goes on two lines. */
const TWO_LINES = 40;

/** A long title without what comes after its name: a subtitle, a volume, an edition. */
export function shortTitle(title: string): string {
  if (title.length <= TWO_LINES) return title;
  const [name] = title.split(/\s*(?:[:;([]|,(?= )|\s[-–—]\s)/u, 1);
  return name.length >= 8 ? name : title;
}

/** What two editions of one book have in common: "The Time Machine: a novel" is "timemachine". */
export const plainTitle = (title: string) =>
  title
    .toLowerCase()
    // Some write Hindi's dot below a letter, and some leave it out. Its other marks are vowels, and tell words apart.
    .normalize('NFC')
    .replace(/\u093c/g, '')
    .replace(/\u0901/g, '\u0902')
    .replace(/\([^)]*\)|\bversion \d+\b|\s*[;,:/] (or|by|a novel|a romance|a tale)\b.*$/g, '')
    .replace(/^(the|a|an) |[^\p{L}\p{N}\u0900-\u0903\u093a-\u094f\u0955-\u0957\u0962\u0963]/gu, '')
    .trim();

/** "9 November 2026" */
export const sayDay = (at: number) => {
  const date = new Date(at);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

/** What a search compares: small letters without accents, and one kind of apostrophe. */
export const plainWords = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toLowerCase();

/** For a line of a few facts, which should end between two of them and not in the middle of "30 min". */
export const unbroken = (fact: string) => fact.replace(/ /g, '\u00a0');

/** Cut between two words, if it's longer than this many letters. */
export const shorten = (text: string, most: number): string =>
  text.length <= most ? text : `${text.slice(0, most).replace(/[\s,.:;–—-]+\S*$/, '')}…`;
