import { create } from 'zustand';
import { getValue, setValue } from '../data/db';

export type ThemeChoice = 'system' | 'dark' | 'light';
export type ReaderFont = 'serif' | 'sans' | 'mono' | 'cursive';
export type ReaderWay = 'vertical' | 'horizontal';
export type PaperName = 'night' | 'midnight' | 'umber' | 'sepia' | 'white';

const defaults = {
  /** Dark unless you choose otherwise. */
  appearance: 'dark' as ThemeChoice,
  hideAdult: false,
  readerStep: 2,
  readerFont: 'serif' as ReaderFont,
  /** Null for the one that goes with the rest of the app. */
  readerPaper: null as PaperName | null,
  /** Whether an e-book is read down one long page, or as pages that turn sideways. */
  readerWay: 'vertical' as ReaderWay,
  /** The colour something was highlighted in last. */
  highlightColor: 0,
  /** Whether the curated lists of books are shown as spines on a shelf, or as covers. */
  spines: false,
  playerQueueWidth: 360,
  askedNotifications: false,
};

type Prefs = typeof defaults;

/** Read once, synchronously, so the first frame already has the right theme. */
export const usePrefs = create<Prefs>(() => ({ ...defaults, ...getValue<Partial<Prefs>>('prefs', {}) }));

export function setPrefs(change: Partial<Prefs>) {
  usePrefs.setState(change);
  setValue('prefs', usePrefs.getState());
}
