import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { AT_ONCE, findCopies } from '../data/copies';
import { getValue, setValue } from '../data/db';
import { HttpError } from '../data/http';
import { booksToLookFor, countEntries, fetchLists, keepCopies, type EntryKind, type Placed } from '../data/lists';
import { dayOf } from './articles';

/** The curated lists: whether the phone has them, and keeping them up to date. */
interface Lists {
  /** They're `coming` until the server has answered for the first time. It may say that it has `none`. */
  where: 'here' | 'coming' | 'none';
  /** Why they aren't here yet, in a sentence. */
  trouble: string | null;
}

export const useLists = create<Lists>(() => ({
  where: countEntries() > 0 ? 'here' : getValue('listsNone', false) ? 'none' : 'coming',
  trouble: null,
}));
export const useHasLists = (): boolean => useLists(s => s.where === 'here');

/** The kinds that share a page. They don't change, so that what's asked for by them isn't asked for again. */
export const BOOKS: readonly EntryKind[] = ['book', 'comic', 'manga'];
export const ONLY_BOOKS: readonly EntryKind[] = ['book'];
export const COMIC_KINDS: readonly EntryKind[] = ['comic', 'manga'];
export const ESSAYS: readonly EntryKind[] = ['essay'];
export const FILMS: readonly EntryKind[] = ['film'];
export const SHOWS: readonly EntryKind[] = ['tv', 'anime'];
export const DOCUMENTARIES: readonly EntryKind[] = ['doc'];
export const TALKS: readonly EntryKind[] = ['talk'];
export const PODCASTS: readonly EntryKind[] = ['podcast'];
export const EVERY_KIND: readonly EntryKind[] = [
  ...BOOKS,
  ...ESSAYS,
  ...FILMS,
  ...SHOWS,
  ...DOCUMENTARIES,
  ...TALKS,
  ...PODCASTS,
];

/** Says in a sentence why the lists didn't come. */
export function whyNot(error: unknown): string {
  if (!(error instanceof HttpError)) return "Can't reach the curated lists. Check your connection.";
  if (error.status === 404) return 'There are no curated lists right now.';
  return 'The server is having trouble with the curated lists. Try again shortly.';
}

let asking: Promise<void> | null = null;

/**
 * Gets the lists once a day, and whenever someone pulls them down. Whoever has them goes on seeing them if that doesn't
 * work. Until they're here, they're asked for each time.
 */
export function refreshLists(fresh = false, now = Date.now()): Promise<void> {
  const day = dayOf(now);
  const isHere = useLists.getState().where === 'here';
  if (!fresh && isHere && getValue('listsFetched', -1) === day) return Promise.resolve();
  if (!asking) useLists.setState({ trouble: null });
  asking ??= fetchLists(fresh)
    .then(
      () => {
        setValue('listsFetched', day);
        setValue('listsNone', false);
        useLists.setState({ where: 'here' });
      },
      error => {
        if (!isHere) {
          const none = error instanceof HttpError && error.status === 404;
          if (none) setValue('listsNone', true);
          useLists.setState(none ? { where: 'none' } : { trouble: whyNot(error) });
        }
        throw error;
      },
    )
    .finally(() => {
      asking = null;
    });
  return asking;
}

/** Whoever looks at a page comes first, so there's time for its pictures between two questions. */
const PAUSE = 1500;
/** After this many questions in vain there's no connection, or the archive has had enough. */
const PATIENCE = 2;

let looking: AbortController | null = null;

/** Finds out which of the books can be read or heard for free, a few at a time for as long as the app is open. */
export async function lookForCopies(): Promise<void> {
  if (looking || useLists.getState().where !== 'here') return;
  const controller = new AbortController();
  looking = controller;
  const { signal } = controller;
  try {
    const books = booksToLookFor(Date.now());
    let failed = 0;
    for (let i = 0; i < books.length && failed < PATIENCE && !signal.aborted; i += AT_ONCE) {
      try {
        const found = await findCopies(books.slice(i, i + AT_ONCE), signal);
        if (signal.aborted) return;
        await keepCopies(found, Date.now());
        failed = 0;
      } catch {
        failed++;
      }
      await new Promise<void>(next => setTimeout(next, PAUSE));
    }
  } finally {
    if (looking === controller) looking = null;
  }
}

/** Looks for one book before all others, for whoever has its page open. */
export async function lookForCopy(book: Placed, signal: AbortSignal): Promise<void> {
  const found = await findCopies([book], signal);
  if (!signal.aborted) await keepCopies(found, Date.now());
}

/** Long enough for the first page to be there, and for the day's articles to have been asked for. */
const SETTLED = 6000;

export function useListsUpkeep() {
  useEffect(() => {
    const keepUp = () => {
      refreshLists()
        .catch(() => {})
        .then(lookForCopies);
    };
    // Whoever opens the app for the first time shouldn't wait for what half of it is about.
    const timer = setTimeout(keepUp, useLists.getState().where === 'coming' ? 0 : SETTLED);
    const watch = AppState.addEventListener('change', state => {
      if (state === 'active') keepUp();
      else looking?.abort();
    });
    return () => {
      clearTimeout(timer);
      watch.remove();
    };
  }, []);
}
