import { create } from 'zustand';
import { features } from '../config';
import { getDetail, issueToRead, keepIssue, refreshDetail } from '../data/library';
import type { Issue, Item, ItemDetail } from '../data/types';
import { navigationRef, openItem } from '../nav/actions';
import { markOpened } from './account';
import { showMessage } from './messages';
import { openPages } from './opening';
import { playItem } from './player';
import type { Box } from '../ui/place';

/** What's being asked for before it can open or play. Everything that starts it shows that it's on its way. */
const useStarts = create<{ coming: readonly string[] }>(() => ({ coming: [] }));
export const useIsStarting = (itemId: string) => useStarts(s => s.coming.includes(itemId));

/** Only once, however often it's pressed. */
async function fetched(itemId: string): Promise<ItemDetail | null> {
  if (useStarts.getState().coming.includes(itemId)) return null;
  useStarts.setState(s => ({ coming: [...s.coming, itemId] }));
  try {
    return await refreshDetail(itemId);
  } finally {
    useStarts.setState(s => ({ coming: s.coming.filter(id => id !== itemId) }));
  }
}

/** Plays a recording from wherever it's shown, without going to its page first. */
export async function playNow(item: Item) {
  try {
    if (!playItem(item.itemId)) {
      if (!(await fetched(item.itemId))) return;
      if (!playItem(item.itemId)) {
        showMessage('This recording has nothing this app can play.');
        return openItem(item.itemId, item);
      }
    }
    markOpened(item);
  } catch {
    showMessage("This won't play. Check your connection and try again.");
  }
}

/** Opens one issue of a comic at the page it was left at. */
export function readIssue(item: Item, issue: Issue, cover?: Box) {
  keepIssue(item, issue);
  openReader(item, issue.fileId, cover);
}

/** `cover`: where it is on the screen, if it isn't on a page of its own. The book opens there. */
function openReader(item: Item, fileId: string, cover?: Box) {
  openPages(
    item,
    () => {
      navigationRef.navigate('Reader', { fileId, itemId: features.onlineReader ? item.itemId : undefined });
      markOpened(item);
    },
    cover,
  );
}

/** Opens a book at the page it was left at. One that has to be borrowed goes to its own page first. */
export async function readOn(item: Item, cover?: Box) {
  try {
    const page = navigationRef.getCurrentRoute()?.key;
    const detail = getDetail(item.itemId) ?? (await fetched(item.itemId));
    // Nobody wants a book to come up once they've gone somewhere else.
    if (!detail || navigationRef.getCurrentRoute()?.key !== page) return;
    if (!detail.mainFile || detail.lent) return openItem(item.itemId, item);
    if (detail.inside) return readIssue(item, issueToRead(detail).issue, cover);
    openReader(item, detail.mainFile, cover);
  } catch {
    showMessage("This won't open. Check your connection and try again.");
  }
}
