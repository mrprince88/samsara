import { Device } from '../native';
import { spokenText, type AloudPart, type AloudText } from './aloud';
import { getValue, setValue } from './db';
import { keyOf } from './issues';
import { keepScans, loadScans, pageText, paragraphsOf, tidyParagraphs, type Scans } from './scans';
import { decodeEntities } from './text';
import type { ItemDetail } from './types';

/** Every page has room for as many paragraphs, so that one can be filled in without moving the others. */
const ROOM = 40;

/** What's written in a scanned book: the paragraphs of its pages, one after another. */
export interface ScanText {
  /** `ROOM` for each page, most of them empty. */
  paragraphs: string[];
  pages: number;
  /** It was read off pictures by a computer, which makes mistakes. */
  recognised: boolean;
  /** Which pages are there, while the rest is on its way. */
  only?: ReadonlySet<number>;
}

/** A page that isn't there yet is null. */
export function joinPages(pages: readonly (string[] | null)[], recognised: boolean): ScanText {
  const paragraphs = pages.flatMap(page => {
    const all = page ?? [];
    const kept = all.length > ROOM ? [...all.slice(0, ROOM - 1), all.slice(ROOM - 1).join('\n')] : all;
    return [...kept, ...Array<string>(ROOM - kept.length).fill('')];
  });
  const only = pages.includes(null) ? new Set(pages.flatMap((page, i) => (page ? [i + 1] : []))) : undefined;
  return { paragraphs, pages: pages.length, recognised, only };
}

/** Pages count from 1. */
export const startOf = (page: number) => (page - 1) * ROOM;

/** The page a paragraph is on. */
export const pageAt = (paragraph: number) => Math.floor(paragraph / ROOM) + 1;

export const has = ({ only }: ScanText, page: number) => !only || only.has(page);

export const paragraphsOn = ({ paragraphs }: ScanText, page: number): string[] =>
  paragraphs.slice(startOf(page), startOf(page + 1)).filter(Boolean);

/** The whole book, with the pages that are being read just as they were. */
export function fillIn(whole: ScanText, some: ScanText): ScanText {
  if (!some.only || some.pages !== whole.pages) return whole;
  const paragraphs = [...whole.paragraphs];
  for (const page of some.only) {
    for (let i = startOf(page); i < startOf(page + 1); i++) paragraphs[i] = some.paragraphs[i];
  }
  return { ...whole, paragraphs };
}

/** Pages that make up a part of the book, as nobody knows where the chapters of a scan begin. */
const PAGES_A_PART = 10;

