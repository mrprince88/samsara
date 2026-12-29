import { useMemo } from 'react';
import { useShallow } from 'zustand/shallow';
import { useLoved, useStarted } from '../data/library';
import type { Item, Side } from '../data/types';
import { downloadSide, useDownloads } from './downloads';

/** Something of yours, and what it's there for. */
export interface Kept {
  item: Item;
  why: 'started' | 'loved' | 'saved';
}

/** What's yours on one side, each thing once: what you're in the middle of, then what you love, then what's on the phone. */
export function useKept(side: Side): Kept[] {
  const started = useStarted(side);
  const loved = useLoved(side);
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
      ...once(started, 'started'),
      ...once(loved, 'loved'),
      ...once(
        saved.map(request => ({
          itemId: request.itemId,
          title: request.itemTitle,
          creator: request.creator,
          mediaType: side === 'read' ? 'texts' : 'audio',
          coverArt: request.cover,
        })),
        'saved',
      ),
    ];
  }, [loved, saved, side, started]);
}
