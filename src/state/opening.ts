import { Animated } from 'react-native';
import { create } from 'zustand';
import type { Item } from '../data/types';
import { EASE, isStill, LIGHTS, OPENS, SHUTS } from '../ui/motion';
import { placeOf, type Box, type Place } from '../ui/place';

/** A book that's opened out of its cover: its page grows from there, and goes back into it. */
export interface OpenBook {
  uri: string | null;
  title: string;
  creator?: string | null;
  from: Place;
  /** To find it again once the book is shut. */
  box: Box;
  /** It was opened at a line of something, which its page grows out of. There's no cover to swing open. */
  plain?: boolean;
}

/** `moving`: there's something of the cover to see. */
export const useOpening = create<{ book: OpenBook | null; moving: boolean }>(() => ({ book: null, moving: false }));

/** From 0, a shut book, to 1, its page all over the screen. */
export const opened = new Animated.Value(0);
/** How much there is to see of the empty page that stands in for the real one until that's ready. */
export const blank = new Animated.Value(1);

/** The cover is well off the page by then. */
const UNCOVERED = 110;

/** Covers that stand on a page of their own, where the button that opens the book is somewhere else. */
const standing = new Map<string, { box: Box; uri: string | null }>();
export function standCover(itemId: string, box: Box, uri: string | null) {
  standing.set(itemId, { box, uri });
  return () => {
    if (standing.get(itemId)?.box === box) standing.delete(itemId);
  };
}

/** Opens a book at a row that says something of it, and calls `go` to have its pages there in time. */
export function openPagesAt(row: Box, go: () => void) {
  const from = isStill() ? null : placeOf(row.current);
  if (!from) {
    useOpening.setState({ book: null, moving: false });
    return go();
  }
  opened.setValue(0);
  blank.setValue(1);
  begin = go;
  useOpening.setState({ moving: true, book: { uri: null, title: '', from, box: row, plain: true } });
}

let startedAt = 0;
let begin: (() => void) | null = null;

/** Opens a book at its cover, if that's in sight, and calls `go` to have its pages there in time. */
export function openPages(book: Pick<Item, 'itemId' | 'title' | 'creator' | 'coverArt'>, go: () => void, cover?: Box) {
  const own = cover ? undefined : standing.get(book.itemId);
  const box = cover ?? own?.box;
  const from = isStill() ? null : placeOf(box?.current);
  if (!box || !from) {
    useOpening.setState({ book: null, moving: false });
    return go();
  }
  opened.setValue(0);
  blank.setValue(1);
  begin = go;
  useOpening.setState({
    moving: true,
    book: { uri: own?.uri ?? (book.coverArt || null), title: book.title, creator: book.creator, from, box },
  });
}

/** The cover is where it was, only now it can move. */
export function swingOpen() {
  const go = begin;
  if (!go) return;
  begin = null;
  startedAt = Date.now();
  Animated.timing(opened, { toValue: 1, duration: OPENS, easing: EASE, useNativeDriver: true }).start();
  // It's on its way before the pages are made, or it would have to wait for them.
  requestAnimationFrame(go);
}

/** The real page is there. `then` is called once nothing else is to be seen. */
export function showPage(then: () => void) {
  const late = Date.now() - startedAt;
  Animated.timing(blank, {
    toValue: 0,
    delay: Math.max(0, UNCOVERED - late),
    duration: LIGHTS,
    useNativeDriver: true,
  }).start(() => {
    setTimeout(() => {
      useOpening.setState({ moving: false });
      then();
    }, Math.max(0, startedAt + OPENS + 20 - Date.now()));
  });
}

/** Shuts the book: its page goes back to where the cover is now. */
export function shutPages(then: () => void) {
  const { book } = useOpening.getState();
  if (!book) return then();
  const from = placeOf(book.box.current) ?? book.from;
  useOpening.setState({ moving: true, book: { ...book, from } });
  requestAnimationFrame(() =>
    Animated.timing(opened, { toValue: 0, duration: SHUTS, easing: EASE, useNativeDriver: true }).start(() => {
      then();
      // The page under it is drawn again by then, with the real cover on it.
      setTimeout(() => useOpening.setState({ book: null, moving: false }), 60);
    }),
  );
}
