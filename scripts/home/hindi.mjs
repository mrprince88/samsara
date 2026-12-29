/**
 * Writes src/data/hindi.json, the pages of Hindi recordings, and the list of what's on each in the app's assets. They're
 * chosen by hand in hindi.json. On the archive most stories are items of their own; here they stand together by writer.
 *
 *   node scripts/home/hindi.mjs [a folder to keep the archive's answers in]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { filesOf } from './metadata.mjs';

const here = name => new URL(name, import.meta.url);
const LISTS = here('../../android/app/src/main/assets/episodes/');
const HINDI = /[\u0900-\u097f]/;
/** An announcement, not a part. */
const SHORTEST = 60;
const [, , cache] = process.argv;

const numeral = number => String(number).replace(/\d/g, digit => String.fromCharCode(0x966 + Number(digit)));

/** One MP3 of each part, as it was uploaded, in the order of their names. */
async function partsOf(id) {
  const { files, metadata } = await filesOf(id, cache);
  const mp3 = files.filter(file => /\.mp3$/i.test(file.name) && file.private !== 'true');
  const originals = mp3.filter(file => file.source === 'original');
  const kind = originals.length > 0 ? originals : mp3.filter(file => file.format === mp3[0]?.format);
  return {
    licence: metadata.licenseurl,
    parts: kind
      .map(file => ({
        name: file.name,
        written: file.title && !/^\d+ /.test(file.title) ? String(file.title) : file.name.replace(/\.mp3$/i, ''),
        seconds: Math.round(
          String(file.length ?? 0)
            .split(':')
            .reduce((sum, part) => sum * 60 + (Number(part) || 0), 0),
        ),
        size: Number(file.size) || 0,
      }))
      .filter(part => part.seconds >= SHORTEST)
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })),
  };
}

/** "Hatak l ہتک l हतक l Saadat Hasan Manto" and "अनुभव - Anubhaw" are a title in Hindi and the same in English letters. */
function titlesIn(written, { names = {}, latin = {} }) {
  const pieces = written
    .split(/\s*\bl+(?: l)*\b\s*|(?<=[\u0600-\u06ff])l\s*|\s+-\s+/)
    .map(piece => piece.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const hindi = pieces.find(piece => HINDI.test(piece));
  const english = pieces.find(piece => /^[\x20-\x7e]+$/.test(piece) && !/story|premchand/i.test(piece));
  return { hindi: hindi ?? names[english] ?? null, latin: latin[hindi] ?? english ?? null };
}

/** The same story by another hand: without the marks that some write and some don't. */
const same = title =>
  title
    .normalize('NFD')
    .replace(/\u093c/g, '')
    .replace(/[\u0901\u0902]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    .replace(/ऊ/g, 'उ')
    .replace(/ी/g, 'ि');

async function groupsOf(page) {
  const rows = [];
  const seen = new Set();
  const add = (item, part, hindi, latin, group) => {
    const title = hindi ?? latin;
    if (!title) return console.warn(`   no title: ${item}/${part.name}`);
    if (!hindi) console.warn(`   not in Hindi: ${latin}`);
    const key = `${group}/${same(title)}`;
    if (seen.has(key)) return undefined;
    seen.add(key);
    return rows.push({ item, ...part, title, latin: hindi ? latin ?? '' : '', group });
  };
  let licence = null;
  for (const group of page.groups) {
    const start = rows.length;
    for (const id of group.from ?? []) {
      const found = await partsOf(id);
      licence ??= found.licence;
      found.parts.forEach((part, i) => {
        if (group.skip?.some(name => part.written.includes(name))) return;
        const [hindi, latin] = group.called ?? [];
        if (hindi) {
          const last = latin === 'Episode' ? `Episode ${i + 1}` : `${latin}, part ${i + 1}`;
          add(id, part, found.parts.length > 1 ? `${hindi} ${numeral(i + 1)}` : hindi, last, group.name);
        } else if (group.titles)
          add(
            id,
            part,
            group.titles[i],
            i === 0 ? 'Introduction' : /अध्याय/.test(group.titles[i]) ? `Chapter ${i}` : 'Close',
            group.name,
          );
        else if (group.byTitle) {
          const name = part.written.replace(/^\d+/, '').replace(/\/$/, '').trim();
          add(id, part, name, '', name.split(' ')[0]);
        } else {
          const { hindi: title, latin: also } = titlesIn(part.written, page);
          add(id, part, title, also, group.name);
        }
      });
    }
    for (const [id, name, hindi, latin] of group.also ?? []) {
      const part = (await partsOf(id)).parts.find(({ written }) => written.includes(name));
      if (part) add(id, part, hindi, latin, group.name);
    }
    for (const [id, hindi, latin] of group.items ?? []) {
      const { parts } = await partsOf(id);
      if (parts.length !== 1) console.warn(`   ${id} has ${parts.length} parts`);
      if (parts[0]) add(id, parts[0], hindi, latin, group.name);
    }
    // Stories stand by length, so there's always one that fits. What has an order keeps it.
    if (!group.called && !group.titles && !group.byTitle)
      rows.push(...rows.splice(start).sort((a, b) => a.seconds - b.seconds));
  }
  return { rows, licence };
}

const pages = JSON.parse(await readFile(here('hindi.json'), 'utf8'));
await mkdir(LISTS, { recursive: true });
const written = [];
for (const page of pages) {
  const { rows, licence } = await groupsOf(page);
  const gathered = rows.some(({ item }) => item !== page.id);
  await writeFile(
    new URL(`${page.id}.tsv`, LISTS),
    rows
      .map(row =>
        [
          gathered ? `${row.item}/${row.name}` : row.name,
          '',
          row.title,
          row.seconds,
          Math.round(row.size / 1000),
          row.latin,
          row.group,
        ].join('\t'),
      )
      .join('\n') + '\n',
  );
  const seconds = rows.reduce((sum, row) => sum + row.seconds, 0);
  console.log(`${page.title}: ${rows.length}, ${Math.round(seconds / 3600)} h`);
  const [, kind, version] = /licenses\/(by[a-z-]*)\/([\d.]+)/.exec(licence ?? '') ?? [];
  written.push({
    id: page.id,
    title: page.title,
    hindi: page.hindi,
    kind: page.kind,
    cover: page.cover,
    note: page.note,
    line: page.line,
    about: page.about,
    by: null,
    licence: kind && !gathered ? `CC ${kind.toUpperCase()} ${version}` : null,
    parts: rows.length,
    seconds,
    years: null,
    gathered,
  });
}
await writeFile(here('../../src/data/hindi.json'), `${JSON.stringify(written)}\n`);
