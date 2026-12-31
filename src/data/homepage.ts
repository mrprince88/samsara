import type { HomeSection, Item, SectionPlan } from './types';

type Shuffle = <T>(list: readonly T[]) => T[];

/** One order per launch, so sections don't jump about while items load in. */
export function makeShuffle(random: () => number = Math.random): Shuffle {
  // Everything keeps the place it drew the first time, whatever comes to stand beside it.
  const places = new Map<unknown, number>();
  const placeOf = (one: unknown) => {
    if (!places.has(one)) places.set(one, random());
    return places.get(one)!;
  };
  return list =>
    list
      .map(one => ({ one, place: placeOf(one) }))
      .sort((a, b) => a.place - b.place)
      .map(({ one }) => one);
}

/** The ids of every book in the list. */
export const itemIdsOf = (docs: readonly SectionPlan[]): string[] =>
  docs.flatMap(section => (section.type === 'books' ? section.ids : []));

/** The same list, begun further on. What was before that comes at the end. */
export function turned<T>(list: readonly T[], by: number): T[] {
  const from = list.length > 0 ? by % list.length : 0;
  return [...list.slice(from), ...list.slice(0, from)];
}

/** How far a shelf is turned in a day. Two shelves fill the front between them, so none of yesterday's is there today. */
const A_DAY = 5;

export function buildSections(
  docs: readonly SectionPlan[],
  items: ReadonlyMap<string, Item>,
  shuffle: Shuffle,
  turn = 0,
): HomeSection[] {
  return docs.map(section => {
    const { id: key, type } = section;
    // The ids are shuffled and not the books, which are other objects each time they're read.
    const ids = section.shuffle ? shuffle(section.ids) : section.ids;
    if (type === 'subjects') return { type, key, subjects: ids };
    const today = section.shuffle || section.newest ? ids : turned(ids, turn * A_DAY);
    return { type, key, items: today.flatMap(id => items.get(id) ?? []) };
  });
}