/** A sentence that's over. */
const ENDED = /[.!?:;।॥…"'”’»)\]]$/;

const bare = (text: string) => text.replace(/[^\p{L}\p{M}]/gu, '').toLowerCase();

/** What stands over or under the text of many pages, such as the book's name. */
function runningHeads(text: ScanText): (paragraph: number) => boolean {
  const edges = new Set<number>();
  const seen = new Map<string, number>();
  for (let page = 1; page <= text.pages; page++) {
    const count = paragraphsOn(text, page).length;
    if (count === 0) continue;
    for (const at of new Set([startOf(page), startOf(page) + count - 1])) {
      if (text.paragraphs[at].length > 70) continue;
      edges.add(at);
      const key = bare(text.paragraphs[at]);
      if (key) seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  return at => {
    if (!edges.has(at)) return false;
    const key = bare(text.paragraphs[at]);
    const words = text.paragraphs[at];
    const capitals = /\p{Lu}/u.test(words) && !/\p{Ll}/u.test(words);
    // A page number is on its own, or beside a title in capitals.
    if (!key || (capitals && /^\d+\s|\s\d+$/.test(words))) return true;
    // "Yes," someone says at the top of more than one page.
    return seen.get(key)! >= 3 && (capitals || !ENDED.test(words));
  };
}

const SENTENCE = /^.{0,400}?[.!?।॥…]["'”’»)\]]*(?=\s|$)/su;

/** The pages that a page is read together with. A few at the end aren't a part of their own. */
function partAround(page: number, pages: number): { from: number; to: number } {
  const last = Math.max(0, Math.ceil(pages / PAGES_A_PART - 1.5));
  const part = Math.min(last, Math.floor((page - 1) / PAGES_A_PART));
  return { from: part * PAGES_A_PART + 1, to: part === last ? pages : (part + 1) * PAGES_A_PART };
}

/** What's said of a scan. A sentence that runs over the page is said in one go, with the page it begins on. */
export function aloudScan(title: string, text: ScanText): AloudText {
  const { pages, paragraphs } = text;
  const isHead = runningHeads(text);
  const words = paragraphs.map((paragraph, i) =>
    !paragraph || isHead(i)
      ? ''
      : // The bar that ends a Hindi sentence is often taken for another one.
        spokenText({ type: 'text', text: paragraph.replace(/([\u0900-\u097f]["'”’]?) ?\|(?=\s|$)/g, '$1।') }),
  );
  const parts: AloudPart[] = [];
  for (let page = 1; page <= pages; ) {
    const { from, to } = partAround(page, pages);
    let whole = true;
    for (let i = from; i <= to; i++) {
      whole &&= has(text, i);
      if (i < to) carryOver(words, i);
    }
    const [begin, end] = [startOf(from), startOf(to + 1)];
    const letters = words.slice(begin, end).reduce((sum, said) => sum + said.length, 0);
    const name = from === 1 && to === pages ? title : `Pages ${from}–${to}`;
    if (letters > 0 && whole) parts.push({ title: name, from: begin, to: end, letters });
    page = to + 1;
  }
  return { words, parts };
}

/** Lets the last sentence of a page end there, if it goes on over the next one. */
function carryOver(words: string[], page: number) {
  const middle = startOf(page + 1);
  let last = middle - 1;
  while (last >= startOf(page) && !words[last]) last--;
  let first = middle;
  while (first < startOf(page + 2) && !words[first]) first++;
  if (last < startOf(page) || first >= startOf(page + 2)) return;
  if (words[last].length < 60 || ENDED.test(words[last])) return;
  const rest = words[first].match(SENTENCE)?.[0];
  if (!rest) return;
  const cut = /\p{L}[-¬]$/u.test(words[last]) && /^\p{Ll}/u.test(rest);
  words[last] = cut ? words[last].slice(0, -1) + rest : `${words[last]} ${rest}`;
  words[first] = words[first].slice(rest.length).trim();
}

const told = new WeakMap<ScanText, AloudText>();

/** The same, worked out once. */
export function aloudOfScan(title: string, text: ScanText): AloudText {
  let aloud = told.get(text);
  if (!aloud) told.set(text, (aloud = aloudScan(title, text)));
  return aloud;
}

/** The archive's text of a whole scan, one paragraph to a line, with where each leaf begins and ends in it. */
type Leaves = [from: number, to: number][];

const LETTERS = /[^\p{L}\p{M}\p{N}]/gu;

/**
 * Which leaf of the text each page shown is. The text counts every leaf that was photographed, and the reader leaves
 * some out, so one page tells how the two go together.
 */
async function leavesOf(detail: ItemDetail, scans: Scans, text: string, leaves: Leaves): Promise<number[]> {
  const { numbers } = scans;
  if (leaves.length === scans.total) return numbers;
  const all = [scans.leaves, scans.leaves.map(leaf => leaf - 1), numbers];
  const found = getValue<Record<string, number>>(WAYS, {});
  const key = keyOf(detail);
  if (all[found[key]]) return all[found[key]];
  const said = (leaf: number) => text.slice(...(leaves[leaf] ?? [0, 0])).replace(LETTERS, '');
  for (const part of [0.5, 0.3, 0.7]) {
    const at = Math.floor(numbers.length * part);
    const page = (await pageText(detail, numbers[at])).join('').replace(LETTERS, '').slice(0, 60);
    if (page.length < 30) continue;
    const way = all.findIndex(leaf => said(leaf[at]).includes(page));
    if (way < 0) continue;
    setValue(WAYS, { ...found, [key]: way });
    return all[way];
  }
  throw new Error("The text doesn't go with the pages.");
}
/** What was found out about each book, so that a downloaded one needs no connection for it. */
const WAYS = 'scanLeaves';

/** The small file with all the words, which the archive has for most of its scans. */
async function fromLeaves(detail: ItemDetail, scans: Scans, base: string): Promise<ScanText> {
  const [text, index] = await Promise.all([
    Device.readText(`${base}_hocr_searchtext.txt.gz`, 0),
    Device.readText(`${base}_hocr_pageindex.json.gz`, 0),
  ]);
  const leaves = JSON.parse(index) as Leaves;
  const which = await leavesOf(detail, scans, text, leaves);
  const pages = which.map(leaf => tidyParagraphs(text.slice(...(leaves[leaf] ?? [0, 0])).split('\n')));
  return joinPages(pages, true);
}

/** The large one, that says where every word stands. The phone only keeps the words. */
async function fromLayout(scans: Scans, base: string): Promise<ScanText> {
  const pages = (await Device.readText(`${base}_djvu.xml`, 0)).split('\f').slice(1);
  if (pages.length < scans.total) throw new Error("The text doesn't go with the pages.");
  return joinPages(
    scans.numbers.map(number => tidyParagraphs(pages[number].split('\u2029').slice(1))),
    true,
  );
}

const known = new Map<string, Promise<ScanText>>();

/** Keeps the last two, as a long book is a few megabytes. */
function once(key: string, ask: () => Promise<ScanText>): Promise<ScanText> {
  const already = known.get(key);
  if (already) return already;
  const asked = ask().then(text => {
    if (!text.paragraphs.some(Boolean)) throw new Error('This book has no text.');
    return text;
  });
  known.set(key, asked);
  if (known.size > 2) known.delete(known.keys().next().value!);
  asked.catch(() => known.delete(key));
  return asked;
}

export function loadScanText(detail: ItemDetail, scans: Scans): Promise<ScanText> {
  const { home, scans: name } = detail;
  if (!name || !home) return Promise.reject(new Error('This book has no text.'));
  const base = `https://${home.server}${home.dir}/${encodeURIComponent(name)}`;
  return once(keyOf(detail), () => fromLeaves(detail, scans, base).catch(() => fromLayout(scans, base)));
}

/** No Hindi is written without these, whether it's a novel or an old poem. All have the signs that get jumbled first. */
const COMMON = new Set('है हैं के में की को से का नहीं ने भी था थी थे कि तो हो ही जो मैं'.split(' '));

/**
 * A PDF may show Hindi and hold something else: Latin letters that were only drawn as Hindi ones, or the right letters
 * in the wrong places. In a real book at least 4 words of a hundred are common ones, and in a jumbled one none.
 */
export function isHindi(text: string): boolean {
  const count = (letters: RegExp) => text.match(letters)?.length ?? 0;
  if (count(/\p{Script=Devanagari}/gu) <= count(/\p{Script=Latin}/gu)) return false;
  const words = text.match(/[\p{Script=Devanagari}]+/gu) ?? [];
  return words.length < 60 || words.filter(word => COMMON.has(word)).length / words.length > 0.015;
}

export const inHindi = (detail: ItemDetail | null) => /^hi/i.test(detail?.language ?? '');

/** The words a PDF holds. Null if it holds none, or none that make sense. */
export async function ownWords(uri: string, detail: ItemDetail | null): Promise<ScanText | null> {
  const own = await loadPdfText(uri).catch(() => null);
  if (!own || !inHindi(detail)) return own;
  return isHindi(own.paragraphs.filter(Boolean).slice(0, 400).join(' ')) ? own : null;
}

/** The words of a PDF on the device: its own, or the archive's. */
export async function loadTextOfPdf(uri: string, detail: ItemDetail | null): Promise<ScanText> {
  const own = await ownWords(uri, detail);
  if (own) return own;
  if (detail?.scans && detail.home && !detail.lent) {
    const scans = await loadScans(detail);
    keepScans(detail, scans);
    const { pages } = JSON.parse(await Device.pdfText(uri, 1)) as { pages: number };
    // Only the same number of pages means the same pages.
    if (scans.pages.length === pages) return loadScanText(detail, scans);
  }
  throw new Error('This book has no text.');
}

/** With a Hindi book come its words, if the file itself has none that make sense. Then it can be read aloud offline too. */
export async function keepWords(uri: string, detail: ItemDetail | null) {
  if (inHindi(detail)) await loadTextOfPdf(uri, detail);
}

/**
 * The pages around this one, which are asked for one by one. That's how the voice can begin while the rest of a long book
 * is still on its way. Near the end of a part the next one comes along.
 */
export async function loadSomePages(detail: ItemDetail, scans: Scans, page: number): Promise<ScanText> {
  const pages = scans.numbers.length;
  const { from, to } = partAround(page, pages);
  const end = page > to - 3 && to < pages ? partAround(to + 1, pages).to : to;
  const wanted = Array.from({ length: end - from + 1 }, (_, i) => from + i);
  const found: (string[] | null)[] = Array(pages).fill(null);
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = wanted.shift(); next; next = wanted.shift()) {
        found[next - 1] = await pageText(detail, scans.numbers[next - 1]);
      }
    }),
  );
  return joinPages(found, true);
}
const AT_ONCE = 6;

/** The archive's own PDFs hold some letters as they're written in a web page, and that twice over: "t&amp;gt;y". */
export const withoutCodes = (text: string) =>
  text.replace(/&amp;(?:amp|lt|gt|quot|#\d+);/g, code => decodeEntities(decodeEntities(code)));

/** What a PDF on the device says by itself, which it only tells since Android 15. */
function loadPdfText(uri: string): Promise<ScanText> {
  return once(uri, async () => {
    const { texts } = JSON.parse(await Device.pdfText(uri, 0)) as { texts: string[] | null };
    if (!texts) throw new Error('This device is too old to read the text of a PDF.');
    return joinPages(
      texts.map(text => paragraphsOf(withoutCodes(text))),
      false,
    );
  });
}
