import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { chosenOn } from '../data/chosen';
import { bestOf, closenessTo, closestFirst, isComicItem, isOwnSeries, type Best, type Closeness } from '../data/found';
import { describeError } from '../data/http';
import { byBook, findBooks, findComics, rememberSearch, suggestBooks, type Edition } from '../data/library';
import { isComicOfBook } from '../data/ours';
import { knownFor, suggestKnown, withArchive, withOwn, type Suggestions } from '../data/suggest';
import { headline } from '../data/text';
import { LOOKUP_FIELDS, type Item, type LookupField, type SearchSide, type Side } from '../data/types';
import { say } from '../ui/voice';
import { showMessage } from './messages';
import { usePrefs } from './prefs';

/** Where a word may turn up: anywhere, or in one place only. */
export type LookIn = 'any' | LookupField;

/** What can be found. Articles and the curated lists are on the phone, so nothing has to be fetched for them. */
export type Kind = Side | 'comics' | 'articles' | 'curated';
export type Fetched = Exclude<Kind, 'articles' | 'curated'>;

interface SearchState {
  /** What's in the field, and what was last looked for. */
  keyword: string;
  term: string;
  by: LookIn;
  /** Whether someone has touched the empty field, and may want what they looked for before. */
  recalling: boolean;
  /** Which kind the page shows, or some of everything. */
  kind: Kind | 'all';
  /** The tab someone came from. The cross leads back there, and what it holds goes first. */
  from: SearchSide;
  status: 'idle' | 'loading' | 'done';
  /** Empty lists for what was looked for and isn't there. What's missing is on its way, or couldn't be had. */
  found: Partial<Record<Fetched, Edition[]>>;
  /** Music, podcasts and talks. They aren't audiobooks, so they're asked for only when someone wants them too. */
  others: Edition[] | 'none' | 'loading';
  /** How many of each have the words in their name, or their author's. The others are only filed under them, and come last. */
  near: Partial<Record<Fetched, number>>;
  /** What someone was most likely after. */
  best: Best | null;
  /** The kinds that couldn't be had. */
  failed: Partial<Record<Fetched, true>>;
  /** The sides the archive hasn't answered for yet. */
  waiting: Partial<Record<Side, true>>;
  /** Tells one search's results from the next. */
  search: number;
}

const NOTHING = {
  term: '',
  recalling: false,
  status: 'idle',
  kind: 'all',
  found: {},
  near: {},
  failed: {},
  waiting: {},
  others: 'none',
  best: null,
} as const;

/** Kept outside the page, as the field stands among the tabs. */
export const useSearch = create<SearchState>(() => ({
  keyword: '',
  by: 'any',
  from: 'today',
  search: 0,
  ...NOTHING,
}));

let running: AbortController | null = null;

export const setKeyword = (keyword: string) => useSearch.setState({ keyword });
export const recall = (recalling: boolean) => useSearch.setState({ recalling });
export const setFrom = (from: SearchSide) => useSearch.setState({ from });
export const sideFrom = (from: SearchSide): Side => (from === 'listen' ? 'listen' : 'read');

export function clearSearch() {
  running?.abort();
  useSearch.setState({ keyword: '', by: 'any', ...NOTHING });
}

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

function announce({ found: { read = [], listen = [], comics = [] } }: SearchState) {
  const all = [plural(read.length, 'book'), plural(listen.length, 'audiobook'), plural(comics.length, 'comic')];
  const some = all.filter(words => !words.startsWith('0 '));
  if (some.length > 0) say(`Found ${some.join(', ')}`);
}

/** After this long, the page shows what the phone knows, if that's what someone is after. The rest comes under it. */
const HURRY = 2200;
/** Once one side has answered, the other gets this much longer before the page shows what there is. */
const PATIENCE = 3000;
/** And this much more if it's what someone came for, as that goes first. */
const FOR_WHAT_MATTERS = 5000;

const SIDES: readonly Side[] = ['read', 'listen'];

async function look(term: string, by: LookIn, side: Side, signal: AbortSignal) {
  const filters = by === 'any' ? LOOKUP_FIELDS : [by];
  const wanted = side === 'read' ? 'books' : 'audiobooks';
  return withOwn(term, by, side, await findBooks(term, filters, wanted, usePrefs.getState().hideAdult, signal));
}

/** What the app chose for it, if it's one of the kinds of books it has a list for. */
function chosenFor(term: string, by: LookIn): Record<Side, Item[]> | null {
  if (by !== 'any' && by !== 'subject') return null;
  const name = headline(term.toLowerCase());
  const read = chosenOn(name, 'read');
  return read.length > 0 ? { read, listen: chosenOn(name, 'listen') } : null;
}

const asClose = (): Closeness => 0;
/** Under a subject, what was chosen for it or is opened most is in its place already. */
const closenessFor = (term: string, by: LookIn, lists: readonly (readonly Item[])[]) =>
  by === 'subject' || chosenFor(term, by) ? asClose : closenessTo(term, lists);

