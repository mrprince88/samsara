import { useEffect, useState } from 'react';
import { chosenOn } from '../data/chosen';
import { findOnSubject, oncePerTitle } from '../data/library';
import type { Item, Side } from '../data/types';
import { usePrefs } from './prefs';

/** Kept while the app is open, so going back to a subject is instant. */
const seen = new Map<string, Item[]>();

export interface Browsed {
  /** Null until there are any. */
  items: Item[] | null;
  loading: boolean;
  failed: boolean;
  /** Fetches the rest of what the archive has, or tries again. */
  more: () => void;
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
  const chosen = subject ? chosenOn(subject, side) : [];
  const asks = subject !== null && !seen.has(key) && failure !== key && (chosen.length === 0 || wanted === key);
  useEffect(() => {
    if (!asks) return;
    const controller = new AbortController();
    findOnSubject(subject, side, hideAdult, controller.signal)
      .then(items => {
        seen.set(key, oncePerTitle([...chosenOn(subject, side), ...items], ''));
        setArrived(key);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure(key);
      });
    return () => controller.abort();
  }, [asks, key, hideAdult, side, subject]);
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
