/**
 * Writes src/data/comics.json: the comics of comics.json, chosen by hand, with what the archive's catalogue says of each and
 * how many issues are in it. Many are a whole series in one upload. Where that holds more than the series, `only` is what
 * the names of its parts begin with. A manga says whether its parts are volumes or chapters.
 *
 *   node scripts/home/comics.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const file = name => new URL(name, import.meta.url);

async function metadata(id) {
  for (let attempt = 1; ; attempt++) {
    try {
      const url = `https://archive.org/metadata/${encodeURIComponent(id)}`;
      return await (await fetch(url, { signal: AbortSignal.timeout(45_000) })).json();
    } catch (error) {
      if (attempt === 4) throw error;
      await pause(attempt * 2000);
    }
  }
}

/** Whether the archive finds a page by its number. It can't without a list of the pages, nor with some signs in a name. */
async function isFound(id, [set, page]) {
  const path = set.split('/').map(encodeURIComponent).join('/');
  for (let attempt = 1; ; attempt++) {
    const url = `https://archive.org/download/${id}/${path}/page/n${page}_w400.jpg`;
    const { ok, status } = await fetch(url, { signal: AbortSignal.timeout(45_000) }).catch(() => ({ status: 0 }));
    if (ok || status === 404) return ok;
    if (attempt === 4) throw new Error(`${id}: the archive answered ${status} for its cover`);
    await pause(attempt * 2000);
  }
}

/** The pages of each issue are filed by themselves. */
const issuesIn = files =>
  new Set(
    files
      .map(({ name }) => /^(.+)_(?:jp2|tif|jpg)\.(?:zip|tar)$/i.exec(name)?.[1])
      .filter(name => name && !/_(?:orig|raw)$/i.test(name)),
  );

const comics = JSON.parse(await readFile(file('comics.json'), 'utf8'));
const found = [];
const waiting = comics.map((comic, place) => ({ comic, place }));

async function lookUp() {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const { id, title, also, creator, language, cover, book, manga, only = '' } = next.comic;
    const { files, metadata: about } = await metadata(id);
    if (!about) {
      console.warn(`   not at the archive any more: ${id}`);
      continue;
    }
    const sets = issuesIn(files);
    const issues = [...sets].filter(name => name.startsWith(only));
    if (issues.length === 0) {
      console.warn(`   nothing to read in it: ${id}`);
      continue;
    }
    if (cover && !sets.has(cover[0])) throw new Error(`${id} has no issue called ${cover[0]}`);
    const byNumber = cover && (await isFound(id, cover));
    found[next.place] = {
      identifier: id,
      mediatype: 'texts',
      language,
      title,
      also,
      book,
      creator,
      manga,
      only: only || undefined,
      issues: issues.length > 1 ? issues.length : undefined,
      cover: cover && [...cover, ...(byNumber ? [] : ['bare'])],
    };
  }
}
await Promise.all(Array.from({ length: 12 }, lookUp));
const whole = found.filter(Boolean);
await writeFile(file('../../src/data/comics.json'), `${JSON.stringify(whole)}\n`);
console.log(
  `${whole.length} of ${comics.length} comics, ${whole.filter(({ issues }) => issues).length} of them series`,
);
