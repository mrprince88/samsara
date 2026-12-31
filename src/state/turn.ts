import { create } from 'zustand';
import { getValue, setValue } from '../data/db';

/**
 * Every two days the home pages and the shelves show other books. They come from lists that change slowly, or not at all
 * for weeks when archive.org doesn't count, so each time the lists are turned a little further. The next books are fetched
 * ahead with their covers, and they're there at the first start of their day, whatever the connection is like.
 */
interface Turn {
  /** How many times the books have changed. */
  turn: number;
  /** The date they last did. */
  date: number;
  /** The last turn that has its covers. */
  ready: number;
}

const DAY = 24 * 60 * 60 * 1000;

/** The date where the phone is, as a number that goes up by one at midnight. */
export const dateOf = (now: number) => Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / DAY);

/** How many days the same books stay. */
const DAYS = 2;

/** Whether it's time again for something that was last done then. A clock that was set back doesn't hold it up. */
export const isTime = (last: number, now: number) => Math.abs(dateOf(now) - dateOf(last)) >= DAYS;

const kept = () => getValue<Turn>('turn', { turn: 0, date: 0, ready: 0 });

function turnFor(now: number): Turn {
  const last = kept();
  const date = dateOf(now);
  // Whoever had the app before its pages turned has seen the first of them long enough. In the list they still have, the
  // second begins with somebody's whole library.
  if (last.date === 0) return { ...last, turn: getValue('homepageChecked', 0) > 0 ? 2 : 0, date };
  const isNext = Math.abs(date - last.date) >= DAYS && last.ready > last.turn;
  return isNext ? { ...last, turn: last.turn + 1, date } : last;
}

export const useTurn = create<Turn>(() => turnFor(Date.now()));

/** Goes on to the next books, if it's time and they are ready. Says whether it did. */
export function turnPages(now = Date.now()): boolean {
  const next = turnFor(now);
  setValue('turn', next);
  if (next.turn === useTurn.getState().turn) return false;
  useTurn.setState(next);
  return true;
}

export const setReady = (turn: number) => setValue('turn', { ...kept(), ready: turn });
