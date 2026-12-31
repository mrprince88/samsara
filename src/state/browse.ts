import { useEffect, useMemo, useState } from 'react';
import { chosenOn } from '../data/chosen';
import { findOnSubject, oncePerTitle } from '../data/library';
import { isNewInHindi } from '../data/newSeries';
import { ownComics } from '../data/ours';
import { COMICS, HINDI, isComics } from '../data/query';
import type { Item, Side } from '../data/types';
import { usePrefs } from './prefs';
import { useOwnShelf } from './week';

/** Kept while the app is open, so going back to a subject is instant. */
const seen = new Map<string, Item[]>();
const NONE: Item[] = [];

export interface Browsed {
  /** Null until there are any. */
  items: Item[] | null;
  loading: boolean;
  failed: boolean;
  /** Fetches the rest of what the archive has, or tries again. */
  more: () => void;
}

/** The comics of the shelf in one language or both, in their order of these days. */
function useComics(subject: string | null): Item[] {
  const all = useOwnShelf('comics');
  return useMemo(() => {
    if (subject !== COMICS.hin && subject !== COMICS.eng) return all;
    const hindi = subject === COMICS.hin;
    const these = new Set(ownComics(hindi ? 'hin' : 'eng').map(comic => comic.itemId));
    return all.filter(({ itemId }) => these.has(itemId) || isNewInHindi(itemId) === hindi);
  }, [all, subject]);
}

/** The books on one subject: first those that were chosen for it, and further down whatever else the archive has. */
export function useSubject(side: Side, subject: string | null): Browsed {
  'use no memo';
  // The compiler can't tell when `seen` changes, and would go on saying there's nothing in it after the books have come.
  const hideAdult = usePrefs(s => s.hideAdult);
  const key = `${side}/${hideAdult}/${subject}`;
  const [wanted, setWanted] = useState('');
  const [failure, setFailure] = useState('');
  const [, setArrived] = useState('');
  const inHindi = useOwnShelf('hindiBooks');
  const comics = useComics(subject);
  let chosen = NONE;
  if (subject && isComics(subject)) chosen = comics;
  else if (subject) chosen = side === 'read' && subject === HINDI ? inHindi : chosenOn(subject, side);
  const asks = subject !== null && !seen.has(key) && failure !== key && (chosen.length === 0 || wanted === key);
  useEffect(() => {
    if (!asks) return;
    const controller = new AbortController();
    findOnSubject(subject, side, hideAdult, controller.signal)
      .then(items => {
        seen.set(key, oncePerTitle([...chosen, ...items], ''));
        setArrived(key);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure(key);
      });
    return () => controller.abort();
  }, [asks, chosen, key, hideAdult, side, subject]);
  return {
    items: seen.get(key) ?? (chosen.length > 0 ? chosen : null),
    loading: asks,
    failed: failure === key,
    more: () => {
      setWanted(key);
      setFailure('');
    },
  };
}
