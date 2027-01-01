import { penOf } from '../theme/pens';
import { all, useLive } from './db';
import { ALL_COLUMNS, BREAK, type Highlight } from './highlights';
import { getDetail } from './library';

/** One file to save. */
export interface TextFile {
  name: string;
  text: string;
}

interface HighlightedBook {
  itemId: string;
  title: string;
  author: string | null;
  highlights: Highlight[];
}

/** Every book with something highlighted in it. Two copies of one are the same book. */
function highlightedBooks(): HighlightedBook[] {
  const books = new Map<string, HighlightedBook>();
  const copies = new Map<string, HighlightedBook>();
  for (const one of all<Highlight>(`SELECT ${ALL_COLUMNS} FROM highlights ORDER BY itemId, fileId, block, starts`)) {
    let book = copies.get(one.fileId);
    if (!book) {
      const detail = getDetail(one.itemId, one.fileId);
      const title = detail?.title ?? one.itemId;
      const key = `${one.itemId}/${title}`;
      book = books.get(key) ?? { itemId: one.itemId, title, author: detail?.creator ?? null, highlights: [] };
      books.set(key, book);
      copies.set(one.fileId, book);
    }
    book.highlights.push(one);
  }
  // The first to be highlighted comes first, so that files keep their names from one time to the next.
  const since = (book: HighlightedBook) => Math.min(...book.highlights.map(one => one.id));
  return [...books.values()].sort((a, b) => since(a) - since(b));
}

export const useHighlightedBooks = (): HighlightedBook[] => useLive(['highlights', 'details'], highlightedBooks, []);

/** Signs that Markdown would take for something else. */
const plain = (words: string) =>
  words
    .replace(/[\\`*_[\]<>]/g, '\\$&')
    .replace(/^(\s*)([#+=-]|\d+(?=[.)]))/gm, (_, room: string, sign: string) =>
      /\d/.test(sign) ? `${room}${sign}\\` : `${room}\\${sign}`,
    );

const sayDay = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** The highlights of one book and what was written about them, chapter by chapter. */
export function markdownOf({ itemId, title, author, highlights }: HighlightedBook): string {
  const parts = [
    [
      '---',
      // What's in JSON's quotation marks is in YAML's as well.
      `title: ${JSON.stringify(title)}`,
      ...(author ? [`author: ${JSON.stringify(author)}`] : []),
      `source: https://archive.org/details/${itemId}`,
      '---',
    ].join('\n'),
    `# ${plain(title)}`,
    ...(author ? [plain(author)] : []),
  ];
  let chapter = '';
  for (const one of highlights) {
    if (one.chapter && one.chapter !== chapter) parts.push(`## ${plain((chapter = one.chapter))}`);
    const paragraphs = one.quote.split(BREAK).map(paragraph =>
      plain(paragraph.trim())
        .split('\n')
        .map(line => `> ${line.replace(/\s+/g, ' ').trim()}`)
        // Two spaces at its end keep a line of a poem on its own.
        .join('  \n'),
    );
    parts.push(paragraphs.join('\n>\n'));
    // Somebody's own words may well be Markdown already.
    if (one.note) parts.push(one.note);
    parts.push(`*${penOf(one.color).name}, ${sayDay(one.id)}*`);
  }
  return `${parts.join('\n\n')}\n`;
}

/** As many whole words as fit. A file's name has room for 255 bytes, and a Hindi letter takes three. */
function shortened(name: string, room: number): string {
  let bytes = 0;
  let end = 0;
  for (const sign of name) {
    const code = sign.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes > room) return name.slice(0, name.lastIndexOf(' ', end) > 0 ? name.lastIndexOf(' ', end) : end);
    end += sign.length;
  }
  return name;
}

/** What a file can be called on any phone or computer, and in any app for notes. */
const nameFor = (title: string, room = 150) =>
  shortened(
    title
      .replace(/[\\/:*?"<>|#^[\]\p{Cc}]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+/, ''),
    room,
  ).replace(/[. ]+$/, '') || 'Book';

/** One file for every book. */
export function highlightFiles(): TextFile[] {
  const taken = new Set<string>();
  return highlightedBooks().map(book => {
    const title = nameFor(book.title);
    const names = [title, ...(book.author ? [`${title} (${nameFor(book.author, 80)})`] : [])];
    let name = names.find(one => !taken.has(one.toLowerCase()));
    for (let i = 2; !name; i++) if (!taken.has(`${title} ${i}`.toLowerCase())) name = `${title} ${i}`;
    taken.add(name.toLowerCase());
    return { name: `${name}.md`, text: markdownOf(book) };
  });
}

/** How many highlights there are, and in how many books. */
export const useHighlightCount = () =>
  useLive(
    ['highlights'],
    () =>
      all<{ highlights: number; books: number }>(
        'SELECT count(*) AS highlights, count(DISTINCT itemId) AS books FROM highlights',
      )[0],
    [],
  );
