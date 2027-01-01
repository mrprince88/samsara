import { allArticlesById } from '../data/articles';
import { completedRows } from '../data/completed';
import { useLive } from '../data/db';
import { itemsById } from '../data/library';
import { getEntry, LIST_TABLES } from '../data/lists';
import { PART_OF, partOfItem, useStaying, type Bookmarked } from './bookmarked';

const TABLES = ['completed', 'articles', 'books', ...LIST_TABLES];

/** Everything that's completed, the newest first. What's neither on the lists nor on the phone any more isn't shown. */
function allCompleted(): Bookmarked[] {
  const rows = completedRows();
  const items = itemsById(
    rows.flatMap(({ item }) => item?.itemId ?? []),
    true,
  );
  const articles = allArticlesById(rows.map(({ id }) => id));
  return rows.flatMap(({ id, at, item: kept }): Bookmarked[] => {
    if (kept) {
      const item = items.get(id) ?? kept;
      return [{ type: 'item', id, at, part: partOfItem(item), item }];
    }
    const entry = getEntry(id);
    if (entry) return [{ type: 'entry', id, at, part: PART_OF[entry.kind], entry }];
    const article = articles.get(id);
    return article ? [{ type: 'article', id, at, part: 'Articles', article }] : [];
  });
}

export const useCompleted = (): Bookmarked[] => useLive(TABLES, allCompleted, []);
export const useCompletedList = (): Bookmarked[] => useStaying(useCompleted());
