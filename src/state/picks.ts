import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { readToTheEnd } from '../data/articles';
import { isCompleted, isDoneEntry, whatsDone } from '../data/completed';
import { getValue, setValue, useLive } from '../data/db';
import { entriesOf, getEntry, LIST_TABLES, type EntryKind, type Placed } from '../data/lists';
import { COMIC_KINDS, DOCUMENTARIES, ESSAYS, FILMS, ONLY_BOOKS, PODCASTS, SHOWS, useHasLists } from './lists';
import { dateOf } from './turn';

/** One thing of each kind for today, from the curated lists. They change at midnight. */
export type Slot = 'film' | 'book' | 'listen' | 'essay' | 'podcast';

interface Picks {
  date: number;
  ids: Partial<Record<Slot, string>>;
}

/** Where a slot has several parts of the app, each of these has the same chance, however much is in it. */
const KINDS: Record<Slot, readonly (readonly EntryKind[])[]> = {
  film: [FILMS, FILMS, SHOWS, DOCUMENTARIES],
  book: [ONLY_BOOKS, ONLY_BOOKS, ONLY_BOOKS, COMIC_KINDS],
  listen: [ONLY_BOOKS],
  essay: [ESSAYS],
  podcast: [PODCASTS],
};

const usePicked = create<Picks>(() => getValue<Picks>('picks', { date: -1, ids: {} }));

function keep(picks: Picks) {
  setValue('picks', picks);
  usePicked.setState(picks, true);
}

const suits = (slot: Slot, { aloud, cover }: Placed) =>
  (slot !== 'listen' || aloud) && (slot !== 'film' || cover !== null);

const oneOf = <T>(some: readonly T[]): T | undefined => some[Math.floor(Math.random() * some.length)];

/** Any of those that suit, but nothing they're done with, nor the one that's there or what stands beside it. */
function choose(slot: Slot, ids: Picks['ids']): string | undefined {
  const others = new Set(Object.values(ids));
  const done = whatsDone();
  const read = slot === 'essay' ? readToTheEnd() : null;
  const openIn = (kinds: readonly EntryKind[]) =>
    entriesOf(kinds).filter(
      entry => suits(slot, entry) && !others.has(entry.id) && !read?.has(entry.id) && !isDoneEntry(done, entry),
    );
  const open = openIn(oneOf(KINDS[slot])!);
  return oneOf(open.length > 0 ? open : openIn(KINDS[slot].flat()))?.id;
}

const SLOTS = Object.keys(KINDS) as Slot[];

/** Chooses what's missing for the day. What's there stays, until they've completed it. */
function chooseDay(date: number) {
  const now = usePicked.getState();
  const ids = now.date === date ? { ...now.ids } : {};
  let changed = now.date !== date;
  for (const slot of SLOTS) {
    const id = ids[slot];
    if (id && getEntry(id) && !isCompleted(id)) continue;
    // An audiobook can only be chosen once it's known which books were recorded. Until then the app has one of its own.
    const found = choose(slot, ids);
    if (!found && !id) continue;
    ids[slot] = found;
    changed = true;
  }
  if (changed) keep({ date, ids });
}

export function pickAnother(slot: Slot): void {
  const { date, ids } = usePicked.getState();
  const id = choose(slot, ids);
  if (id) keep({ date, ids: { ...ids, [slot]: id } });
}

/** The date, which goes on at midnight for whoever still has the page open, or comes back to it. */
export function useDate(): number {
  const [date, setDate] = useState(() => dateOf(Date.now()));
  useFocusEffect(
    useCallback(() => {
      const look = () => setDate(dateOf(Date.now()));
      look();
      const timer = setInterval(look, 60_000);
      const watch = AppState.addEventListener('change', state => {
        if (state === 'active') look();
      });
      return () => {
        clearInterval(timer);
        watch.remove();
      };
    }, []),
  );
  return date;
}

/** What was chosen for today. Empty for whoever has no lists. */
export function usePicks(date: number): Partial<Record<Slot, Placed>> {
  const on = useHasLists();
  useFocusEffect(
    useCallback(() => {
      if (on) chooseDay(date);
    }, [date, on]),
  );
  const ids = usePicked(s => (s.date === date ? s.ids : null));
  const entries = useLive(
    LIST_TABLES,
    () => (on && ids ? Object.entries(ids).map(([slot, id]) => [slot, id ? getEntry(id) : null] as const) : []),
    [ids, on],
  );
  return useMemo(() => Object.fromEntries(entries.filter(([, entry]) => entry !== null)), [entries]);
}
