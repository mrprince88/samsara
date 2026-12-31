import { Image } from 'react-native';
import { Device } from '../native';
import { getValue, setValue } from './db';
import { findIn, fold } from './find';
import { getJson, HttpError, request } from './http';
import { keyOf, pageInFile } from './issues';
import { TEXT_EXTENSIONS } from './mappers';
import { decodeEntities } from './text';
import type { BookFile, ItemDetail } from './types';

/** A scanned page: its address, width and height. */
export type Scan = [url: string, width: number, height: number];

/** The archive lends this book, so its pages are only shown on archive.org, to whoever borrowed it. */
export class LentBookError extends Error {}

interface ReaderResponse {
  data?: ReaderResponse & { isRestricted?: boolean };
  brOptions?: {
    data?: { uri?: string; width?: number; height?: number; leafNum?: number }[][];
  };
}

export interface Scans {
  pages: Scan[];
  /** Where each page comes in the archive's list, counting from 0, which is what its text is asked for by. */
  numbers: number[];
  /** Its number among all that was photographed, some of which isn't shown. */
  leaves: number[];
  /** How many pages the archive's list has. */
  total: number;
}

/** Reads the page list that archive.org's own reader starts from. Pages come in spreads of one or two. */
export function mapScans(response: ReaderResponse): Scans {
  const book = response.data?.brOptions ? response.data : response;
  if (book.data?.isRestricted) throw new LentBookError();
  const { data = [] } = book.brOptions ?? {};
  const list = data.flat();
  const shown = list
    .map((page, number) => ({ ...page, number }))
    .filter(({ uri, width, height }) => uri?.startsWith('https://') && width && height);
  return {
    pages: shown.map(({ uri, width, height }): Scan => [uri!, width!, height!]),
    numbers: shown.map(({ number }) => number),
    leaves: shown.map(({ leafNum, number }) => leafNum ?? number),
    total: list.length,
  };
}

export function scansUrl(detail: Pick<ItemDetail, 'itemId' | 'scans' | 'home'>): string | null {
  if (!detail.scans || !detail.home) return null;
  const { server, dir } = detail.home;
  const params = {
    id: detail.itemId,
    itemPath: dir,
    server,
    format: 'jsonp',
    subPrefix: detail.scans,
    requestUri: `/details/${detail.itemId}`,
  };
  const query = Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return `https://${server}/BookReader/BookReaderJSIA.php?${query.join('&')}`;
}

/** Asks the two servers that have a book for every other page, so neither has to do all the work. */
export function shareOut(scans: Scans, home: ItemDetail['home']): Scans {
  if (!home?.twin) return scans;
  // In a fixed order, so that a page kept on the phone is found again whichever server answered this time.
  const servers = [home.server, home.twin].sort();
  const pages = scans.pages.map(([url, width, height], i): Scan => {
    const host = servers.find(server => url.startsWith(`https://${server}/`));
    return [host ? url.replace(host, servers[i % 2]) : url, width, height];
  });
  return { ...scans, pages };
}

/** The page list of a long book takes a tenth of a megabyte or more, so only those of the last few are kept. */
const AT_HAND = 6;
const known = new Map<string, Promise<Scans>>();

/** The archive keeps every book twice, on servers that differ in one digit, and answers with either. */
const whereabouts = ({ home, scans }: ItemDetail) => `${home?.server.replace(/^ia\d/, '')}${home?.dir}/${scans}`;

/** The server that makes page lists is often busy for a moment, and fine after that. */
async function patiently<T>(ask: () => Promise<T>): Promise<T> {
  for (const pause of [1000, 3000]) {
    try {
      return await ask();
    } catch (error) {
      if (error instanceof LentBookError) throw error;
      await new Promise<void>(resolve => setTimeout(resolve, pause));
    }
  }
  return ask();
}

/** How long to wait for one server before asking the other as well. */
const SLOW = 2500;

/** The page list, from whichever of the book's two servers is first with it. */
function askBoth(detail: ItemDetail): Promise<ReaderResponse> {
  const { home } = detail;
  const first = getJson<ReaderResponse>(scansUrl(detail)!);
  if (!home?.twin) return first;
  const other = { ...detail, home: { ...home, server: home.twin } };
  return new Promise((resolve, reject) => {
    let left = 2;
    const lose = (error: unknown) => --left === 0 && reject(error);
    let asked = false;
    const second = () => {
      if (asked) return;
      asked = true;
      getJson<ReaderResponse>(scansUrl(other)!).then(resolve, lose);
    };
    const timer = setTimeout(second, SLOW);
    first.then(
      answer => {
        clearTimeout(timer);
        resolve(answer);
      },
      error => {
        clearTimeout(timer);
        second();
        lose(error);
      },
    );
  });
}

/** The shape of a page, if there's no telling. */
const USUAL = { width: 1000, height: 1300 };

