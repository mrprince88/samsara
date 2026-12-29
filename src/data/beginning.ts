/** Finds the words a book opens with, to be read on its page before anyone opens it. */

/** "Chapter I", "Letter the First", "Book One: Miss Brooke", or a bare "I." */
const FIRST =
  /^(?:the\s+)?(?:(?:chapter|chap\.|chapitre|kapitel|cap[ií]tulo|capitolo|hoofdstuk|book|part|letter|stave|canto|adventure|story)[\s.:]*(?:the\s+)?(?:first|one|premier|erste[sr]?|i|1)\b.*|first\s+(?:chapter|book|part|letter).*|erstes\s+(?:kapitel|buch).*|i\.?|1\.)$/is;
/** The next one after it, which means that what's between them was only a list. */
const SECOND =
  /^(?:chapter|chap\.|chapitre|kapitel|book|part|letter|stave|canto)?[\s.:]*(?:the\s+)?(?:second|two|ii|2)\b/i;
const FRONT =
  /copyright|gutenberg|transcrib|published|publisher|edition|illustrat|printed|dedicated to m|preface|introduction|proofread|all rights|librar|digitized|contents|https?:|www\./i;
const BEFORE = /preface|introduct|contents|foreword|dedicat|illustrations|note|about|by the same|works/i;

