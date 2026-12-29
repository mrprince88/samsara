/**
 * Writes src/data/home.json, the books the home pages start with, from sections.json. Looks every book up at
 * archive.org, so the app has the titles from the first moment. Books that are gone are left out.
 *
 *   node scripts/home/build.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const FIELDS = [
  'identifier',
  'title',
  'creator',
  'mediatype',
  'language',
  'downloads',
  'avg_rating',
  'collection',
  'runtime',
];
const file = name => new URL(name, import.meta.url);

const sections = JSON.parse(await readFile(file('sections.json'), 'utf8'));
const ids = [...new Set(sections.flatMap(section => (section.type === 'subjects' ? [] : section.ids)))];

async function look(part) {
  const url = new URL('https://archive.org/advancedsearch.php');
  url.searchParams.set('q', `identifier:(${part.join(' OR ')})`);
  for (const field of FIELDS) url.searchParams.append('fl[]', field);
  url.searchParams.set('rows', '200');
  url.searchParams.set('output', 'json');
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await (await fetch(url, { signal: AbortSignal.timeout(30_000) })).json();
      if (answer.response) return answer.response.docs;
      throw new Error(answer.error ?? 'archive.org sent no answer');
    } catch (error) {
      if (attempt === 5) throw error;
      await pause(attempt * 1500);
    }
  }
}

const found = new Map();
for (let i = 0; i < ids.length; i += 50)
  for (const doc of await look(ids.slice(i, i + 50))) found.set(doc.identifier, doc);

const books = ids.flatMap(id => {
  const doc = found.get(id);
  if (!doc) return [];
  // Of a book's collections the app only needs to know this one.
  const { collection, ...rest } = doc;
  return [[collection].flat().includes('no-preview') ? { ...rest, collection: 'no-preview' } : rest];
});
const list = {
  sections: sections.map(section =>
    section.type === 'subjects' ? section : { ...section, ids: section.ids.filter(id => found.has(id)) },
  ),
  books,
};
await writeFile(file('../../src/data/home.json'), JSON.stringify(list) + '\n');
console.log(`${books.length} books in ${sections.length} sections; ${ids.length - books.length} are gone.`);
