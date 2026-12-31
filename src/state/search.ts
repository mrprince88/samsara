import { create } from 'zustand';
import { describeError } from '../data/http';
import { chosenOn } from '../data/chosen';
import { byBook, findBooks, rememberSearch, type Edition } from '../data/library';
import { booksNamed, isComicOfBook, showsNamed } from '../data/ours';
import { headline } from '../data/text';
import { LOOKUP_FIELDS, type LookupField, type SearchSide, type Side } from '../data/types';
import { say } from '../ui/voice';
import { showMessage } from './messages';
import { usePrefs } from './prefs';

/** How many books come before the comics that were made of them. */
const BEFORE_COMICS = 4;

/** Where a word may turn up: anywhere, or in one place only. */
export type LookIn = 'any' | LookupField;

export interface Found {
  books: Edition[];
  /** How many the archive has. Only the best-loved of them are fetched. */
  total: number;
}

interface SearchState {
  side: SearchSide;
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
  if (side === 'articles') return;
  const total = found[side]?.total ?? 0;
  const what = side === 'read' ? 'book' : 'audiobook';
  if (total > 0) say(`${total} ${what}${total === 1 ? '' : 's'} found`);
};

/** Articles are on the phone, so their page finds them as they're typed. All that's left to do is to put the keyboard away. */
const lookInArticles = (keyword: string) =>
  useSearch.setState(s => ({ side: 'articles', keyword, by: 'any', search: s.search + 1, ...NOTHING }));

/** Looks on both sides: the one that's showing decides what's shown, and the other is ready when it's turned to. */
export async function runSearch(text: string, by: LookIn = useSearch.getState().by, side = useSearch.getState().side) {
  const term = text.trim();
  running?.abort();
  if (!term) return clearSearch();
  if (side === 'articles') return lookInArticles(text);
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
    // The app's own go first. The archive has them under other names, or under none.
    const own = by === 'subject' ? [] : on === 'listen' ? showsNamed(term) : booksNamed(term, by);
    const first = new Set([...own, ...chosen].map(book => book.itemId));
    const all = [...own, ...chosen, ...items.filter(item => !first.has(item.itemId))];
    // "Pride and Prejudice" is a comic too, but that's seldom what someone is after.
    const books = byBook(all.filter(book => !isComicOfBook(book.itemId)));
    books.splice(BEFORE_COMICS, 0, ...byBook(all.filter(book => isComicOfBook(book.itemId))));
    const found = new Set(items.map(item => item.itemId));
    const added = own.filter(item => !found.has(item.itemId)).length;
    useSearch.setState(s => ({ found: { ...s.found, [on]: { books, total: total + added } } }));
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
export function turnSearch(side: SearchSide) {
  const { keyword, term, by, status, found, side: before } = useSearch.getState();
  if (side === before) return;
  if (side === 'articles') {
    running?.abort();
    useSearch.setState({ side, by: 'any', ...NOTHING });
    return;
  }
  if (before === 'articles') {
    useSearch.setState({ side });
    if (keyword.trim()) runSearch(keyword, 'any', side);
    return;
  }
  useSearch.setState({ side });
  if (status !== 'done') {
    if (status === 'loading') runSearch(term, by, side);
  } else if (found[side]) announce(useSearch.getState());
  else runSearch(term, by, side);
}
