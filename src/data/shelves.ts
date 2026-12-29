import { oncePerTitle } from './library';
import { sideOf } from './mappers';
import type { HomeSection, Item, Side } from './types';

/** What one side has to show, from shelves that hold books and recordings together. */
export interface Shelves {
  /** The few that go first: one from each shelf in turn, so they aren't all of a kind. */
  front: Item[];
  /** Everything else that was picked by hand. */
  picks: Item[];
  subjects: string[];
}

const FRONT = 9;

/** `lists` go one after another: what's in a later one never comes before what's in an earlier one. */
export function shelvesOf(lists: readonly (readonly HomeSection[])[], side: Side): Shelves {
  const inTurn: Item[] = [];
  const subjects = new Set<string>();
  for (const sections of lists) {
    const shelves: Item[][] = [];
    for (const section of sections) {
      if (section.type === 'books') shelves.push(section.items.filter(item => sideOf(item.mediaType) === side));
      else section.subjects.forEach(subject => subjects.add(subject));
    }
    const longest = Math.max(0, ...shelves.map(shelf => shelf.length));
    for (let i = 0; i < longest; i++) for (const shelf of shelves) if (shelf[i]) inTurn.push(shelf[i]);
  }
  const all = oncePerTitle(inTurn, '');
  return { front: all.slice(0, FRONT), picks: all.slice(FRONT), subjects: [...subjects] };
}
