/**
 * Writes src/data/pairs.json: which text each of the app's recordings was read from, so that people can go from
 * listening to reading and back. LibriVox says which of Project Gutenberg's books was read, and archive.org has a copy
 * of most of those. A pair only counts if the app itself can lay the chapters of both side by side.
 *
 *   node --experimental-transform-types scripts/both/pairs.mjs [a folder to keep what's downloaded in]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { inflateRawSync } from 'node:zlib';
import { load } from './appCode.mjs';

const { mapDetail, playableFiles, toReadOnline } = await load('mappers.ts');
const { partTitle } = await load('text.ts');
const { aloudText } = await load('aloud.ts');
const { align } = await load('both.ts');
const { parsePlainText, parseWebBook } = await load('textBook.ts');
const { parseEpub } = await load('epub.ts');

const AT_ONCE = 8;
const KEPT = process.argv[2] ?? join(tmpdir(), 'samsara-both');
const data = name => new URL(`../../src/data/${name}`, import.meta.url);
const json = async url => JSON.parse(await readFile(url, 'utf8'));

async function get(url) {
  for (let tries = 1; tries <= 4; tries++) {
    const answer = await fetch(url, { signal: AbortSignal.timeout(90_000) }).catch(() => null);
    if (answer?.ok) return Buffer.from(await answer.arrayBuffer());
    if (answer?.status === 404) return null;
    await pause(tries * 1500);
  }
  return null;
}

/** What's at an address, from the disk if it was asked for before. */
async function kept(name, url) {
  const path = join(KEPT, name);
  const before = await readFile(path).catch(() => null);
  if (before) return before;
  const found = await get(url);
  if (found) await writeFile(path, found);
  return found;
}

async function each(list, work) {
  const rest = [...list];
  const worker = async () => {
    while (rest.length > 0) await work(rest.shift());
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

/** The number of the Project Gutenberg book each LibriVox recording was read from. */
async function numbers() {
  const found = new Map();
  const pages = Array.from({ length: 100 }, (_, i) => i * 250);
  await each(pages, async offset => {
    const fields = '{id,url_text_source,url_zip_file}';
    const url = `https://librivox.org/api/feed/audiobooks?format=json&limit=250&offset=${offset}&fields=${fields}`;
    const { books = [] } = JSON.parse((await kept(`lv${offset}.json`, url)) ?? '{}');
    for (const book of Object.values(books)) {
      const recording = /(?:download|compress|details)\/([^/]+)/.exec(book.url_zip_file ?? '')?.[1];
      const number = /gutenberg\..*?\/(?:etext|ebooks|files|cache\/epub)\/(\d+)/.exec(book.url_text_source ?? '')?.[1];
      if (recording && number) found.set(recording.toLowerCase(), Number(number));
    }
  });
  return found;
}

/** The copy of each of those books that people at archive.org open most. */
async function copies() {
  const found = new Map();
  let cursor = '';
  do {
    const query = new URLSearchParams({
      q: 'collection:gutenberg AND mediatype:texts',
      fields: 'identifier,downloads',
      count: '10000',
      ...(cursor && { cursor }),
    });
    const page = JSON.parse(await get(`https://archive.org/services/search/v1/scrape?${query}`));
    for (const { identifier, downloads = 0 } of page.items) {
      const number = Number(/(\d{5})gut$/.exec(identifier)?.[1]);
      if (number && downloads >= (found.get(number)?.downloads ?? 0)) found.set(number, { identifier, downloads });
    }
    cursor = page.cursor;
  } while (cursor);
  return found;
}

/** The pages in an EPUB, which is a zip file. */
function pagesOf(zip) {
  const pages = {};
  const end = zip.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
    const [size, name, extra, comment] = [20, 28, 30, 32].map((o, i) =>
      (i ? zip.readUInt16LE : zip.readUInt32LE).call(zip, at + o),
    );
    const path = zip.toString('utf8', at + 46, at + 46 + name);
    if (/\.(xhtml|html?|xml|opf|ncx)$/i.test(path)) {
      const file = zip.readUInt32LE(at + 42);
      const start = file + 30 + zip.readUInt16LE(file + 26) + zip.readUInt16LE(file + 28);
      const packed = zip.subarray(start, start + size);
      pages[path] = (zip.readUInt16LE(at + 10) === 0 ? packed : inflateRawSync(packed)).toString('utf8');
    }
    at += 46 + name + extra + comment;
  }
  return pages;
}

const detail = async id => {
  const found = JSON.parse((await kept(`${id}.json`, `https://archive.org/metadata/${id}`)) ?? '{}');
  return found.metadata ? mapDetail(found, null) : null;
};

async function match(recording, text) {
  const [heard, read] = await Promise.all([detail(recording), detail(text)]);
  const main = read?.files.find(file => file.fileId === read.detail.mainFile);
  if (!heard || !main) return false;
  const file = toReadOnline(main, read.files);
  if (file.extension === 'pdf') return false;
  const content = await kept(`${text}.${file.extension}`, file.url);
  if (!content) return false;
  const words = () => content.toString('latin1');
  const book =
    file.extension === 'epub'
      ? parseEpub(pagesOf(content))
      : file.extension === 'txt'
      ? parsePlainText(words())
      : parseWebBook(read.detail.mainFile, words());
  const tracks = playableFiles(heard.files);
  return (
    align(
      aloudText(read.detail.title, book.blocks, book.contents),
      tracks.map(({ title, itemTitle, seconds }) => ({ title: partTitle(title, itemTitle), seconds })),
    ) !== null
  );
}

await mkdir(KEPT, { recursive: true });
const { listen } = await json(data('genres.json'));
const home = JSON.stringify(await json(data('home.json')));
const recordings = new Set([...Object.values(listen).flat(), ...home.match(/[\w.-]+_librivox/g)]);
const [number, copy] = await Promise.all([numbers(), copies()]);
const pairs = [];
await each(recordings, async recording => {
  const text = copy.get(number.get(recording.toLowerCase()))?.identifier;
  if (text && (await match(recording, text))) pairs.push([recording, text]);
});

// Of several recordings of a text, the app opens the first: the one most people have heard.
const query = new URLSearchParams({ rows: '1000', output: 'json' });
query.set('q', `identifier:(${pairs.map(([recording]) => recording).join(' OR ')})`);
for (const field of ['identifier', 'downloads']) query.append('fl[]', field);
const { response } = JSON.parse(await get(`https://archive.org/advancedsearch.php?${query}`));
const heard = new Map(response.docs.map(doc => [doc.identifier, doc.downloads]));
pairs.sort(([a], [b]) => (heard.get(b) ?? 0) - (heard.get(a) ?? 0));

await writeFile(data('pairs.json'), JSON.stringify(Object.fromEntries(pairs)));
console.log(`${pairs.length} of ${recordings.size} recordings have their text.`);
