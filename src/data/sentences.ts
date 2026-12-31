/** Where a sentence could end. In scans the bar that ends a Hindi one is often taken for another. */
const END = /(?:[.!?।॥…]+|(?<=[\u0900-\u097f]) ?\|)["'”’»)\]]*(?=\s)/gu;
/** A full stop after these ends nothing. */
const SHORT =
  /(?:^|[\s("'“‘[])(?:mrs?|ms|messrs|mme|mlle|dr|st|prof|capt|col|gen|lieut|lt|sgt|maj|rev|hon|esq|jr|sr|vs|viz|cf|no|nos|vol|fig|pp?|ch|ed|e\.g|i\.e|डॉ|पं)\.$/iu;
/** Nor after the first letter of a name. "It is I." is a sentence. */
const INITIAL = /(?:^|[\s.("'“‘[])(?!I\.)\p{Lu}\.$/u;
/** "Hush!" said the Rabbit. */
const GOES_ON = /^\s+["'“‘«([—–-]*\p{Ll}/u;

/** The sentences of a paragraph: where each begins, and where it ends. */
export function sentencesOf(text: string): [from: number, to: number][] {
  const sentences: [number, number][] = [];
  let from = text.length - text.trimStart().length;
  for (const match of text.matchAll(END)) {
    const to = match.index + match[0].length;
    const before = text.slice(from, to);
    if (match[0] === '.' && (SHORT.test(before) || INITIAL.test(before))) continue;
    const after = text.slice(to, to + 40);
    if (GOES_ON.test(after)) continue;
    sentences.push([from, to]);
    from = to + (after.length - after.trimStart().length);
  }
  const end = text.trimEnd().length;
  if (from < end) sentences.push([from, end]);
  return sentences;
}

/** The sentence with this letter in it, or before it. */
export function sentenceAt(text: string, letter: number): [from: number, to: number] | null {
  const sentences = sentencesOf(text);
  const next = sentences.findIndex(([from]) => from > letter);
  return sentences.at(next < 0 ? -1 : Math.max(0, next - 1)) ?? null;
}
