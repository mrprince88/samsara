import { features } from '../config';
import { getDetail, issueToRead, keepIssue, refreshDetail } from '../data/library';
import type { Issue, Item } from '../data/types';
import { navigationRef, openItem } from '../nav/actions';
import { markOpened } from './account';
import { showMessage } from './messages';
import { playItem } from './player';

/** Plays a recording from wherever it's shown, without going to its page first. */
export async function playNow(item: Item) {
  try {
    if (!playItem(item.itemId)) {
      await refreshDetail(item.itemId);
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
export function readIssue(item: Item, issue: Issue) {
  keepIssue(item, issue);
  navigationRef.navigate('Reader', {
    fileId: issue.fileId,
    itemId: features.onlineReader ? item.itemId : undefined,
  });
  markOpened(item);
}

/** Opens a book at the page it was left at. One that has to be borrowed goes to its own page first. */
export async function readOn(item: Item) {
  try {
    const detail = getDetail(item.itemId) ?? (await refreshDetail(item.itemId));
    if (!detail.mainFile || detail.lent) return openItem(item.itemId, item);
    if (detail.inside) return readIssue(item, issueToRead(detail).issue);
    navigationRef.navigate('Reader', {
      fileId: detail.mainFile,
      itemId: features.onlineReader ? item.itemId : undefined,
    });
    markOpened(item);
  } catch {
    showMessage("This won't open. Check your connection and try again.");
  }
}
