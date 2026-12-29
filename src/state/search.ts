import { create } from 'zustand';
import { describeError } from '../data/http';
import { chosenOn } from '../data/chosen';
import { byBook, findBooks, rememberSearch, type Edition } from '../data/library';
import { headline } from '../data/text';
import { LOOKUP_FIELDS, type LookupField, type Side } from '../data/types';
import { say } from '../ui/voice';
import { showMessage } from './messages';
import { usePrefs } from './prefs';

/** Where a word may turn up: anywhere, or in one place only. */
export type LookIn = 'any' | LookupField;

export interface Found {
  books: Edition[];
  /** How many the archive has. Only the best-loved of them are fetched. */
  total: number;
}

interface SearchState {
  side: Side;
  /** What's in the field, and what was last looked for. */
  keyword: string;
  term: string;
  by: LookIn;
  status: 'idle' | 'loading' | 'done';
  found: Partial<Record<Side, Found>>;
  /** Tells one search's results from the next. */
  search: number;
}

const NOTHING = { term: '', status: 'idle', found: {} } as const;

/** Kept outside the page, as the field stands among the tabs. */
export const useSearch = create<SearchState>(() => ({ side: 'read', keyword: '', by: 'any', search: 0, ...NOTHING }));

let running: AbortController | null = null;

export const setKeyword = (keyword: string) => useSearch.setState({ keyword });

export function clearSearch() {
  running?.abort();
  useSearch.setState({ keyword: '', by: 'any', ...NOTHING });
}

const other = (side: Side): Side => (side === 'read' ? 'listen' : 'read');

const announce = ({ side, found }: SearchState) => {
  const total = found[side]?.total ?? 0;
  const what = side === 'read' ? 'book' : 'audiobook';
  if (total > 0) say(`${total} ${what}${total === 1 ? '' : 's'} found`);
};

/** Looks on both sides: the one that's showing decides what's shown, and the other is ready when it's turned to. */
export async function runSearch(text: string, by: LookIn = useSearch.getState().by, side = useSearch.getState().side) {
  const term = text.trim();
  running?.abort();
  if (!term) return clearSearch();
  const controller = new AbortController();
  running = controller;
  const { signal } = controller;
  const filters = by === 'any' ? LOOKUP_FIELDS : [by];
  const { hideAdult } = usePrefs.getState();
  useSearch.setState(s => ({
    side,
    keyword: text,
    term,
    by,
    status: 'loading',
    found: {},
    search: s.search + 1,
  }));
  rememberSearch({ term, filters: [...filters], kinds: [side === 'read' ? 'texts' : 'audio'] });

  const look = async (on: Side) => {
    const { items, total } = await findBooks(term, filters, on, hideAdult, signal);
    if (signal.aborted) return;
    // What was chosen for a subject goes before what's only been downloaded most.
    const chosen = by === 'subject' ? chosenOn(headline(term), on) : [];
    const books = byBook([...chosen, ...items.filter(item => !chosen.some(book => book.itemId === item.itemId))]);
    useSearch.setState(s => ({ found: { ...s.found, [on]: { books, total } } }));
  };
  // The other side may fail quietly: turning to it looks again.
  const second = look(other(side)).catch(() => {});
  try {
    await look(side);
    if (signal.aborted) return;
    useSearch.setState({ status: 'done' });
    announce(useSearch.getState());
  } catch (error) {
    if (signal.aborted) return;
    useSearch.setState({ ...NOTHING });
    showMessage(describeError(error), { title: 'Try again', onPress: () => runSearch(text, by, side) });
  }
  await second;
}

/** The same search, on the other side. */
export function turnSearch(side: Side) {
  const { term, by, status, found, side: before } = useSearch.getState();
  if (side === before) return;
  useSearch.setState({ side });
  if (status !== 'done') {
    if (status === 'loading') runSearch(term, by, side);
  } else if (found[side]) announce(useSearch.getState());
  else runSearch(term, by, side);
}