/** Looks for everything at once. Another search, or none, puts an end to it. */
export async function runSearch(text: string, by: LookIn = 'any', from = useSearch.getState().from) {
  const term = text.trim();
  running?.abort();
  if (!term) return clearSearch();
  const controller = new AbortController();
  running = controller;
  const { signal } = controller;
  useSearch.setState(s => ({
    ...NOTHING,
    ...{ keyword: text, term, by, from, status: 'loading', search: s.search + 1 },
    waiting: { read: true, listen: true },
  }));
  // The kinds of books are on the page anyway.
  if (by !== 'subject') rememberSearch({ term, filters: by === 'any' ? [...LOOKUP_FIELDS] : [by], kinds: ['texts'] });

  const wanted = sideFrom(from);
  const got: Partial<Record<Side, Item[]>> = {};
  /** What's on the page stays where it is, whatever comes after it. */
  const onPage: Partial<Record<Side, Item[]>> = {};
  let error: unknown;

  const show = (sides: Partial<Record<Side, Item[]>>) => {
    const { read = [], listen = [] } = sides;
    const closeness = closenessFor(term, by, [read, listen]);
    for (const side of SIDES) {
      const [items, before] = [sides[side], onPage[side] ?? []];
      if (!items) continue;
      const have = new Set(before.map(({ itemId }) => itemId));
      const fresh = items.filter(({ itemId }) => !have.has(itemId));
      onPage[side] = [...before, ...closestFirst(fresh, closeness)];
    }
    const texts = onPage.read ?? [];
    const recordings = byBook(onPage.listen ?? []);
    const comics = byBook(texts.filter(isComicItem));
    const isFirst = useSearch.getState().status !== 'done';
    const books = byBook(texts.filter(item => !isComicItem(item)));
    const nearOf = (all: readonly Edition[]) => all.filter(({ item }) => closeness(item) < 2).length;
    useSearch.setState(s => {
      const best = bestAmong(texts, read, recordings, comics, closeness, wanted);
      return {
        status: 'done',
        // It may still get what was missing there: the same book, to read or to hear.
        best: s.best && (!best || !isMore(best, s.best)) ? s.best : best,
        found: {
          ...(onPage.read ? { read: books, comics } : {}),
          ...(onPage.listen ? { listen: recordings } : {}),
        },
        near: { read: nearOf(books), listen: nearOf(recordings), comics: nearOf(comics) },
      };
    });
    if (isFirst) announce(useSearch.getState());
  };

  // What was chosen for a kind of book is on the phone, and there at once.
  const chosen = chosenFor(term, by);
  if (chosen) show(chosen);

  const ask = async (side: Side) => {
    try {
      const items = await look(term, by, side, signal);
      if (!signal.aborted) got[side] = items;
    } catch (failure) {
      error = failure;
      if (!signal.aborted) useSearch.setState(s => ({ failed: { ...s.failed, [side]: true } }));
    }
    if (!signal.aborted) useSearch.setState(s => ({ waiting: { ...s.waiting, [side]: undefined } }));
  };
  const both = [ask('read'), ask('listen')];
  const all = Promise.all(both);
  const atMost = (time: number) =>
    Promise.race([all, new Promise<void>(done => setTimeout(() => done(), chosen ? 0 : time))]);
  const isMissing = (side: Side) => !got[side] && !useSearch.getState().failed[side];

  await atMost(HURRY);
  if (signal.aborted) return;
  if (!chosen && SIDES.some(side => !got[side])) {
    const known = knownFor(term, by, usePrefs.getState().hideAdult);
    // Nothing is worse than an empty list for what may still be found.
    const some = Object.fromEntries(SIDES.filter(side => known[side].length > 0).map(side => [side, known[side]]));
    const have: Partial<Record<Side, Item[]>> = { ...some, ...got };
    const closeness = closenessFor(term, by, [have.read ?? [], have.listen ?? []]);
    if (!have[wanted]?.some(item => closeness(item) === 0)) {
      await Promise.race(both);
      await atMost(PATIENCE);
      if (!signal.aborted && isMissing(wanted)) await atMost(FOR_WHAT_MATTERS);
      // One that failed at once says nothing about the other.
      if (!got.read && !got.listen) await all;
    }
    if (signal.aborted) return;
    const now = { ...some, ...got };
    if (now.read || now.listen) show(now);
  }
  await all;
  if (signal.aborted) return;
  if (got.read || got.listen) return show(got);
  const { status } = useSearch.getState();
  if (status !== 'done') useSearch.setState({ ...NOTHING });
  showMessage(describeError(error), { title: 'Try again', onPress: () => runSearch(text, by, from) });
}

/** Whether it's the same book, now also to read or to hear. */
const isMore = (now: Best, before: Best) =>
  (!before.read && !!now.read && now.listen === before.listen) ||
  (!before.listen && !!now.listen && now.read === before.read);

