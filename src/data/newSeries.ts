import { openedMost } from './archive';
import { isLeftOut } from './comicsLeftOut';
import { getValue, setValue } from './db';
import { isKnownManga } from './knownManga';
import { itemsById, refreshDetail, storeItems } from './library';
import { comics, isOwnComic } from './ours';
import { newSeriesQuery } from './query';
import { sideBySide } from './sideBySide';
import type { Item, ItemRecord } from './types';

/**
 * Series of comics that came to the archive after the app's own were chosen. The archive is asked for them every two days.
 * The phone opens each once, to see that it's a series that can be read and how many issues are in it.
 */

/** What was found in each that has been opened. One without issues isn't asked for again. */
interface Opened {
  issues: number;
  part?: Item['part'];
  hindi: boolean;
}
const KEPT = 'newSeries';
const opened = () => getValue<Record<string, Opened>>(KEPT, {});

/** Fewer aren't worth a place. */
const FEWEST = 3;
/** Each is a list of files of some hundred kilobytes. The rest are opened next time. */
const AT_ONCE = 12;

const plain = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();

/** Whether the app has the same series already. "Akira (Coloured version)" is one it has. */
function hasIt({ title }: Item): boolean {
  const name = `${plain(title)} `;
  return comics().some(own => name.startsWith(`${plain(own.title)} `));
}

/** The ids of those that are fit for the shelf, the most opened first. */
export async function fetchNewSeries(): Promise<string[]> {
  const ask = newSeriesQuery();
  const [others, manga] = await Promise.all([openedMost(ask.comics), openedMost(ask.manga)]);
  const known = manga.filter(({ title }) => isKnownManga(title));
  const names = new Set<string>();
  const found = [...others.filter(item => !isLeftOut(item)), ...known]
    .filter(item => !item.adult && !isOwnComic(item.itemId) && !hasIt(item))
    .sort((a, b) => b.downloads - a.downloads)
    .filter(({ title }) => !names.has(plain(title)) && names.add(plain(title)));
  await storeItems(found);
  await openEach(found.filter(({ itemId }) => !opened()[itemId]).slice(0, AT_ONCE));
  const seen = opened();
  return found.map(({ itemId }) => itemId).filter(id => seen[id]?.issues >= FEWEST);
}

const openEach = (items: readonly ItemRecord[]) =>
  sideBySide(items, 4, async ({ itemId, language }) => {
    // One that gets no answer is opened next time.
    const detail = await refreshDetail(itemId).catch(() => null);
    if (!detail) return;
    const found = { issues: detail.issues ?? 0, part: detail.part, hindi: /^hi/i.test(language ?? '') };
    setValue(KEPT, { ...opened(), [itemId]: found });
  });

/** Those among these ids that aren't the app's own, as they stand on the shelf. */
export function newSeriesAmong(ids: readonly string[]): Item[] {
  const seen = opened();
  const fresh = ids.filter(id => seen[id] && !isOwnComic(id));
  const items = itemsById(fresh);
  return fresh.flatMap(id => {
    const item = items.get(id);
    return item ? [{ ...item, issues: seen[id].issues, part: seen[id].part }] : [];
  });
}

export const isNewInHindi = (itemId: string): boolean | undefined => opened()[itemId]?.hindi;
