/**
 * Writes src/data/radio.json, the old radio shows, and a list of the episodes of each in the app's assets. The shows are
 * chosen by hand in radio.json. The archive has their episodes as files, named by many hands; this finds the date and the
 * title in each.
 *
 *   node scripts/home/radio.mjs [a folder to keep the archive's answers in]
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { filesOf } from './metadata.mjs';

const here = name => new URL(name, import.meta.url);
const LISTS = here('../../android/app/src/main/assets/episodes/');

/** Shorter than this it's an introduction, a trailer or a piece of one. */
const SHORTEST = 9 * 60;
const ASIDE =
  /\b(?:biograph(?:y|ies)|audio bio|intro(?:duction)?|promos?|preview|trailer|commercials?|outtakes?|spoof|rehearsals?|closing|bloopers?|air check)\b/i;
const SMALL = new Set('a an and as at but by for from in into of on or the to vs with'.split(' '));

const pad = number => String(number).padStart(2, '0');

/** The day it was on, as "1942-08-19", or as much of it as is known. */
function dateIn(text) {
  const plain = text.replace(/_/g, ' ');
  for (const pattern of [
    /(?<!\d)(19[2-7]\d)[- ](\d\d)[- ](\d\d)(?!\d{4})/,
    /(?<!\d)([2-7]\d)[- ](\d\d)[- ](\d\d)/,
    /(?<!\d)([2-7]\d)([01]\d)([0-3]\d)(?!\d{1,2}(?!\d))/,
  ]) {
    const [, year, month, day] = pattern.exec(plain) ?? [];
    if (year && Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31)
      return `${year.length === 2 ? `19${year}` : year}-${pad(month)}-${pad(day)}`;
  }
  const [, year] = /(?<!\d)(?:19)?([2-7]\d)-xx-xx/i.exec(plain) ?? [];
  return year ? `19${year}` : '';
}

const DATES = /(?<!\d)(?:19)?(?:\d|x)(?:\d|x)[- ]?(?:\d|x){2}[- ]?(?:\d|x){2}(?!\d{1,2}(?!\d))/gi;

/** "TheHouseInCypressCanyon" is five words. */
const apart = text =>
  /\s/.test(text.trim())
    ? text
    : text
        .replace(/(\p{Ll}|\d)(?=\p{Lu})/gu, '$1 ')
        .replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$1 ')
        .replace(/(\p{Ll})(?=\d)/gu, '$1 ');

