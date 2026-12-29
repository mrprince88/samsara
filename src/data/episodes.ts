import { Device } from '../native';
import { coverUrl } from './mappers';
import type { Show } from './ours';
import { MONTHS } from './text';
import type { BookFile, ItemDetail } from './types';

/** One recording of a show. */
export interface Episode extends BookFile {
  /** "1942-08-19", or as much of that as is known. */
  date: string;
  /** Its name in English letters, if it's in Hindi. */
  latin: string;
  group: string;
}

/** A thousand episodes are read in a few milliseconds, so only the last few lists are kept. */
const AT_HAND = 4;
const read = new Map<string, Episode[]>();

const encoded = (path: string) => path.split('/').map(encodeURIComponent).join('/');

function toEpisode(show: Show, line: string): Episode {
  const [name, date, title, seconds, size, latin = '', group = ''] = line.split('\t');
  const path = show.gathered ? name : `${show.id}/${name}`;
  return {
    fileId: `${show.id}/${name}`,
    itemId: show.id,
    itemTitle: show.title,
    name,
    title,
    extension: 'mp3',
    format: 'MP3',
    creator: show.title,
    size: Number(size) * 1000,
    seconds: Number(seconds),
    url: `https://archive.org/download/${encoded(path)}`,
    coverArt: show.item.coverArt,
    art: coverUrl(path.split('/')[0]),
    date,
    latin,
    group,
  };
}

/** Everything in a show, in the order it goes in. */
export function episodesOf(show: Show): Episode[] {
  let episodes = read.get(show.id);
  if (!episodes) {
    const list = Device.readAsset(`episodes/${show.id}.tsv`).trimEnd();
    episodes = list.split('\n').map(line => toEpisode(show, line));
    if (read.size >= AT_HAND) read.delete([...read.keys()][0]);
    read.set(show.id, episodes);
  }
  return episodes;
}

const details = new Map<string, ItemDetail>();

/** What a book's page would have to say about it. */
export function detailOfShow({ id, item, about, seconds, parts, collection }: Show): ItemDetail {
  const known = details.get(id);
  if (known) return known;
  const detail: ItemDetail = {
    ...item,
    pages: undefined,
    description: about,
    creators: [],
    language: collection === 'hindi' ? 'hin' : 'eng',
    collection: [],
    mainFile: null,
    subjects: [],
    rating: null,
    lent: false,
    seconds,
    parts,
  };
  details.set(id, detail);
  return detail;
}

/** Some of a show's episodes that belong together: a stretch of its list, up to but not including `to`. */
export interface Stretch {
  name: string;
  from: number;
  to: number;
}

/** Any fewer than this, and a year shares its button with the next. */
const FEW = 5;

/** The years of a radio show, or the kinds of things there are by a writer. None if they're all of one kind. */
export function stretchesOf(episodes: readonly Episode[]): Stretch[] {
  const byGroup = episodes[0]?.group !== '';
  const stretches: { names: string[]; from: number; to: number }[] = [];
  episodes.forEach(({ date, group }, i) => {
    const name = byGroup ? group : date.slice(0, 4);
    const last = stretches[stretches.length - 1];
    // The few without a date are at the end, and stay with the last of the others.
    if (last && (!name || last.names[last.names.length - 1] === name)) last.to = i + 1;
    else if (last && !byGroup && last.to - last.from < FEW) {
      last.names.push(name);
      last.to = i + 1;
    } else stretches.push({ names: [name], from: i, to: i + 1 });
  });
  const [end, before] = [stretches[stretches.length - 1], stretches[stretches.length - 2]];
  if (before && !byGroup && end.to - end.from < FEW) {
    before.names.push(...end.names);
    before.to = end.to;
    stretches.pop();
  }
  if (stretches.length < 2) return [];
  return stretches.map(({ names, from, to }) => {
    const last = names[names.length - 1];
    return { name: names.length > 1 ? `${names[0]}–${last.slice(2)}` : last, from, to };
  });
}

/** "19 August 1942", or "August 1942", or "1942". */
export function dayOf(date: string): string {
  const [year, month, day] = date.split('-');
  return [day ? Number(day) : '', month ? MONTHS[Number(month) - 1] : '', year].filter(Boolean).join(' ');
}
