import { Image } from 'react-native';
import { create } from 'zustand';
import { orderOfWeek } from '../data/archive';
import { getValue, setValue } from '../data/db';
import { episodesOf } from '../data/episodes';
import { fetchPopular, itemsById, oncePerTitle } from '../data/library';
import { ownHindiBooks, showsIn, type Collection } from '../data/ours';
import { WEEKLY } from '../data/query';
import type { Item } from '../data/types';
import { isDrawn } from '../theme/jackets';
import { lookAt } from '../theme/looks';
import { usePrefs } from './prefs';

/**
 * The shelves the app put together itself: old radio shows, and what there is in Hindi. What's on them comes with the app,
 * so they're whole without a connection. Once a day each asks archive.org what people opened most this week. That goes
 * first from then on, and brings in new Hindi books and recordings.
 */

const DAY = 24 * 60 * 60 * 1000;
/** As many covers as a shelf shows before it's scrolled. */
const IN_SIGHT = 4;
/** New recordings stand between the app's own pages, and there aren't many of those. */
const MOST_NEW = 12;

type Week = Partial<Record<Collection, { ids: string[]; at: number }>>;

const kept = () => getValue<Week>('week', {});

/** What the pages show. It stays as it is while someone is looking. */
const useWeek = create<{ week: Week }>(() => ({ week: kept() }));

/** Puts what has been fetched since on the shelves. For when nobody is looking. */
export const turnShelves = () => useWeek.setState({ week: kept() });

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
};

function itemsOn(shelf: Collection, week: Week, hideAdult: boolean): Item[] {
  const { ids = [], at = 0 } = week[shelf] ?? {};
  if (shelf === 'radio') {
    const place = new Map(ids.map((id, i) => [id, i]));
    const placeOf = (item: Item) => place.get(item.itemId) ?? ids.length;
    return showsIn('radio')
      .map(show => show.item)
      .sort((a, b) => placeOf(a) - placeOf(b));
  }
  const known = itemsById(ids, !hideAdult);
  const fresh = ids.flatMap(id => known.get(id) ?? []);
  if (shelf === 'hindiBooks') return oncePerTitle([...fresh, ...ownHindiBooks()], '');
  // The archive can't say how often the app's own pages are opened. Each day another of them goes first.
  const own = showsIn('hindi').map(show => show.item);
  const first = Math.floor(at / DAY) % own.length;
  const turned = [...own.slice(first), ...own.slice(0, first)];
  return turned.flatMap((item, i) => (fresh[i] ? [item, fresh[i]] : [item])).concat(fresh.slice(own.length));
}

const arranged = new Map<string, { week: Week; items: Item[] }>();

/** Everything on a shelf, in this week's order. */
export function useOwnShelf(shelf: Collection): Item[] {
  const week = useWeek(s => s.week);
  const hideAdult = usePrefs(s => s.hideAdult);
  const key = `${shelf}/${hideAdult}`;
  let shown = arranged.get(key);
  if (shown?.week !== week) {
    shown = { week, items: itemsOn(shelf, week, hideAdult) };
    arranged.set(key, shown);
  }
  return shown.items;
}

/** Asks for each shelf that hasn't been asked for since yesterday. One that gets no answer stays, and asks again next time. */
export async function refreshWeek(now = Date.now()) {
  const due = (Object.keys(ASK) as Collection[]).filter(shelf => Math.abs(now - (kept()[shelf]?.at ?? 0)) >= DAY);
  await Promise.all(
    due.map(async shelf => {
      const ids = await ASK[shelf]().catch(() => []);
      if (ids.length === 0) return;
      const fresh = { [shelf]: { ids, at: now } };
      const covers = itemsOn(shelf, fresh, usePrefs.getState().hideAdult)
        .slice(0, IN_SIGHT)
        .map(item => item.coverArt);
      for (const cover of covers.filter(uri => !isDrawn(uri))) {
        await Image.prefetch(cover).catch(() => {});
        await lookAt(cover);
      }
      setValue('week', { ...kept(), ...fresh });
    }),
  );
}
