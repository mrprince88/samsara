/**
 * Writes src/data/comics.json: the comics of comics.json, chosen by hand, with what the archive's catalogue says of each and
 * how many issues are in it. Many are a whole series in one upload.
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
    const { id, title, also, creator, language, cover, book } = next.comic;
    const { files, metadata: about } = await metadata(id);
    if (!about) {
      console.warn(`   not at the archive any more: ${id}`);
      continue;
    }
    const issues = issuesIn(files);
    if (issues.size === 0) {
      console.warn(`   nothing to read in it: ${id}`);
      continue;
    }
    if (cover && !issues.has(cover[0])) throw new Error(`${id} has no issue called ${cover[0]}`);
    const listed = cover && files.some(({ name }) => name === `${cover[0]}_scandata.xml`);
    found[next.place] = {
      identifier: id,
      mediatype: 'texts',
      language,
      title,
      also,
      book,
      creator,
      issues: issues.size > 1 ? issues.size : undefined,
      // The archive finds a page by its number only where it has a list of them.
      cover: cover && [...cover, ...(listed ? [] : ['bare'])],
    };
  }
}
await Promise.all(Array.from({ length: 12 }, lookUp));
const whole = found.filter(Boolean);
await writeFile(file('../../src/data/comics.json'), `${JSON.stringify(whole)}\n`);
console.log(
  `${whole.length} of ${comics.length} comics, ${whole.filter(({ issues }) => issues).length} of them series`,
);
