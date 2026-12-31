import { readWebPage, type Block, type Book, type Contents } from './epub';

/**
 * Books that come as one web page or as plain text. The archive has 21,000 from Project Gutenberg alone that come
 * no other way, "Ulysses" and "The Tale of Peter Rabbit" among them.
 */

/** Project Gutenberg puts its terms around every book. These are where the book itself starts and ends. */
const STARTS =
  /\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG|\*END\*?\s*THE SMALL PRINT|^\s*\*END\*.*\*END\*|SMALL PRINT! FOR PUBLIC DOMAIN/i;
const ENDS =
  /\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG|^\s*End of (?:the |this )?Project Gutenberg['’]?s?\b|^\s*(?:The )?End of (?:the |this )?Project Gutenberg E/im;

/** Who typed the book in, which goes with the terms. */
const CREDITS =
  /^\s*(?:this )?(?:e-?text|e-?book|produced|transcribed|prepared)\b.*\b(?:by|courtesy)\b|^\s*\**\s*The Project Gutenberg E(?:book|text) of\b/i;

/** The book, then the terms it came with. Nobody opens "Peter Rabbit" to read two pages of licence first. */
function inOrder(blocks: Block[], whole: boolean): Book {
  const says = (what: RegExp) => (block: Block) => 'text' in block && what.test(block.text);
  const starts = blocks.reduce((last, block, i) => (i < blocks.length / 2 && says(STARTS)(block) ? i : last), -1) + 1;
  const found = blocks.findIndex((block, i) => i >= starts && says(ENDS)(block));
  const ends = found < 0 ? blocks.length : found;
  const isCredit = (block: Block, i: number) => i < 12 && says(CREDITS)(block);
  const body = blocks.slice(starts, ends);
  const credits = body.filter(isCredit).map((block): Block => ({ ...block, type: 'text' } as Block));
  const book = body.filter((block, i) => !isCredit(block, i)).map(withDashes);
  // The last paragraph is cut short where the text so far ends.
  if (!whole) return { blocks: book.slice(0, -1), contents: [] };
  const contents = contentsOf(book);
  const terms = [...credits, ...blocks.slice(0, starts), ...blocks.slice(ends)];
  if (terms.length === 0 || book.length === 0) return { blocks: [...book, ...terms], contents };
  if (contents.length > 0) contents.push({ title: ABOUT, index: book.length });
  return { blocks: [...book, { type: 'heading', text: ABOUT }, ...terms], contents };
}
const ABOUT = 'About this edition';

/** Where a book ends and what was added to it begins, which can be nowhere. */
export function endOfBook(blocks: readonly Block[]): number {
  const found = blocks.findIndex(
    (block, i) => i > blocks.length / 2 && 'text' in block && (block.text === ABOUT || ENDS.test(block.text)),
  );
  return found < 0 ? blocks.length : found;
}

/** Typists wrote a dash as two hyphens. */
function withDashes(block: Block): Block {
  if (!('text' in block)) return block;
  const text = block.text.replace(/(?<![-!<])--(?![->])/g, '—');
  return block.type === 'heading'
    ? { type: 'heading', text: text.replace(/^[—\s]+|[—\s]+$/g, '') }
    : { type: 'text', text };
}

/** Its headings are all the contents such a book has. */
function contentsOf(blocks: readonly Block[]): Contents[] {
  const contents: Contents[] = [];
  blocks.forEach((block, index) => {
    if (block.type !== 'heading') return;
    const title = block.text.replace(/\s+/g, ' ').trim();
    const last = contents[contents.length - 1];
    // "Chapter I", "Down the Rabbit-Hole": two headings, one place. A title page is the same, in more pieces.
    const isNew = NAMED.test(title) || NUMBER.test(title);
    if (last && !isNew && blocks.slice(last.index, index).every(b => b.type === 'heading')) {
      if (last.title.length + title.length < 70)
        last.title += /[.:!?—]$/.test(last.title) ? ` ${title}` : ` · ${title}`;
    } else if (title) {
      contents.push({ title, index });
    }
  });
  return contents.length > 1 ? contents.slice(0, 400) : [];
}

/** `name` is the file's own, which its pictures are found from. `whole` is false for only the start of a book. */
export function parseWebBook(name: string, source: string, whole = true): Book {
  return inOrder(readWebPage(name, source).flatMap(unfold), whole);
}

/** Some early web books are a single paragraph from cover to cover, where a new line begins each of the real ones. */
function unfold(block: Block): Block[] {
  if (block.type !== 'text' || block.text.length < 20_000) return [block];
  const lines = block.text.split('\n');
  if (lines.length < 20) return [block];
  const isShort = (line = '') => line.trim().length < 70;
  // Short lines right under each other are verse, or a list.
  return textBlocks(
    lines
      .map((line, i) => line + (line && lines[i + 1] && !(isShort(line) && isShort(lines[i + 1])) ? '\n' : ''))
      .join('\n'),
  );
}

const NAMED =
  /^(?:chapter|chap\.|book|part|act|scene|canto|volume|vol\.|letter|stave|section|preface|introduction|prologue|epilogue|contents|appendix|conclusion|foreword|dedication|glossary)\b/i;
const NUMBER = /^(?:[ivxlc]+|\d{1,3})\.?$/i;
const isShouted = (text: string) => /\p{Lu}{3}/u.test(text) && text === text.toUpperCase();

/** Some word lists are one paragraph of a hundred thousand lines, which no screen can draw at once. */
function inParts(piece: string): string[] {
  const lines = piece.split('\n');
  if (lines.length <= MOST_LINES) return [piece];
  const parts: string[] = [];
  for (let i = 0; i < lines.length; i += MOST_LINES) parts.push(lines.slice(i, i + MOST_LINES).join('\n'));
  return parts;
}
const MOST_LINES = 80;

export const parsePlainText = (source: string, whole = true): Book => inOrder(textBlocks(source), whole);

function textBlocks(source: string): Block[] {
  const pieces = source
    .replace(/\r\n?/g, '\n')
    .split(/\n(?:[ \t]*\n)+/)
    .map(piece => piece.replace(/^\n+|\s+$/g, ''))
    .filter(piece => piece.trim())
    .flatMap(inParts);
  const isShort = (piece: string) => piece.trim().length <= 70 && piece.trim().split('\n').length <= 2;
  // Plays and dictionaries shout all the way through, and there it isn't a heading.
  const shouted = pieces.filter(piece => isShort(piece) && isShouted(piece)).length;
  const shoutingIsRare = shouted < pieces.length / 12;

  const blocks = pieces.map((piece): Block => {
    const lines = piece.split('\n');
    const text = piece.trim();
    if (/^[\s*_.=~-]+$/.test(text)) return { type: 'rule' };
    if (isShort(piece) && !/[,;:]$/.test(text) && !STARTS.test(text) && !ENDS.test(text)) {
      const plain = text.replace(/^[-_*\s]+|[-_*\s]+$/g, '').replace(/\s*\n\s*/g, '\n');
      const named = NAMED.test(plain) && !/[a-z]{3}[.!?]$/.test(text) && text.length < 60;
      // What starts with a dash or a quotation mark is somebody shouting.
      const title = shoutingIsRare && isShouted(plain) && !/^[-"'“#(]/.test(text);
      if (named || NUMBER.test(plain) || title) {
        return { type: 'heading', text: plain };
      }
    }
    // Lines that stop well before the margin, or don't start at it, are verse, a list or an address.
    const longest = lines.reduce((most, line) => Math.max(most, line.trimEnd().length), 0);
    const verse = lines.length > 1 && (longest < 50 || lines.every(line => /^ {2,}\S/.test(line)));
    const edge = lines.reduce((least, line) => (line.trim() ? Math.min(least, line.search(/\S/)) : least), 99);
    const joined = verse
      ? lines.map(line => line.slice(edge).trimEnd().replace(/ {2}/g, '\u2002')).join('\n')
      : lines.map(line => line.trim()).join(' ');
    return {
      type: 'text',
      text: joined.replace(/(?<![\p{L}\p{N}_])_([^_\n]+)_(?![\p{L}\p{N}_])/gu, '$1'),
    };
  });
  return blocks.filter(block => block.type !== 'text' || !/^\[(?:illustration|blank page)\]$/i.test(block.text));
}
