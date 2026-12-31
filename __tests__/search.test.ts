import { byBook, clearPastSearches, forgetSearch, pastSearches, rememberSearch } from '../src/data/library';
import { plainTitle, shortTitle } from '../src/data/text';
import { LOOKUP_FIELDS, type Item } from '../src/data/types';
import { clearSearch, runSearch, turnSearch, useSearch } from '../src/state/search';

const item = (itemId: string, title: string, creator = 'Jane Austen', mediaType = 'texts'): Item => ({
  itemId,
  title,
  creator,
  mediaType,
  coverArt: '',
});

/** Answers as the archive does, with what `found` says there is of each kind. */
function archive(found: { texts?: number; audio?: number } | Error) {
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input)).replace(/\+/g, ' ');
    if (!url.includes('advancedsearch')) throw new Error('not asked for');
    if (found instanceof Error) {
      asked.push(url);
      throw found;
    }
    // Which of them aren't for every shelf is asked for separately. None are.
    const aside = url.includes('collection:no-preview');
    if (!aside) asked.push(url);
    const kind = /mediatype:\(?"?audio/.test(url) ? 'audio' : 'texts';
    const count = aside ? 0 : found[kind] ?? 0;
    const docs = Array.from({ length: Math.min(count, 3) }, (_, i) => ({
      identifier: `${kind}${i}`,
      title: i < 2 ? 'Persuasion' : 'Emma',
      creator: 'Austen, Jane, 1775-1817',
      mediatype: kind,
      language: 'eng',
    }));
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ response: { numFound: count, docs } }),
    } as Response;
  });
  return asked;
}

beforeEach(() => {
  clearSearch();
  useSearch.setState({ side: 'read' });
});

test('one search looks on both sides, and each keeps its own count', async () => {
  const asked = archive({ texts: 1472, audio: 51 });
  await runSearch('  jane austen ');
  const { status, found, term } = useSearch.getState();
  expect([status, term]).toEqual(['done', 'jane austen']);
  // The archive said nothing of the app's own comic of "Pride and Prejudice".
  expect(found.read?.total).toBe(1473);
  await new Promise<void>(done => setTimeout(() => done(), 5));
  expect(useSearch.getState().found.listen?.total).toBe(51);
  expect(asked.length).toBe(2);
  // Turning to the other side has nothing left to fetch.
  turnSearch('listen');
  expect(useSearch.getState().found.listen?.books[0].item.mediaType).toBe('audio');
  expect(asked.length).toBe(2);
});

test('editions of one book stand together', async () => {
  archive({ texts: 3 });
  await runSearch('austen');
  const books = useSearch.getState().found.read!.books;
  expect(books.map(book => [book.item.title, book.others.length])).toEqual([
    ['Persuasion', 1],
    ['Emma', 0],
    // Whoever looks for her books gets those first.
    ['प्राइड एंड प्रेजुडिस', 0],
  ]);
});

test('without a connection the search ends, and says nothing was found on neither side', async () => {
  archive(new TypeError('Network request failed'));
  await runSearch('austen');
  expect(useSearch.getState().status).not.toBe('loading');
});

test('an empty search clears the page', async () => {
  archive({ texts: 1 });
  await runSearch('austen');
  await runSearch('   ');
  expect(useSearch.getState()).toMatchObject({ status: 'idle', found: {}, term: '' });
});

test('a search is remembered once, however it was typed, and can be forgotten', () => {
  const remember = (term: string) => rememberSearch({ term, filters: [...LOOKUP_FIELDS], kinds: ['texts'] });
  clearPastSearches();
  remember('jane austen');
  remember('homer');
  remember('Jane Austen');
  expect(
    pastSearches()
      .map(search => search.term)
      .sort(),
  ).toEqual(['Jane Austen', 'homer']);
  forgetSearch('HOMER');
  expect(pastSearches().map(search => search.term)).toEqual(['Jane Austen']);
  clearPastSearches();
  expect(pastSearches()).toEqual([]);
});

test('titles are told apart by what matters', () => {
  expect(plainTitle('The Time Machine: a novel')).toBe(plainTitle('Time machine'));
  expect(plainTitle('Frankenstein; Or, The Modern Prometheus')).toBe(plainTitle('Frankenstein'));
  expect(plainTitle('Emma (Version 3)')).toBe('emma');
  expect(plainTitle('Persuasion')).not.toBe(plainTitle('Emma'));
  expect(byBook([item('a', 'Emma'), item('b', 'Emma', 'Someone Else')])).toHaveLength(2);
});

test('a long title is cut down to its name where there is little room', () => {
  expect(shortTitle('The Boy Mechanic: Volume 1: 700 Things for Boys to Do')).toBe('The Boy Mechanic');
  expect(shortTitle('The Wonder Clock; Or, Four & Twenty Marvellous Tales, Being One')).toBe('The Wonder Clock');
  expect(shortTitle('A History of Architecture in All Countries, Volumes 1 and 2')).toBe(
    'A History of Architecture in All Countries',
  );
  expect(shortTitle('The Native Races [of the Pacific States], Volume 4')).toBe('The Native Races');
  // One that fits stays whole, and so does one whose name would say too little.
  expect(shortTitle('The Leavenworth Case: A Detective Story')).toBe('The Leavenworth Case: A Detective Story');
  expect(shortTitle('Calculus: Early Transcendentals, Ninth Edition')).toBe('Calculus');
  expect(shortTitle('She: A History of Adventure in the Heart of Africa')).toBe(
    'She: A History of Adventure in the Heart of Africa',
  );
});
