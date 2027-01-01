import { Image } from 'react-native';
import { create } from 'zustand';
import { orderOfWeek } from '../data/archive';
import { getValue, setValue } from '../data/db';
import { episodesOf } from '../data/episodes';
import { fetchPopular, itemsById, oncePerTitle } from '../data/library';
import { isSafe } from '../data/mappers';
import { fetchNewSeries, newSeriesAmong } from '../data/newSeries';
import { sideBySide } from '../data/sideBySide';
import { ownComics, ownHindiBooks, ownManga, showsIn, type Collection } from '../data/ours';
import { WEEKLY } from '../data/query';
import { turned } from '../data/homepage';
import type { Item } from '../data/types';
import { isDrawn } from '../theme/jackets';
import { lookAt } from '../theme/looks';
import { usePrefs } from './prefs';
import { isFirstVisit, isTime, useTurn } from './turn';

/**
 * The shelves the app put together itself: old radio shows, comics, and what there is in Hindi. What's on them comes with the app,
 * so they're whole without a connection. Every two days each asks archive.org what people open most. That goes first from then
 * on, and brings in new Hindi books and recordings. And each time they begin a little further on, as the home pages do.
 */

/** How many go to the back of a shelf at a time: as many as are in sight. */
const STEP = { radio: 3, hindi: 1, hindiBooks: 4, comics: 4 };
/** As many covers as a shelf shows before it's scrolled. */
const IN_SIGHT = 4;
/** New recordings stand between the app's own pages, and there aren't many of those. */
const MOST_NEW = 12;

type Week = Partial<Record<Collection, { ids: string[]; at: number }>>;

const kept = () => getValue<Week>('week', {});

/** Whoever just got the app keeps the shelves as they came with it for a while. */
const toShow = (): Week => (isFirstVisit(Date.now()) ? {} : kept());

/** What the pages show. It stays as it is while someone is looking. */
const useWeek = create<{ week: Week }>(() => ({ week: toShow() }));

/** Puts what has been fetched since on the shelves. For when nobody is looking. */
export const turnShelves = () => useWeek.setState({ week: toShow() });

/** Recordings that are already in one of the app's own Hindi pages. */
const inPages = () =>
  new Set(
    showsIn('hindi').flatMap(show =>
      show.gathered ? episodesOf(show).map(({ name }) => name.slice(0, name.indexOf('/'))) : show.id,
    ),
  );

const ASK: Record<Collection, () => Promise<string[]>> = {
  radio: () => orderOfWeek(showsIn('radio').map(show => show.id)),
  hindi: async () => {
    const known = inPages();
    return (await fetchPopular(WEEKLY.hindi, true)).filter(id => !known.has(id)).slice(0, MOST_NEW);
  },
  hindiBooks: () => fetchPopular(WEEKLY.hindiBooks, true),
  comics: async () => {
    const own = new Set(ownComics().map(comic => comic.itemId));
    const [order, fresh] = await Promise.allSettled([orderOfWeek([...own]), fetchNewSeries()]);
    if (order.status === 'rejected' && fresh.status === 'rejected') return [];
    // If only one of the two gets no answer, what it said last time stays.
    const before = kept().comics?.ids ?? [];
    return [
      ...(order.status === 'fulfilled' ? order.value : before.filter(id => own.has(id))),
      ...(fresh.status === 'fulfilled' ? fresh.value : before.filter(id => !own.has(id))),
    ];
  },
};

function itemsOn(shelf: Collection, week: Week, hideAdult: boolean, turn: number): Item[] {
  const ids = week[shelf]?.ids ?? [];
  const by = turn * STEP[shelf];
  const place = new Map(ids.map((id, i) => [id, i]));
  const placeOf = (item: Item) => place.get(item.itemId) ?? ids.length;
  const inPlace = (items: Item[]) => items.sort((a, b) => placeOf(a) - placeOf(b));
  if (shelf === 'radio') return turned(inPlace(showsIn('radio').map(show => show.item)), by);
  if (shelf === 'comics') {
    // Hindi ones, English ones, manga and what's new take turns, so that there's some of each in sight.
    const manga = inPlace(ownManga());
    const others = new Set(manga.map(item => item.itemId));
    const kinds = [ownComics('hin'), ownComics('eng').filter(item => !others.has(item.itemId))].map(inPlace);
    const inTurns = [...kinds, manga, newSeriesAmong(ids)];
    const longest = Math.max(...inTurns.map(items => items.length));
    return turned(Array.from({ length: longest }, (_, i) => inTurns.flatMap(items => items[i] ?? [])).flat(), by);
  }
  const known = itemsById(ids, !hideAdult);
  const fresh = ids.flatMap(id => known.get(id) ?? []).filter(item => !hideAdult || isSafe(item));
  if (shelf === 'hindiBooks') return turned(oncePerTitle([...fresh, ...ownHindiBooks()], ''), by);
  // The archive can't say how often the app's own pages are opened, so those and what's new take turns.
  const own = turned(
    showsIn('hindi').map(show => show.item),
    by,
  );
  const others = turned(fresh, by);
  return own.flatMap((item, i) => (others[i] ? [item, others[i]] : [item])).concat(others.slice(own.length));
}

const arranged = new Map<string, { week: Week; turn: number; items: Item[] }>();

/** Everything on a shelf, in its order of these days. */
export function useOwnShelf(shelf: Collection): Item[] {
  const week = useWeek(s => s.week);
  const hideAdult = usePrefs(s => s.hideAdult);
  const turn = useTurn(s => s.turn);
  const key = `${shelf}/${hideAdult}`;
  let shown = arranged.get(key);
  if (shown?.week !== week || shown.turn !== turn) {
    shown = { week, turn, items: itemsOn(shelf, week, hideAdult, turn) };
    arranged.set(key, shown);
  }
  return shown.items;
}

/** The first covers of a shelf for now and for the next turn, with their colours. */
async function fetchCovers(shelf: Collection, week: Week) {
  const { hideAdult } = usePrefs.getState();
  const { turn } = useTurn.getState();
  const items = [turn, turn + 1].flatMap(each => itemsOn(shelf, week, hideAdult, each).slice(0, IN_SIGHT));
  await sideBySide(items, 3, async ({ coverArt }) => {
    if (isDrawn(coverArt)) return;
    await Image.prefetch(coverArt).catch(() => {});
    await lookAt(coverArt);
  });
}

/** The turn whose covers were seen to since the app started. */
let seenTo = -1;

/** Asks for each shelf that hasn't been asked for in two days. One that gets no answer stays, and asks again next time. */
export async function refreshWeek(now = Date.now()) {
  const { turn } = useTurn.getState();
  const isNew = seenTo !== turn;
  seenTo = turn;
  await Promise.all(
    (Object.keys(ASK) as Collection[]).map(async shelf => {
      const isDue = isTime(kept()[shelf]?.at ?? 0, now);
      const ids = isDue ? await ASK[shelf]().catch(() => []) : [];
      const fresh: Week = ids.length > 0 ? { [shelf]: { ids, at: now } } : {};
      if (isNew || ids.length > 0) await fetchCovers(shelf, { ...kept(), ...fresh });
      if (ids.length > 0) setValue('week', { ...kept(), ...fresh });
    }),
  );
}
