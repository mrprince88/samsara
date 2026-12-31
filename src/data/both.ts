import type { AloudText } from './aloud';
import { romanNumber } from './aloud';

/**
 * Where the parts of a recording begin in the text it was read from. Their names lead the way, and how long each takes to
 * read tells whether that can be true: nobody reads one chapter twice as fast as the next.
 */

export interface HeardPart {
  title: string;
  seconds: number;
}

/** A place both have: `letters` into the text, and `seconds` into the recording. */
interface Meeting {
  letters: number;
  seconds: number;
}
export type Alignment = Meeting[];

/** Readers say which book it is and that it's from LibriVox, and at the end that this was the end. */
const HELLO = 16;
const FAREWELL = 6;

const SMALL =
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  );
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const ORDINALS = 'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth'.split(' ');

function numberIn(word: string): number {
  if (/^\d{1,3}$/.test(word)) return Number(word);
  const small = SMALL.indexOf(word) + 1 || ORDINALS.indexOf(word) + 1;
  if (small) return small;
  const [tens, ones] = word.split('-');
  const ten = TENS.indexOf(tens);
  if (ten >= 0) return (ten + 2) * 10 + (ones ? SMALL.indexOf(ones) + 1 : 0);
  return romanNumber(word);
}

const KIND = /^(?:chapters?|chap|ch|letters?|sections?|part|canto|stave|book|volume|vol|act|scene)$/;
const LARGER = /^(?:part|book|volume|vol|act)$/;
const LITTLE = new Set(
  'a an and as at by for from in is it of on or the to with chapter chapters part section'.split(' '),
);

interface Name {
  /** "Chapter 5" is 5, and so is "V · Dulce Domum". Zero for none. */
  number: number;
  /** The number of what it's in: "Book 2, Chapter 5" is in 2. */
  larger: number;
  words: string[];
}

export function nameOf(title: string): Name {
  const words = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}|['’]/gu, '')
    .replace(/&/g, ' and ')
    .split(/[^\p{L}\p{N}-]+|(?<!ty)-|-(?!\p{L})/u)
    .filter(Boolean);
  let number = 0;
  let larger = 0;
  const rest: string[] = [];
  words.forEach((word, i) => {
    const before = words[i - 1] ?? '';
    const value = KIND.test(before) || i === 0 || /^\d+$/.test(word) ? numberIn(word) : 0;
    if (value && LARGER.test(before)) larger = value;
    else if (value && !number && (KIND.test(before) || rest.length === 0)) number = value;
    else if (!KIND.test(word) && !LITTLE.has(word)) rest.push(word);
  });
  return { number, larger, words: rest };
}

/** From 0 to 1, how sure it is that two names are of the same chapter. */
function alike(a: Name, b: Name): number {
  const shared = a.words.filter(word => b.words.includes(word)).length;
  const most = Math.max(a.words.length, b.words.length);
  const least = Math.min(a.words.length, b.words.length);
  const names = most === 0 ? 0 : (shared / most) * 0.5 + (least ? shared / least : 0) * 0.5;
  if (a.larger && b.larger && a.larger !== b.larger) return 0;
  if (a.number && b.number) return a.number === b.number ? Math.max(0.7, names) : names > 0.8 && least > 1 ? 0.6 : 0;
  return least > 0 && names >= 0.5 ? names : 0;
}

/** Letters a second. Readers are slower than the phone's voice, and none is this slow or this fast. */
const SLOWEST = 10;
const FASTEST = 20;
/**
 * How far a chapter may be off the pace of the whole: a short one further than a long one. Where names say that these are
 * the same, it may be further too, as many books are read by a different person in every chapter.
 */
const roomFor = (seconds: number, named: boolean) => (named ? 0.5 : 0.22) + 45 / Math.max(60, seconds);
const NAMED = 0.6;
/** Without a place both have in this long, nobody could say where in the text a voice is. */
const LONGEST = 80 * 60;
/** Two parts in a row may have to be passed over: a chapter without a heading, a poem in between. */
const MOST_PASSED = 8;

interface Step {
  track: number;
  at: number;
  /** From 0 to 1, how much their names have in common. */
  sure: number;
  score: number;
  back: Step | null;
}

/**
 * Finds where in the text the parts of a recording begin. Null if that isn't certain: a reader may have left out
 * chapters, or have read another edition.
 */
