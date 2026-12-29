/**
 * Writes src/data/genres.json: the books to read and hear on every subject of the home pages. They're chosen by hand in
 * genres.json, as "title; author". This finds the scan and the recording of each that most people open. LibriVox's
 * best-loved recordings on a subject fill what's left of its list.
 *
 *   node scripts/home/genres.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const EACH = 24;
const AT_ONCE = 8;
const FIELDS = [
  'identifier',
  'title',
  'creator',
  'mediatype',
  'language',
  'downloads',
  'avg_rating',
  'runtime',
  'year',
  'imagecount',
];
/** Books anyone may read whole, from the archive's libraries, and recordings by LibriVox. */
const KINDS = {
  read: 'mediatype:texts AND NOT collection:(opensource OR inlibrary OR printdisabled OR no-preview)',
  listen: 'collection:librivoxaudio AND mediatype:audio',
};

/** LibriVox's own names for what a button says. */
const CALLED = {
  Detective: ['detective'],
  'Ghost stories': ['ghost', 'horror'],
  'Fairy tales': ['fairy tales', 'folklore'],
  Children: ['children'],
  Letters: ['letters', 'correspondence'],
  History: ['history'],
  Essays: ['essays', 'essay'],
};

const file = name => new URL(name, import.meta.url);

async function archive(query, rows) {
  const url = new URL('https://archive.org/advancedsearch.php');
  url.searchParams.set('q', `${query} AND language:(eng OR english)`);
  for (const field of FIELDS) url.searchParams.append('fl[]', field);
  url.searchParams.append('sort[]', 'downloads desc');
  url.searchParams.set('rows', String(rows));
  url.searchParams.set('output', 'json');
  for (let attempt = 1; ; attempt++) {
    try {
      const { response, error } = await (await fetch(url, { signal: AbortSignal.timeout(45_000) })).json();
      if (response) return response.docs;
      throw new Error(error ?? 'archive.org sent no answer');
    } catch (error) {
      if (attempt === 5) throw error;
      await pause(attempt * 2000);
    }
  }
}

/** Runs `job` for each of `list`, a few at a time. */
async function each(list, job) {
  const results = [];
  const waiting = list.entries();
  let done = 0;
  const worker = async () => {
    for (const [i, one] of waiting) {
      results[i] = await job(one);
      if (++done % 20 === 0) console.log(`${done} of ${list.length}`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return results;
}

const words = text =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']s?\b/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .toLowerCase();
const key = text =>
  words(text.replace(/\([^)]*\)|\b(?:version|vol(?:ume|\.)?|part) \w+/gi, '')).replace(/^(?:the|an?) /, '');

/** Books about a book, and pieces of one. */
const NOT_IT =
  /\b(?:study|notes|guide|companion|criticism|commentary|vol|volume|volumes|selections?|scenes|concordance|dramatized|parody|index|chapters?|excerpts?|abridged|sample)\b/i;

/** Without words that have an apostrophe, which the archive writes and splits in more than one way. */
const sought = title => words(title.replace(/\S*[’']\S*/g, ' ')) || words(title);
const queryOf = ({ title, author }) =>
  `(title:(${sought(title)})${words(author) === words(title) ? '' : ` AND creator:(${words(author)})`})`;

/** The edition most people open, out of those that have the name of the book. `docs` can hold other books too. */
function best({ title, author }, docs) {
  const wanted = key(title);
  const named = doc => key([doc.title].flat().join(' '));
  const by = doc => words([doc.creator ?? ''].flat().join(' '));
  const theirs = words(author) === words(title) ? docs : docs.filter(doc => by(doc).includes(words(author)));
  const good = theirs.filter(doc => !NOT_IT.test(doc.title));
  return (
    good.find(doc => named(doc) === wanted) ??
    good.find(doc => named(doc).startsWith(wanted)) ??
    good.find(doc => named(doc).includes(wanted)) ??
    theirs.find(doc => named(doc).startsWith(wanted))
  );
}

const TOGETHER = 6;

/** Asks for a few books at once. One whose namesakes were crowded out of the answer is then asked for by itself. */
async function find(few) {
  const docs = await archive(`(${few.map(queryOf).join(' OR ')}) AND ${KINDS[few[0].side]}`, 400);
  const results = [];
  for (const one of few)
    results.push(best(one, docs) ?? best(one, await archive(`${queryOf(one)} AND ${KINDS[one.side]}`, 30)));
  return results;
}

const genres = Object.entries(JSON.parse(await readFile(file('genres.json'), 'utf8')));
const books = new Map();
const jobs = ['read', 'listen'].flatMap(side =>
  genres.flatMap(([genre, titles]) =>
    titles.map(line => {
      const [title, author] = line.split('; ');
      return { side, genre, title, author };
    }),
  ),
);
const parts = ['read', 'listen'].flatMap(side => {
  const those = jobs.filter(job => job.side === side);
  return Array.from({ length: Math.ceil(those.length / TOGETHER) }, (_, i) =>
    those.slice(i * TOGETHER, (i + 1) * TOGETHER),
  );
});
const found = (await each(parts, find)).flat();
const missing = jobs.filter((_, i) => !found[i]);

const list = { read: {}, listen: {}, books: [] };
const fill = (side, genre, docs) => {
  const chosen = (list[side][genre] ??= []);
  const titles = new Set(chosen.map(id => key(books.get(id).title)));
  for (const doc of docs) {
    if (!doc || chosen.length === EACH || titles.has(key([doc.title].flat().join(' ')))) continue;
    const { ...book } = doc;
    books.set(doc.identifier, { ...book, title: [doc.title].flat()[0] });
    titles.add(key(books.get(doc.identifier).title));
    chosen.push(doc.identifier);
  }
};
for (const side of ['read', 'listen'])
  for (const [genre] of genres)
    fill(
      side,
      genre,
      found.filter((_, i) => jobs[i].side === side && jobs[i].genre === genre),
    );
const loved = await each(genres, ([genre]) => {
  const subjects = (CALLED[genre] ?? [genre.toLowerCase()]).map(subject => `subject:"${subject}"`).join(' OR ');
  return archive(`${KINDS.listen} AND (${subjects})`, 60);
});
genres.forEach(([genre], i) => {
  // LibriVox celebrates its birthday with a bit of everything.
  fill(
    'listen',
    genre,
    loved[i].filter(doc => !/anniversary|coffee break|collection|librivox/i.test(doc.title)),
  );
});

const used = new Set([...Object.values(list.read), ...Object.values(list.listen)].flat());
list.books = [...books.values()].filter(book => used.has(book.identifier));
await writeFile(file('../../src/data/genres.json'), `${JSON.stringify(list)}\n`);
for (const [genre] of genres)
  console.log(`${genre}: ${list.read[genre].length} to read, ${list.listen[genre].length} to hear`);
console.log(`${list.books.length} books`);
console.log(`Not found: ${missing.map(({ side, title }) => `${title} (${side})`).join(', ')}`);