/**
 * A few uploads have their pages but no list of them, so the archive's own reader can't open those. The file the pages are
 * in can be looked into, and one page says how large they all are, more or less. The view puts one of another shape in a
 * page of this one.
 */
async function lookIntoFile({ itemId, home, scans }: ItemDetail): Promise<Scans> {
  const { server, dir } = home!;
  const list = await request(
    `https://${server}/view_archive.php?archive=${encodeURIComponent(`${dir}/${scans}_jp2.zip`)}`,
  );
  const names = [...list.matchAll(/>([^<>]+\.jp2)<\/a>/g)].map(([, name]) => decodeEntities(name));
  const urls = names.map(name => pageInFile(server, dir, itemId, scans!, name));
  if (urls.length === 0) throw new Error('The archive sent no pages for this book.');
  const by = 4;
  const { width, height } = await Image.getSize(`${urls[Math.min(2, urls.length - 1)]}&scale=${by}&rotate=0`).then(
    size => ({ width: size.width * by, height: size.height * by }),
    () => USUAL,
  );
  const places = urls.map((_, i) => i);
  return { pages: urls.map((url): Scan => [url, width, height]), numbers: places, leaves: places, total: urls.length };
}

async function askForPages(detail: ItemDetail): Promise<Scans> {
  if (detail.bare) return lookIntoFile(detail);
  try {
    return mapScans(await askBoth(detail));
  } catch (error) {
    if (error instanceof HttpError && /scan ?data/i.test(error.body)) return lookIntoFile(detail);
    throw error;
  }
}

/** Asked for as soon as a book's page opens, so the pages are ready by the time someone presses Read. */
export function loadScans(detail: ItemDetail): Promise<Scans> {
  if (!scansUrl(detail)) return Promise.reject(new Error('This book has no pages to show.'));
  const where = whereabouts(detail);
  const already = known.get(where);
  if (already) return already;
  // A book read before opens at once, from the list it left behind, unless the archive has moved it since.
  const kept = getValue<{ where: string; scans: Scans } | null>(keptAs(keyOf(detail)), null);
  const asked =
    // One kept by an older version doesn't say which leaves they are.
    kept?.where === where && kept.scans.leaves
      ? Promise.resolve(shareOut(kept.scans, detail.home))
      : patiently(async () => {
          const scans = await askForPages(detail);
          if (scans.pages.length === 0) throw new Error('The archive sent no pages for this book.');
          return shareOut(scans, detail.home);
        });
  known.set(where, asked);
  if (known.size > AT_HAND) known.delete(known.keys().next().value!);
  // A failure is forgotten, so trying again asks again.
  asked.catch(() => known.delete(where));
  return asked;
}

const keptAs = (key: string) => `scans:${key}`;

/** The books last read, whose page lists stay on the device. */
export function keepScans(detail: ItemDetail, scans: Scans) {
  const key = keyOf(detail);
  const others = getValue<string[]>('scansKept', []).filter(other => other !== key);
  for (const other of others.slice(19)) setValue(keptAs(other), null);
  setValue('scansKept', [key, ...others.slice(0, 19)]);
  setValue(keptAs(key), { where: whereabouts(detail), scans });
}

/**
 * The archive takes seconds over each page, so the one a book opens at is fetched while its cover is looked at. The
 * small version comes first, and those of the pages after it.
 */
export async function readAhead(detail: ItemDetail, page: number | null) {
  const { pages } = await loadScans(detail);
  const from = Math.min(page ?? 1, pages.length) - 1;
  for (const [url, width] of pages.slice(from, from + 3)) Device.readAhead(url, width, true);
  const [url, width] = pages[from];
  Device.readAhead(url, width, false);
}

/**
 * Paragraphs of a page of a PDF, which only knows its lines. A line that ends a sentence well short of the margin
 * ends a paragraph.
 */
