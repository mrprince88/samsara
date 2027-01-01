import { useMemo } from 'react';
import { useShallow } from 'zustand/shallow';
import { useStarted } from '../data/library';
import type { Item, Side } from '../data/types';
import type { OwnPart } from '../nav/types';
import { partOfItem } from './bookmarked';
import { downloadSide, useDownloads, type Download } from './downloads';

/** The book that a downloaded file belongs to. */
export const itemOf = (request: Download['request'], side: Side): Item => ({
  itemId: request.itemId,
  title: request.itemTitle,
  creator: request.creator,
  mediaType: side === 'read' ? 'texts' : 'audio',
  coverArt: request.cover,
});

/** Something of yours, and what it's there for. */
export interface Kept {
  item: Item;
  why: 'started' | 'saved';
}

export const sideOf = (part: OwnPart): Side => (part === 'Books' || part === 'Comics' ? 'read' : 'listen');

/** What's yours in one part, each thing once: what you're in the middle of, then what's on the phone. */
export function useKept(part: OwnPart): Kept[] {
  const side = sideOf(part);
  const started = useStarted(side);
  const saved = useDownloads(
    useShallow(s =>
      Object.values(s.byId)
        .filter(download => download.status === 'COMPLETED' && downloadSide(download) === side)
        .sort((a, b) => b.addedAt - a.addedAt)
        .map(download => download.request),
    ),
  );
  return useMemo(() => {
    const seen = new Set<string>();
    const once = (items: readonly Item[], why: Kept['why']) =>
      items.filter(({ itemId }) => !seen.has(itemId) && seen.add(itemId)).map(item => ({ item, why }));
    return [
      ...once(
        started.filter(item => partOfItem(item) === part),
        'started',
      ),
      ...once(
        saved.map(request => itemOf(request, side)).filter(item => partOfItem(item) === part),
        'saved',
      ),
    ];
  }, [part, saved, side, started]);
}