export function align({ words, parts }: AloudText, tracks: readonly HeardPart[]): Alignment | null {
  const before = [0];
  for (const said of words) before.push(before[before.length - 1] + (said ? said.length + 1 : 0));
  const last = parts[parts.length - 1];
  const starts = [0];
  for (const track of tracks) starts.push(starts[starts.length - 1] + track.seconds);
  const whole = starts[tracks.length];
  if (!last || whole <= 0 || tracks.some(track => track.seconds <= 0)) return null;
  const end = before[last.to];
  const chapters = parts
    .map(part => ({ at: before[part.from], name: nameOf(part.title) }))
    .filter((chapter, i, all) => i === 0 || chapter.at > all[i - 1].at);
  const names = tracks.map(track => nameOf(track.title));
  const first = chapters[0].at;
  const reading = (from: number, to: number) =>
    Math.max(1, starts[to] - starts[from] - (HELLO + FAREWELL) * (to - from));
  const usual = (end - first) / reading(0, tracks.length);

  // What was left out, or added, makes the pace of the whole wrong. So some others are tried.
  let best: { step: Step; pace: number; score: number } | null = null;
  for (const pace of [1, 0.93, 0.86, 0.79, 0.72, 0.65, 1.07, 1.14].map(by => usual * by)) {
    if (pace < SLOWEST || pace > FASTEST) continue;
    const ways: Step[][] = tracks.map(() => []);
    chapters.forEach(({ at, name }, i) => {
      // The recording may leave out a preface, and the text an introduction.
      for (let track = 0; track < Math.min(4, tracks.length); track++) {
        const missed = (at - first) / (end - first) + starts[track] / whole;
        if (missed > 0.3) continue;
        const sure = alike(names[track], name);
        ways[track].push({ track, at, sure, score: sure + 0.3 - missed * 4, back: null });
      }
      if (i === 0) return;
      for (let track = 1; track < tracks.length; track++) {
        let found: Step | null = null;
        const sure = alike(names[track], name);
        for (let from = track - 1; from >= Math.max(0, track - MOST_PASSED); from--) {
          const seconds = reading(from, track);
          for (const step of ways[from]) {
            if (step.at >= at) continue;
            const named = sure >= NAMED && (step.sure >= NAMED || !step.back);
            const stray = Math.abs(Math.log((at - step.at) / seconds / pace)) / roomFor(seconds, named);
            if (stray > 1) continue;
            const score = step.score + sure + 0.3 - stray * stray * 0.5;
            if (score > (found?.score ?? 0)) found = { track, at, sure, score, back: step };
          }
        }
        if (found) ways[track].push(found);
      }
    });
    for (const step of ways.flat()) {
      const seconds = reading(step.track, tracks.length);
      const stray = Math.log((end - step.at) / seconds / pace) / roomFor(seconds, step.sure >= NAMED);
      // Notes and an index may come after what was read. But a text can't end before its recording does.
      if (stray < -1) continue;
      const score = step.score - Math.min(1, Math.abs(stray)) * 0.5;
      if (!best || score > best.score) best = { step, pace, score };
    }
  }
  if (!best) return null;
  const way: Step[] = [];
  for (let step: Step | null = best.step; step; step = step.back) way.unshift(step);
  if (way.some(({ track }, i) => reading(track, way[i + 1]?.track ?? tracks.length) > LONGEST)) return null;

  // A chapter begins once the reader has said what this is.
  const meetings = way.map(({ track, at }) => ({ letters: at, seconds: starts[track] + (track ? HELLO : 2 * HELLO) }));
  const { track, at } = best.step;
  const expected = at + reading(track, tracks.length) * best.pace;
  return [...meetings, { letters: end - at < (expected - at) * 1.25 ? end : expected, seconds: whole - FAREWELL }];
}

/** Goes from one side of the meetings to the other: how far someone who's this far on one side is on the other. */
function across(way: Alignment, from: keyof Meeting, to: keyof Meeting, at: number): number {
  let i = 0;
  while (i + 2 < way.length && way[i + 1][from] <= at) i++;
  const [a, b] = [way[i], way[i + 1]];
  const part = Math.max(0, Math.min(1, (at - a[from]) / Math.max(1, b[from] - a[from])));
  return a[to] + part * (b[to] - a[to]);
}

/** When a block is said, in seconds from the beginning of the recording. */
export function secondsAt(way: Alignment, { words }: AloudText, block: number): number {
  let letters = 0;
  for (let i = 0; i < block; i++) letters += words[i].length + 1;
  return across(way, 'letters', 'seconds', letters);
}

/** Which block is said so many seconds into the recording. */
export function blockAt(way: Alignment, { words }: AloudText, seconds: number): number {
  const letters = across(way, 'seconds', 'letters', seconds);
  let before = 0;
  for (let i = 0; i < words.length; i++) {
    before += words[i].length + 1;
    if (before > letters && words[i]) return i;
  }
  return 0;
}
