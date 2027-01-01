import { useMemo, useState } from 'react';
import { useSavedArticles, type Article } from '../data/articles';
import { isComicItem } from '../data/found';
import { useLoved } from '../data/library';
import { useKeptEntries, type EntryKind, type Placed } from '../data/lists';
import { isAudioType } from '../data/mappers';
import { showOf } from '../data/ours';
import type { Item } from '../data/types';
import type { HomePart } from '../nav/types';

/** Something with a bookmark on it, from the archive, the curated lists or the day's articles. */
export type Bookmarked = { id: string; at: number; part: HomePart } & (
  | { type: 'item'; item: Item }
  | { type: 'entry'; entry: Placed }
  | { type: 'article'; article: Article }
);

export const PART_OF: Record<EntryKind, HomePart> = {
  book: 'Books',
  comic: 'Comics',
  manga: 'Comics',
  essay: 'Articles',
  podcast: 'Podcasts',
  film: 'Films',
  tv: 'Shows',
  anime: 'Shows',
  doc: 'Documentaries',
  talk: 'Talks',
};

export function partOfItem(item: Item): HomePart {
  if (isAudioType(item.mediaType)) return showOf(item.itemId)?.collection === 'radio' ? 'Radio' : 'Audiobooks';
  return isComicItem(item) ? 'Comics' : 'Books';
}

/** Everything that's bookmarked, or what belongs to one part of a home. The newest comes first. */
export function useBookmarked(part?: HomePart): Bookmarked[] {
  const items = useLoved();
  const entries = useKeptEntries();
  const articles = useSavedArticles();
  return useMemo(() => {
    const every: Bookmarked[] = [
      ...items.map(({ at, item }) => ({ type: 'item' as const, id: item.itemId, at, part: partOfItem(item), item })),
      ...entries.map(({ at, entry }) => ({
        type: 'entry' as const,
        id: entry.id,
        at,
        part: PART_OF[entry.kind],
        entry,
      })),
      ...articles.map(({ at, article }) => ({
        type: 'article' as const,
        id: article.id,
        at,
        part: 'Articles' as const,
        article,
      })),
    ];
    return every.filter(one => !part || one.part === part).sort((a, b) => b.at - a.at);
  }, [articles, entries, items, part]);
}

/** The same for a list of them. */
export const useBookmarkedList = (part?: HomePart): Bookmarked[] => useStaying(useBookmarked(part));

/** What goes from a list while someone is looking stays in its place until they leave, so that it can be put back. */
export function useStaying(now: Bookmarked[]): Bookmarked[] {
  const [before] = useState(now);
  return useMemo(() => {
    const known = new Set(before.map(({ id }) => id));
    return [...now.filter(({ id }) => !known.has(id)), ...before];
  }, [before, now]);
}