/** What an editor put over a chapter. */
const ASIDE = /^[[(]?(?:summary|argument|note|illustration)\b/i;

/** What stains and torn type are read as. */
const MARKS =
  /[|\\{}<>^~=_*#@•■♦§¬©®£$%+[\]/]|\p{Ll}\p{Lu}|(?:^|\s)[^\p{L}\p{N}\s"'“”‘’(—–-]{1,3}(?:\s|$)|\p{L}ii\p{L}|\.{4}|[—-]\s*[—-]/u;

const tidy = (text: string) =>
  text
    .replace(/(\p{L})[-¬\u00ad]\s*\n\s*(?=\p{Ll})/gu, '$1')
    .replace(/\s+/g, ' ')
    .replace(/ (?=[;:,.!?](?: |$))/g, '')
    .replace(/(\p{Ll}) -(?=\p{Ll})/gu, '$1-')
    .trim();

const LITTLE = new Set(
  'a an and as at be been but by did do for from had has have he her him his i in is it its more most my no not of on once one or our she so some that the their there they this to upon was we were what when where which who will with would you your'.split(
    ' ',
  ),
);

const VERBS = new Set('am had have shall was went will'.split(' '));

/** How often some words come after each other in a book. It's only looked at if something has to be mended. */
function counter(pieces: readonly string[]) {
  let all: string | null = null;
  return (words: string) => {
    all ??= ` ${pieces
      .join(' ')
      .toLowerCase()
      .replace(/[^\p{L}'’]+/gu, ' ')} `;
    let count = 0;
    for (let at = all.indexOf(` ${words} `); at >= 0; at = all.indexOf(` ${words} `, at + 1)) count++;
    return count;
  };
}

/**
 * Printers open a chapter with a large letter and a line of capitals. The capitals are made ordinary words again. A
 * large letter that wasn't read is put back if the rest of the book leaves no doubt which it was: "OU don't" is "You
 * don't". Null if it can't be told.
 */
function mendStart(text: string, count: (key: string) => number): string | null {
  const [, quote, rest] = text.match(/^(["'“‘]?\s?)(.*)$/s)!;
  const words = rest.split(' ');
  // "I T was" is a large letter that stands a little apart.
  if (/^\p{Lu}$/u.test(words[0]) && /^\p{Lu}+[,;]?$/u.test(words[1] ?? '') && words[0] !== 'I') {
    words.splice(0, 2, words[0] + words[1]);
  } else if (words[0] === 'I' && /^[TNFS]$/.test(words[1] ?? '')) words.splice(0, 2, `I${words[1]}`);
  if (!/^\p{L}/u.test(words[0])) return null;
  let run = 0;
  while (run < words.length && run < 12 && /^\P{Ll}*\p{Lu}\P{Ll}*$/u.test(words[run])) run++;
  if (run === words.length) return null;

  const plain = (word: string | undefined) => (word ?? '').toLowerCase().replace(/[^\p{L}'’]/gu, '');
  const [first, next, third] = words.map(plain);
  if (!/^\p{Lu}/u.test(words[0])) return null;
  const isWord = first.length === 1 ? /^[aio]$/.test(first) : LITTLE.has(first) || count(first) > 1;
  if (!isWord || (run > 0 && count(`${first} ${next}`) < 2)) {
    // The longest run of words that tells the letters apart decides.
    const [best, second] = [...'abcdefghijklmnopqrstuvwxyz']
      .map(letter => ({
        word: letter + first,
        seen: count(`${letter}${first} ${next} ${third}`) * 20 + count(`${letter}${first} ${next}`),
      }))
      .sort((a, b) => b.seen - a.seen);
    if (best.seen >= 2 && best.seen >= second.seen * 3 && count(best.word) >= count(first) * 3) {
      words[0] = best.word.toUpperCase() + words[0].slice(first.length);
      run = Math.max(run, 1);
    } else if (!isWord && !(first.length > 3 && /^\p{Lu}\p{Ll}/u.test(words[0]))) return null;
  }
  // "WILL begin the story of my adventures": the letter that's missing is a word by itself.
  if (VERBS.has(first) && /\bmy\b|\bme\b/i.test(text)) {
    words.unshift('I');
    run++;
  }

  for (let i = 0; i < run; i++) {
    const word = words[i].toLowerCase();
    const small = i > 0 && LITTLE.has(plain(word)) && plain(word) !== 'i';
    words[i] = small ? word : word.replace(/\p{L}/u, letter => letter.toUpperCase());
  }
  return quote.trim() + words.join(' ');
}

/** True for a paragraph of a book, and not for a list, a page's heading or a smudge. */
function isProse(text: string): boolean {
  if (text.length < 70 || MARKS.test(text)) return false;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const digits = text.match(/\p{N}/gu)?.length ?? 0;
  const large = text.match(/\p{Lu}/gu)?.length ?? 0;
  return letters / text.length > 0.7 && digits < 8 && large / letters < 0.3 && /\p{Ll}[,.;:!?—"”’]/u.test(text);
}

const LONGEST = 460;

/**
 * `isHeading` says which pieces of a text somebody typed are headings. Without it, the text was read by a machine, and
 * only what follows "Chapter I" is to be trusted.
 */
export function openingWords(pieces: readonly string[], isHeading?: readonly boolean[]): string | null {
  const clean = isHeading !== undefined;
  const count = counter(pieces);
  const isLine = (text: string) => /\p{Ll}[.!?…:—-]?[.!?…:—-]["'”’]?$/u.test(text) || /^["“‘'].*["”’']$/s.test(text);
  const reads = (text: string) =>
    clean ? text.length >= 70 || isLine(text) : isProse(text) || (isLine(text) && !MARKS.test(text));

  /** Undefined if it was only a list that follows, null if the beginning is there and can't be shown. */
  const from = (start: number, within: number): string | null | undefined => {
    for (let i = start; i < Math.min(pieces.length, start + within); i++) {
      const raw = pieces[i].trim();
      if (raw.length < 90 && SECOND.test(raw)) return undefined;
      if (isHeading?.[i] || ASIDE.test(raw)) continue;
      const text = tidy(raw);
      const isShort = text.length < 70;
      // A chapter's own name, a picture's, the number of a page, a verse that was put over it.
      if (isShort && !(isLine(text) && (clean || text.split(' ').length > 5))) continue;
      if (clean && raw.includes('\n')) continue;
      // Anything but the very first paragraph would be the wrong beginning.
      if (!reads(text) || FRONT.test(text.slice(0, 200))) return null;
      let opening = clean && !/^["'“‘]?\p{Lu}{2}/u.test(text) ? text : mendStart(text, count);
      if (!opening) return null;
      for (let next = i + 1; opening.length < 260 && next < i + 8 && next < pieces.length; next++) {
        const more = tidy(pieces[next]);
        if (isHeading?.[next] || !reads(more) || !/^["'“‘(]?\p{Lu}/u.test(more) || !/[.!?:"'”’—]$/.test(opening)) break;
        opening += `\n${more}`;
      }
      if (opening.length < 90) return null;
      return opening.length > LONGEST ? opening.slice(0, opening.lastIndexOf(' ', LONGEST)) : opening;
    }
    return undefined;
  };

  for (let i = 0; i < pieces.length; i++) {
    const heading = pieces[i].trim();
    if (heading.length > 90 || !FIRST.test(heading)) continue;
    const found = from(i + 1, 7);
    if (found !== undefined) return found;
  }
  if (!clean) return null;
  // A tale without chapters: the first real paragraph under something that isn't a preface.
  for (let i = 0; i < Math.min(pieces.length, 60); i++) {
    const heading = pieces[i].trim();
    if (heading.length > 70 || BEFORE.test(heading) || FRONT.test(heading) || pieces[i + 1]?.includes('\n')) continue;
    const next = tidy(pieces[i + 1] ?? '');
    if (next.length > 140 && isProse(next) && !FRONT.test(next)) return from(i + 1, 1) ?? null;
  }
  return null;
}

/** The archive's text of a scanned book has an empty line between paragraphs and two spaces between words. */
export const piecesOfScan = (text: string) =>
  text
    .replace(/\r/g, '')
    .split(/\n[ \t]*\n+/)
    .filter(piece => piece.trim());
