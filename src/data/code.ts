/** Only the numbers of the lines beside it, as in "1 2 3". */
function isNumbering(lines: readonly string[]): boolean {
  const numbers = lines.filter(line => line.trim()).map(Number);
  return numbers.length > 1 && numbers.every((number, i) => number === numbers[0] + i);
}

/** Without the empty lines around it, and without what all of its lines are set in by. Empty if there's no code in it. */
export function tidyCode(text: string): string {
  const lines = text
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\t/g, '    ')
    .split('\n')
    .map(line => line.trimEnd());
  const written = lines.filter(Boolean);
  if (written.length === 0 || isNumbering(lines)) return '';
  const setIn = Math.min(...written.map(line => line.search(/\S/)));
  return lines
    .slice(lines.indexOf(written[0]), lines.lastIndexOf(written[written.length - 1]) + 1)
    .map(line => line.slice(setIn))
    .join('\n');
}

/** Some websites put whole paragraphs in the place of code, such as what was said to a machine. Those have to be broken. */
export function isProse(code: string): boolean {
  const lines = code.split('\n').filter(Boolean);
  return lines.filter(line => line.length > 120).length * 2 > lines.length;
}

export interface CodePart {
  text: string;
  /** `aside` is what's said about the code. */
  kind: 'plain' | 'word' | 'value' | 'aside';
}

const WORDS =
  'abstract and as assert async await bool break case catch char class const continue def default defer del delete do ' +
  'double dyn elif else enum except export extends extern false final finally float fn for from func function go goto if ' +
  'impl implements import in include instanceof int interface is lambda let long loop match mod move mut namespace new nil ' +
  'none None nonlocal not null nullptr operator or override package pass private protected pub public raise ref return self ' +
  'short signed sizeof static struct super switch template this throw throws trait true True False try type typedef typeof ' +
  'undefined union unsafe unsigned use using var virtual void volatile where while with yield ' +
  'SELECT FROM WHERE INSERT INTO UPDATE DELETE CREATE TABLE INDEX JOIN ON GROUP ORDER BY LIMIT VALUES SET AND OR NOT NULL PRIMARY KEY';

/** In this order: what's said about it, its values, its words. */
const PARTS = new RegExp(
  [
    // A web address has the two strokes of a comment in it, and lifetimes in Rust have a quotation mark that isn't closed.
    /(\/\*[^]*?\*\/|(?<![:\w])\/\/[^\n]*|(?<=^|\s)#(?=[\s!])[^\n]*|^ *-- [^\n]*)/.source,
    /("(?:\\.|[^"\\\n])*"|(?<![\w&<'])'(?:\\.|[^'\\\n])*'|(?<![\w.])\d[\w.]*)/.source,
    `((?<![\\w.$-])(?:${WORDS.replace(/ /g, '|')})(?![\\w-]))`,
  ].join('|'),
  'gm',
);
/** More than this isn't looked through, so that nobody waits for it. */
const LONGEST = 20_000;

/** What can be told apart in code of any language: its words, its values, and what's said about it. */
export function partsOfCode(code: string): CodePart[] {
  if (code.length > LONGEST || isProse(code)) return [{ text: code, kind: 'plain' }];
  const parts: CodePart[] = [];
  let at = 0;
  for (const { 0: text, 1: aside, 2: value, index } of code.matchAll(PARTS)) {
    if (index > at) parts.push({ text: code.slice(at, index), kind: 'plain' });
    parts.push({ text, kind: aside ? 'aside' : value ? 'value' : 'word' });
    at = index + text.length;
  }
  if (at < code.length) parts.push({ text: code.slice(at), kind: 'plain' });
  return parts;
}