function cased(title) {
  const words = title.split(' ');
  const shouting = title === title.toUpperCase() && /[A-Z]{4}/.test(title);
  const quiet = title === title.toLowerCase();
  return words
    .map((word, i) => {
      const small = SMALL.has(word.toLowerCase()) && i > 0 && i < words.length - 1 && !/[:.!?–-]$/.test(words[i - 1]);
      if (small) return word.toLowerCase();
      const plain = shouting || quiet ? word.toLowerCase() : word;
      return plain.replace(/^(["'“‘(]*)(\p{Ll})/u, (_, before, letter) => before + letter.toUpperCase());
    })
    .join(' ');
}

/** What an episode is called, without the show, the date, the number and what the collector noted. */
function titleIn(raw, drop) {
  let text = raw
    .replace(/\.mp3$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const withoutShow = () => {
    for (const name of drop) {
      const loose = name.replace(/ (?![?)])/g, ' ?');
      text = text.replace(new RegExp(`^[\\s\\d()#.-]*${loose}(?=\\W|\\d|\\p{Lu}|$)[\\s:,-]*`, 'iu'), '');
    }
  };
  withoutShow();
  if (!/^\d\d[-/]\d\d$/.test(text)) text = text.replace(DATES, ' ').trim();
  withoutShow();
  return cased(
    apart(
      text
        // What it was copied from, how long it is and how well it sounds.
        .replace(/\(\d+-\d+\).*$/, '')
        .replace(/\b\d+m\d+s\b.*$/, '')
        .replace(/^[\s\-–.,:)(#]+/, '')
        .replace(/^(?:\(?(?:ep(?:isode)?\.? ?)?(?:\d{1,4}[ab]?|x{2,4})\)?[\s\-–.,:)]*(?=\D))/i, '')
        .replace(/^aud(?=[ A-Z])/, ''),
    )
      .replace(/ ?ep ?(?=(?:East|West) Coast).*$/i, '')
      .replace(/ (?:special )?re-? ?broadcast$/i, '')
      .replace(/^ep(?:isode)?(?=\p{Lu})/u, '')
      .replace(/ -(?=[^\s-])[^-]{12,}$/, '')
      .replace(/^"([^"]*)"$/, '$1')
      .replace(/^([^(]*)\)$/, '$1')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\((?!part)[^)]*\)?/gi, ' ')
      .replace(/\s+-(?=\S)[^-]*-\s*$/, ' ')
      .replace(/\baka\b.*$/i, '')
      .replace(/\b(?:AFRT?S|AFRTS|ep ?AFRT?S)\b.*$/i, '')
      .replace(/\b(?:HQ|LQ|VG|wire recording?)\b.*$/, '')
      .replace(/ - Ep ?(\d+)$/i, ', part $1')
      .replace(/,? \(?(?:part|pt)\.? ?(\d+|one|two|three|I+)\)?$/i, ', part $1')
      .replace(/\s+/g, ' ')
      .replace(/^[\s\-–.,:]+|[\s\-–,:]+$/g, ''),
  );
}

/** Whether it's a title, and not the show's own name or what's left of a file's. */
const isTitle = (title, show) =>
  /\p{L}{2}|\d{2}|(?:\p{L} ){2}/u.test(title) &&
  title.toLowerCase() !== show.toLowerCase() &&
  !/^(?:(?:ep|episode|track) ?\d*|xx+)$/i.test(title);

const spaces = text => (text.match(/\s/g) ?? []).length;

function episodesOf({ title: show, drop }, files) {
  const found = [];
  for (const file of files) {
    if (!/\.mp3$/i.test(file.name) || file.source !== 'original' || file.private === 'true') continue;
    const seconds = secondsOf(file.length);
    const written = [file.title ?? '', file.name.split('/').pop()];
    if (seconds < SHORTEST || written.some(text => ASIDE.test(text.replace(/_/g, ' ')))) continue;
    const titles = written.map(text => titleIn(text, drop)).filter(title => isTitle(title, show));
    // The recording's own title has its apostrophes, unless it was run together like the file's name.
    const title =
      titles[1] && spaces(titles[1]) > spaces(titles[0]) + 1 && !/['’]/.test(titles[0]) ? titles[1] : titles[0];
    if (!title) {
      console.warn(`   no title: ${file.name} | ${file.title}`);
      continue;
    }
    found.push({
      name: file.name,
      date: dateIn(written[1]) || dateIn(written[0]),
      title,
      seconds,
      size: Number(file.size) || 0,
    });
  }
  const order = found.map(one => ({ ...one, key: `${one.date || '9999'} ${one.name.toLowerCase()}` }));
  order.sort((a, b) => (a.key < b.key ? -1 : 1));
  // The same evening is there from two collectors, or as it was heard in the east and in the west.
  const seen = new Set();
  return order.filter(({ date, title }) => {
    const key = `${date}/${title.toLowerCase().replace(/^the |[^\p{L}\p{N}]/gu, '')}`;
    return !seen.has(key) && seen.add(key);
  });
}

function secondsOf(length) {
  return Math.round(
    String(length ?? '')
      .split(':')
      .reduce((sum, part) => sum * 60 + (Number(part) || 0), 0),
  );
}

const yearsOf = episodes => episodes.map(({ date }) => Number(date.slice(0, 4))).filter(Boolean);

const [, , cache] = process.argv;
const shows = JSON.parse(await readFile(here('radio.json'), 'utf8'));
await mkdir(LISTS, { recursive: true });
const written = [];
for (const show of shows) {
  const { metadata, files } = await filesOf(show.id, cache);
  const episodes = episodesOf(show, files);
  const years = yearsOf(episodes);
  const dated = episodes.filter(({ date }) => date).length;
  console.log(
    `${show.title}: ${episodes.length} of ${files.filter(f => /\.mp3$/i.test(f.name)).length}, ${dated} dated`,
  );
  await writeFile(
    new URL(`${show.id}.tsv`, LISTS),
    episodes.map(e => [e.name, e.date, e.title, e.seconds, Math.round(e.size / 1000)].join('\t')).join('\n') + '\n',
  );
  written.push({
    id: show.id,
    title: show.title,
    kind: show.kind,
    cover: show.cover,
    line: show.line,
    about: show.about,
    by: /old time radio researchers/i.test(String(metadata.creator)) ? 'the Old Time Radio Researchers' : null,
    licence: licenceOf(metadata.licenseurl),
    parts: episodes.length,
    seconds: Math.round(episodes.reduce((sum, { seconds }) => sum + seconds, 0)),
    // The odd rerun from decades later says nothing about when it was on.
    years:
      years.length > episodes.length / 2
        ? [years[Math.floor(years.length * 0.01)], years[Math.floor((years.length - 1) * 0.99)]]
        : null,
  });
}
await writeFile(here('../../src/data/radio.json'), `${JSON.stringify(written)}\n`);
console.log(`${written.length} shows, ${written.reduce((sum, { parts }) => sum + parts, 0)} episodes`);

/** "CC BY-NC-ND 3.0", as its name is written. */
function licenceOf(url) {
  const [, kind, version] = /licenses\/(by[a-z-]*)\/([\d.]+)/.exec(url ?? '') ?? [];
  return kind ? `CC ${kind.toUpperCase()} ${version}` : null;
}