/** What someone was most likely after, a comic among it if that's what goes by the name. */
function bestAmong(
  texts: readonly Item[],
  byDownloads: readonly Item[],
  recordings: readonly Edition[],
  comics: readonly Edition[],
  closeness: (item: Item) => Closeness,
  side: Side,
): Best | null {
  // "Pride and Prejudice" is a comic too, but that's seldom what someone is after.
  const books = byBook(texts.filter(item => !isComicItem(item) || !isComicOfBook(item.itemId)));
  const place = new Map(byDownloads.map((item, i) => [item.itemId, i]));
  const order = ({ item }: Edition) =>
    closeness(item) * byDownloads.length + (isOwnSeries(item) ? 0 : place.get(item.itemId) ?? 0);
  books.sort((a, b) => order(a) - order(b));
  return bestOf(books, recordings, closeness, side) ?? (comics.length > 0 ? { read: comics[0].item } : null);
}

/** Shows one kind only. What wasn't looked for yet, or couldn't be had, is looked for now. */
export async function chooseKind(kind: Kind | 'all') {
  const { term, by, status, search, found, failed } = useSearch.getState();
  useSearch.setState({ kind });
  if (status !== 'done' || kind === 'all' || kind === 'articles' || kind === 'curated') return;
  if (kind === 'comics' ? all.has(search) : !failed[kind]) return;
  const controller = running;
  if (!controller) return;
  const isStale = () => controller.signal.aborted || useSearch.getState().search !== search;
  const filters = by === 'any' ? LOOKUP_FIELDS : [by];
  useSearch.setState(s => ({ failed: { ...s.failed, [kind]: undefined } }));
  try {
    const known = (found[kind] ?? []).flatMap(({ item, others }) => [item, ...others]);
    const items =
      kind === 'comics'
        ? await findComics(term, filters, controller.signal)
        : await look(term, by, kind, controller.signal);
    if (isStale()) return;
    const have = new Set(known.map(({ itemId }) => itemId));
    const more = items.filter(({ itemId }) => !have.has(itemId));
    const closeness = closenessFor(term, by, [[...known, ...more]]);
    if (kind === 'comics') all.add(search);
    // Those that are on the page already stay where they are.
    const books = byBook([...known, ...closestFirst(more, closeness)]);
    useSearch.setState(s => ({ found: { ...s.found, [kind]: books } }));
  } catch (error) {
    if (isStale()) return;
    useSearch.setState(s => ({ failed: { ...s.failed, [kind]: true } }));
    if (!found[kind]?.length)
      showMessage(describeError(error), { title: 'Try again', onPress: () => chooseKind(kind) });
  }
}

/** Everything else that can be heard and has these words. */
export async function findOthers() {
  const { term, by, status, search, others } = useSearch.getState();
  const controller = running;
  if (status !== 'done' || others !== 'none' || !controller) return;
  useSearch.setState({ kind: 'listen', others: 'loading' });
  const isStale = () => controller.signal.aborted || useSearch.getState().search !== search;
  try {
    const filters = by === 'any' ? LOOKUP_FIELDS : [by];
    const items = await findBooks(term, filters, 'recordings', usePrefs.getState().hideAdult, controller.signal);
    if (!isStale()) useSearch.setState({ others: byBook(closestFirst(items, closenessTo(term, [items]))) });
  } catch (error) {
    if (isStale()) return;
    useSearch.setState({ others: 'none' });
    showMessage(describeError(error), { title: 'Try again', onPress: findOthers });
  }
}

/** The searches for which all comics have been asked for, and not only the app's own. */
const all = new Set<number>();

/* ---- While someone types ---- */

/** The archive isn't asked for every letter. */
const PAUSE = 320;
/** Shorter than this, nearly everything begins with it. */
const LEAST = 3;
/** As many as anyone looks at before typing on. */
const MOST = 10;
const NOTHING_YET: Item[] = [];

/** What the phone knows shows at once. The archive's come under it, so nothing moves that someone may be about to press. */
export function useSuggestions(typed: string): Suggestions & { asking: boolean } {
  const hideAdult = usePrefs(s => s.hideAdult);
  const [answer, setAnswer] = useState({ typed: '', items: NOTHING_YET });
  const known = useMemo(() => suggestKnown(typed, hideAdult), [hideAdult, typed]);
  const asks = typed.length >= LEAST;
  useEffect(() => {
    if (!asks) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      suggestBooks(typed, hideAdult, controller.signal)
        .catch(() => NOTHING_YET)
        .then(items => {
          if (!controller.signal.aborted) setAnswer({ typed, items });
        });
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [asks, hideAdult, typed]);
  const answered = answer.typed === typed;
  const books = useMemo(
    () => (answered ? withArchive(typed, known.books, answer.items).slice(0, MOST) : known.books),
    [answer, answered, known, typed],
  );
  return { ...known, books, asking: asks && !answered };
}
