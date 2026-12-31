import { all, useLive, write } from './db';

/** Something marked in a book. */
export interface Mark {
  /** When it was marked. No two are the same. */
  id: number;
  fileId: string;
  itemId: string;
  /** The paragraph, and which of its letters. */
  block: number;
  from: number;
  to: number;
  quote: string;
  /** What its reader wrote about it, or nothing. */
  note: string;
  /** Which of the four colours. */
  color: number;
  /** Where it is, in words. */
  chapter: string;
}

const COLUMNS = 'id, fileId, itemId, block, starts AS "from", ends AS "to", quote, note, color, chapter';

export const marksIn = (fileId: string): Mark[] =>
  all<Mark>(`SELECT ${COLUMNS} FROM marks WHERE fileId = ? ORDER BY block, starts`, [fileId]);

export const useMarksIn = (fileId: string): Mark[] => useLive(['marks'], () => marksIn(fileId), [fileId]);

export const keepMark = (mark: Mark): void =>
  write(
    'marks',
    `INSERT OR REPLACE INTO marks (id, fileId, itemId, block, starts, ends, quote, note, color, chapter)
      VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [
      mark.id,
      mark.fileId,
      mark.itemId,
      mark.block,
      mark.from,
      mark.to,
      mark.quote,
      mark.note,
      mark.color,
      mark.chapter,
    ],
  );

export const removeMark = (id: number): void => write('marks', 'DELETE FROM marks WHERE id = ?', [id]);

let latest = 0;
export const nextId = (): number => (latest = Math.max(latest + 1, Date.now()));

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Paragraphs looked at on either side of where a mark was. */
const NEAR = 400;

/**
 * Finds the words again if they have moved. The copy that's read online can be cut into paragraphs in another way than
 * the downloaded one, and so can the same copy after an update. One whose words are gone has no `block`: -1. Only in a book
 * that's `whole` is there any telling.
 */
export function settle(marks: readonly Mark[], texts: readonly string[], whole = true): Mark[] {
  return marks.map(mark => {
    if (texts[mark.block]?.slice(mark.from, mark.to) === mark.quote) return mark;
    for (let step = 0; step <= NEAR; step++) {
      for (const block of step === 0 ? [mark.block] : [mark.block + step, mark.block - step]) {
        const from = texts[block]?.indexOf(mark.quote) ?? -1;
        if (from >= 0) return { ...mark, block, from, to: from + mark.quote.length };
      }
    }
    return whole ? { ...mark, block: -1 } : mark;
  });
}

/** One mark as something to send: the words, whose they are, and what was thought of them. */
export function sayMark({ quote, note }: Pick<Mark, 'quote' | 'note'>, title: string, author?: string | null): string {
  return [quoted(quote), `${title}${author ? `, ${author}` : ''}`, ...(note ? ['', note] : [])].join('\n');
}

/** All of them, chapter by chapter. */
export function sayMarks(marks: readonly Mark[], title: string, author?: string | null): string {
  const lines = [title, ...(author ? [author] : [])];
  let chapter = '';
  for (const mark of marks) {
    if (mark.chapter !== chapter) lines.push('', (chapter = mark.chapter));
    lines.push('', quoted(mark.quote));
    if (mark.note) lines.push(mark.note);
  }
  return lines.join('\n');
}

/** What somebody says is in quotation marks already. */
function quoted(quote: string): string {
  const words = flat(quote);
  return /^[“"]/.test(words) ? words : `“${words}”`;
}
