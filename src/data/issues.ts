import type { Issue, Item, ItemDetail } from './types';

/**
 * Comics whose issues are all in one upload. The archive files the pages of each issue by themselves, under the name of the
 * file they came in, and that name is all there is to tell what an issue is called and which one it is.
 */

/** Notes on the scan: "(Digital)", "[Rescan]" and the year. "(10)" and "(Part 2)" say which issue it is. */
const NOTES =
  /[([{](?!\s*(?:\d{1,3}|\d{4}\s*-\s*\d{4}|(?:part|vol|book|भाग)\b[^)\]}]*|v\d+)\s*[)\]}])[^()[\]{}]*[)\]}]/gi;
/** What scanners and the sites they share on add to a name. */
const SCANNERS = /\b(?:c2c|ctc|cb[rz]|libgen\.\w+)\b/gi;
const LOOSE = /^[\s\-–—_.,:#)\]}]+|[\s\-–—_,:#([{]+$/g;

function tidy(name: string): string {
  const own = name.slice(name.lastIndexOf('/') + 1).replace(/_/g, ' ');
  // "GreenHornet016" was never meant to be read.
  const spaced = own.includes(' ') ? own : own.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2');
  const text = spaced.replace(NOTES, ' ').replace(SCANNERS, ' ').replace(/\s+/g, ' ').trim();
  return text || own;
}

/** "c001-008 (v01)" and "v01 c001-008". */
const CHAPTERS_FIRST = /[\s-]*\bc\d[\d.x+-]*\s*\(v(\d+)\).*$/i;
const VOLUME_FIRST = /\b(?:v|vol\.?|volume)\s?(\d+)\s+c(?:h\.?|hapter)?\s?\d.*$/i;
const VOLUME = /\b(?:v|vol\.?|volume)\s?\d+\s+(?=c(?:h\.?|hapter)?\s?\d)/i;

/** Of manga a name may say both the volume and its chapters. Only what tells one from the other is of use. */
function volumesOrChapters(names: readonly string[]): readonly string[] {
  const volumes = names.map(name => name.replace(CHAPTERS_FIRST, ' v$1').replace(VOLUME_FIRST, 'v$1'));
  if (volumes.every((volume, i) => volume === names[i])) return names;
  return new Set(volumes).size === names.length ? volumes : names.map(name => name.replace(VOLUME, ''));
}

/** Whether a name only says which chapters are in it: "1-7", but not "26-11". */
function isRange(name: string): boolean {
  const [, first, last] = /^(\d+)\s?[-–]\s?(\d+)$/.exec(name) ?? [];
  return Number(first) < Number(last);
}

/** What most of them have, if there's such a thing. */
function common(parts: readonly (string | undefined)[]): string | null {
  const count = new Map<string, number>();
  for (const part of parts) if (part !== undefined) count.set(part, (count.get(part) ?? 0) + 1);
  const [most] = [...count].sort((a, b) => b[1] - a[1]);
  return most && most[1] >= Math.max(2, parts.length * 0.6) ? most[0] : null;
}

/** Takes off what stands before the number in most names, which is the series, and what stands behind it. */
function withoutSeries(names: readonly string[]): string[] {
  let rest = [...names];
  // "Spider-Man v1 001" has a number in the series as well.
  for (let i = 0; i < 3; i++) {
    const before = common(rest.map(name => /^(\D*?)\s*\d/.exec(name)?.[1].toLowerCase()));
    if (before === null) break;
    rest = rest.map(name => {
      const number = name.toLowerCase().startsWith(before) ? name.slice(before.length).trimStart() : '';
      return /^\d/.test(number) ? number : name;
    });
    const same = common(rest.map(name => /^\d+/.exec(name)?.[0]));
    if (same === null || rest.some(name => name === same)) break;
    rest = rest.map(name => (/^\d+/.exec(name)?.[0] === same ? name.slice(same.length) : name));
  }
  const behind = common(rest.map(name => /\d([^\d\s()]+)$/.exec(name)?.[1]));
  if (!behind) return rest;
  return rest.map(name => {
    const number = name.slice(0, -behind.length);
    return name.endsWith(behind) && /\d$/.test(number) ? number : name;
  });
}

const NUMBERED = /^#?(\d{1,5}(?:\.\d)?[A-Z]?)(?![\p{L}\p{M}\d.])(?:\s*of \d+)?(.*)$/u;
const YEAR = /^(?:19|20)\d\d$/;

/** Which one it is and what it's called: "2" and "Nagraj Ki Kabra". Either may be missing, but not both. */
export function nameIssues(names: readonly string[]): Pick<Issue, 'number' | 'title'>[] {
  const tidied = volumesOrChapters(names).map(tidy);
  const read = withoutSeries(tidied).map((name, i) => {
    const [, number, rest] = NUMBERED.exec(name) ?? [];
    if (!number) return { number: null, title: tidied[i].replace(LOOSE, '') };
    if (YEAR.test(number)) return { number: null, title: name.replace(LOOSE, '') };
    return { number: number.replace(/^0+(?=\d)/, ''), title: rest.replace(LOOSE, '') };
  });
  // "01 - Barbie #1" says it twice, and "1 Amulet", "2 Amulet" say nothing but the series.
  const bare = withoutSeries(read.map(({ title }) => title)).map(title => title.replace(/^0+(?=\d)/, ''));
  const series = common(read.map(({ title }) => title.toLowerCase() || undefined));
  // "Nagraj - Thodanga Ki Maut" names the series again.
  const before = read.map(({ title }) => /^(.+?) [-–—] ./.exec(title)?.[1].toLowerCase());
  const again = [...new Set(before)].filter(
    name => name && before.filter(other => other === name).length >= Math.max(4, read.length * 0.15),
  );
  return read.map(({ number, title: whole }, i) => {
    const title = again.includes(before[i]) ? whole.slice(before[i]!.length).replace(LOOSE, '') : whole;
    const same = number !== null && (bare[i] === number || title.toLowerCase() === series || isRange(title));
    return { number, title: same ? '' : title || (number === null ? names[i] : '') };
  });
}

/** Numbers in names count as numbers: "tintin-10" comes after "tintin-2". */
export const sortKey = (name: string) =>
  name.toLowerCase().replace(/\d+/g, digits => digits.replace(/^0+(?=\d)/, '').padStart(8, '0'));

/** Each issue there is, in the order they came out. `files` are the names of everything in the upload. */
export function toIssues(itemId: string, sets: readonly string[], files: readonly string[]): Issue[] {
  const there = new Set(files);
  const sorted = [...sets].sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
  const names = nameIssues(sorted);
  return sorted.map((set, i) => ({
    // What can be downloaded goes by its own name.
    fileId: `${itemId}/${there.has(`${set}.pdf`) ? `${set}.pdf` : set}`,
    set,
    ...names[i],
    ...(there.has(`${set}_scandata.xml`) ? {} : { bare: true }),
  }));
}

/** What one part of a series is called. */
export const partOf = ({ part }: Pick<Item, 'part'>) => part ?? 'issue';

/** What an issue goes by where nothing else says which series it's of. */
export const titleOfIssue = (series: string, { number, title }: Issue) => title || `${series} ${number}`;

/** A set of pages the archive has no list of. It still gives each by its place in the file they're in. */
export const pageInFile = (server: string, dir: string, itemId: string, set: string, page: string) =>
  `https://${server}/BookReader/BookReaderImages.php?zip=${encodeURIComponent(`${dir}/${set}_jp2.zip`)}` +
  `&file=${encodeURIComponent(page)}&id=${encodeURIComponent(itemId)}`;

/** The front of an issue, from one of the archive's two servers. Pages count from 0. */
export function coverOfIssue({ itemId, home, coverArt }: ItemDetail, issue: Issue, page = 0, second = false): string {
  if (!home) return coverArt;
  const { dir } = home;
  // Which of the two the archive names first differs each time. The phone keeps a cover by its address.
  const servers = [home.server, home.twin ?? home.server].sort();
  const server = servers[second ? 1 : 0];
  const { set, bare } = issue;
  if (bare) {
    const name = `${set.slice(set.lastIndexOf('/') + 1)}_jp2`;
    const file = `${name}/${name.slice(0, -4)}_${String(page).padStart(4, '0')}.jp2`;
    return `${pageInFile(server, dir, itemId, set, file)}&scale=2&rotate=0`;
  }
  const params = { id: itemId, subPrefix: set, itemPath: dir, server, page: `n${page}_w300.jpg` };
  const query = Object.entries(params).map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  return `https://${server}/BookReader/BookReaderPreview.php?${query.join('&')}`;
}

/** One issue as a book of its own, for the reader. */
export const detailOfIssue = (detail: ItemDetail, issue: Issue): ItemDetail => ({
  ...detail,
  title: titleOfIssue(detail.title, issue),
  coverArt: coverOfIssue(detail, issue),
  mainFile: issue.fileId,
  scans: issue.set,
  bare: issue.bare,
  inside: undefined,
  issues: undefined,
  issue: issue.set,
});

/** What's kept of a book goes by this. The issues of a series have the same id. */
export const keyOf = ({ itemId, issue }: Pick<ItemDetail, 'itemId' | 'issue'>) =>
  issue ? `${itemId}/${issue}` : itemId;