export function paragraphsOf(text: string): string[] {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const full = Math.max(...lines.map(line => line.length)) * 0.8;
  const paragraphs = [''];
  for (const line of lines) {
    const last = paragraphs.length - 1;
    if (!line) {
      if (paragraphs[last]) paragraphs.push('');
      continue;
    }
    const cut = /\p{L}[-\u00ad\u00ac]$/u.test(paragraphs[last]) && /^\p{Ll}/u.test(line);
    if (cut) paragraphs[last] = paragraphs[last].slice(0, -1) + line;
    else paragraphs[last] += (paragraphs[last] ? ' ' : '') + line;
    if (line.length < full && /[.!?:"'”’»]$/.test(line)) paragraphs.push('');
  }
  return paragraphs.filter(paragraph => /[\p{L}\d]/u.test(paragraph));
}

/** Paragraphs as the archive's text recognition read them. Words cut in two at the end of a line are joined. */
export function tidyParagraphs(read: readonly string[]): string[] {
  const paragraphs: string[] = [];
  for (const paragraph of read) {
    const text = decodeEntities(paragraph)
      .replace(/(\p{L})[-¬]\n(?=\p{Ll})/gu, '$1')
      // Where the lines have been put together already: "fore- finger", but "well- to-do".
      .replace(/(\p{L})[-¬] (?=\p{Ll}+(-?))/gu, (_, letter: string, more: string) => letter + more)
      .replace(/\s+/g, ' ')
      .replace(/ ([;:,.!?])(?= |$)/g, '$1')
      .trim();
    // Specks and stains are read as stray marks.
    const said = text.match(/[\p{L}\p{M}\p{N}]/gu)?.length ?? 0;
    if (said === 0 || said / text.replace(/\s/g, '').length < 0.6) continue;
    // A sentence that goes on wasn't the end of a paragraph.
    const last = paragraphs.at(-1);
    if (last && /[\p{L},;-]$/u.test(last) && last.length > 60 && /^\p{Ll}/u.test(text)) {
      paragraphs[paragraphs.length - 1] = `${last} ${text}`;
    } else paragraphs.push(text);
  }
  return paragraphs;
}

/** Paragraphs of one page, with where each word stands on it. */
export const mapPageText = (xml: string): string[] =>
  tidyParagraphs(
    xml
      .split(/<PARAGRAPH\b/)
      .slice(1)
      .map(paragraph =>
        paragraph
          .split(/<LINE\b/)
          .slice(1)
          .map(line => [...line.matchAll(/<WORD\b[^>]*>([^<]*)<\/WORD>/g)].map(word => word[1].trim()).join(' '))
          .join('\n'),
      ),
  );

const texts = new Map<string, Promise<string[]>>();

function askPage(detail: ItemDetail, number: number): Promise<string> {
  if (!detail.scans || !detail.home) return Promise.reject(new Error('This book has no text.'));
  const { server, dir } = detail.home;
  const path = encodeURIComponent(`${dir}/${detail.scans}_djvu.xml`);
  return request(`https://${server}/BookReader/BookReaderGetTextWrapper.php?path=${path}&mode=djvu_xml&page=${number}`);
}

/** What's written on a scanned page, for reading aloud or in larger type. */
export function pageText(detail: ItemDetail, number: number): Promise<string[]> {
  const key = `${detail.home?.dir}/${detail.scans}/${number}`;
  const already = texts.get(key);
  if (already) return already;
  const asked = askPage(detail, number).then(mapPageText);
  texts.set(key, asked);
  if (texts.size > 60) texts.delete(texts.keys().next().value!);
  asked.catch(() => texts.delete(key));
  return asked;
}

/** Something on a page: its left, top, right and bottom, as parts of the page's width and height. */
export type Box = [left: number, top: number, right: number, bottom: number];

/** Where some words stand on a page. Those beside each other on a line are in one box. */
export function boxesIn(xml: string, asked: string): Box[] {
  const [, across, down] = (/<OBJECT\b[^>]*? width="(\d+)" height="(\d+)"/.exec(xml) ?? []).map(Number);
  if (!across || !down) return [];
  let text = '';
  const words = xml.split(/<LINE\b/).flatMap((line, row) =>
    [...line.matchAll(/<WORD\b[^>]*?coords="(\d+),(\d+),(\d+),(\d+)[^"]*"[^>]*>([^<]*)</g)].map(
      ([, left, bottom, right, top, word]) => {
        const from = text.length;
        text += `${decodeEntities(word).trim()} `;
        const box: Box = [Number(left) / across, Number(top) / down, Number(right) / across, Number(bottom) / down];
        return { row, from, to: text.length - 1, box };
      },
    ),
  );
  return findIn([fold(text)], asked).flatMap(({ from, to }) => {
    const lines = new Map<number, Box>();
    for (const { row, box, ...word } of words) {
      if (word.from >= to || word.to <= from) continue;
      const line = lines.get(row);
      lines.set(
        row,
        line
          ? [Math.min(line[0], box[0]), Math.min(line[1], box[1]), Math.max(line[2], box[2]), Math.max(line[3], box[3])]
          : box,
      );
    }
    return [...lines.values()];
  });
}

export const boxesOn = async (detail: ItemDetail, number: number, words: string): Promise<Box[]> =>
  boxesIn(await askPage(detail, number), words);

/** Files whose text is set to fit the screen. */
export const FLOWING = ['epub', ...TEXT_EXTENSIONS];

/** How a book opens without being downloaded first, or null if it has to be. */
export function streamable(detail: ItemDetail, file: BookFile | null): 'text' | 'scans' | null {
  if (detail.lent) return null;
  if (file && FLOWING.includes(file.extension)) return 'text';
  return detail.scans && detail.home ? 'scans' : null;
}
