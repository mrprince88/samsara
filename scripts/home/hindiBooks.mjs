/**
 * Writes src/data/hindiBooks.json: the books of hindiBooks.json, chosen by hand for what's in them and for a scan that can
 * be read, with what the archive's catalogue says of each. There most have only English letters for a name.
 *
 *   node scripts/home/hindiBooks.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const FIELDS = ['identifier', 'mediatype', 'language', 'downloads', 'avg_rating', 'imagecount'];
const file = name => new URL(name, import.meta.url);

async function catalogued(ids) {
  const url = new URL('https://archive.org/advancedsearch.php');
  url.searchParams.set('q', `identifier:(${ids.map(id => `"${id}"`).join(' OR ')})`);
  for (const field of FIELDS) url.searchParams.append('fl[]', field);
  url.searchParams.set('rows', String(ids.length));
  url.searchParams.set('output', 'json');
  for (let attempt = 1; ; attempt++) {
    try {
      const { response } = await (await fetch(url, { signal: AbortSignal.timeout(45_000) })).json();
      return response.docs;
    } catch (error) {
      if (attempt === 5) throw error;
      await pause(attempt * 2000);
    }
  }
}

const books = JSON.parse(await readFile(file('hindiBooks.json'), 'utf8'));
/** Their authors' names in Hindi letters, for whoever searches in them. */
const authors = JSON.parse(await readFile(file('hindiAuthors.json'), 'utf8'));
const parts = [];
for (let i = 0; i < books.length; i += 40) parts.push(books.slice(i, i + 40).map(({ id }) => id));
const docs = new Map((await Promise.all(parts.map(catalogued))).flat().map(doc => [doc.identifier, doc]));
const found = books.flatMap(({ id, title, latin, creator, cover }) => {
  const doc = docs.get(id);
  if (!doc) console.warn(`   not at the archive any more: ${id}`);
  return doc
    ? [{ ...doc, identifier: id, title, latin, creator, author: authors[creator], cover, language: 'hin' }]
    : [];
});
await writeFile(file('../../src/data/hindiBooks.json'), `${JSON.stringify(found)}\n`);
console.log(`${found.length} of ${books.length} books`);
