import { byBook, clearPastSearches, forgetSearch, pastSearches, rememberSearch } from '../src/data/library';
import { plainTitle, shortTitle } from '../src/data/text';
import { LOOKUP_FIELDS, type Item } from '../src/data/types';
import { bestOf, closenessTo, closestFirst } from '../src/data/found';
import { finder } from '../src/data/ours';
import { foundQuery, suggestionQuery } from '../src/data/query';
import { openedBy, suggestKnown, withArchive } from '../src/data/suggest';
import {
  chooseKind,
  clearSearch,
  findOthers,
  recall,
  runSearch,
  setFrom,
  setKeyword,
  useSearch,
} from '../src/state/search';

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
  setFrom('read');
});

test('one search looks for books and recordings at once', async () => {
  const asked = archive({ texts: 1472, audio: 51 });
  await runSearch('  jane austen ');
  const { status, found, term, kind, best } = useSearch.getState();
  expect([status, term, kind]).toEqual(['done', 'jane austen', 'all']);
  expect(asked.length).toBe(2);
  expect(found.read?.[0].item.mediaType).toBe('texts');
  expect(found.listen?.[0].item.mediaType).toBe('audio');
  // Two books by her, each to read and to hear.
  expect(useSearch.getState().near).toMatchObject({ read: 2, listen: 2 });
  // Both of the same book.
  expect([best?.read?.title, best?.listen?.title]).toEqual(['Persuasion', 'Persuasion']);
  // Looking at one kind has nothing left to fetch.
  await chooseKind('listen');
  expect(asked.length).toBe(2);
});

test('touching the field brings back earlier searches, until one is started or the page is closed', async () => {
  archive({ texts: 1 });
  recall(true);
  setKeyword('aus');
  expect(useSearch.getState().recalling).toBe(true);
  await runSearch('austen');
  expect(useSearch.getState().recalling).toBe(false);
  recall(true);
  clearSearch();
  expect(useSearch.getState().recalling).toBe(false);
});

test('comics are kept apart, and all of them are asked for only when someone wants them', async () => {
  const asked = archive({ texts: 3 });
  await runSearch('austen');
  const titles = (kind: 'read' | 'comics') => useSearch.getState().found[kind]!.map(({ item: { title } }) => title);
  expect(titles('read')).toEqual(['Persuasion', 'Emma']);
  // The archive said nothing of the app's own comic of "Pride and Prejudice".
  expect(titles('comics')).toEqual(['प्राइड एंड प्रेजुडिस']);
  const before = asked.length;
  await chooseKind('comics');
  expect(asked.length).toBe(before + 1);
  await chooseKind('all');
  await chooseKind('comics');
  expect(asked.length).toBe(before + 1);
});

test('editions of one book stand together', async () => {
  archive({ texts: 3 });
  await runSearch('austen');
  const books = useSearch.getState().found.read!;
  expect(books.map(book => [book.item.title, book.others.length])).toEqual([
    ['Persuasion', 1],
    ['Emma', 0],
  ]);
});

test("a whole name means that person's books, and not those about them", () => {
  const about = item('about', 'The Letters of Jane Austen', 'Someone Else');
  const hers = ['Emma', 'Persuasion', 'Lady Susan'].map(title => item(title, title));
  const filed = item('filed', 'Harper’s Magazine', 'Various');
  const all = [filed, about, ...hers];
  expect(closestFirst(all, closenessTo('jane austen', [all])).map(({ itemId }) => itemId)).toEqual([
    'Emma',
    'Persuasion',
    'Lady Susan',
    'about',
    'filed',
  ]);
});

test('one word means the book by that name, unless a writer goes by it', () => {
  const emma = item('emma', 'Emma');
  const history = item('history', 'A History of the Browns', 'Emma Brown');
  expect(closenessTo('emma', [[history, emma]])(emma)).toBe(0);
  expect(closenessTo('emma', [[history, emma]])(history)).toBe(1);
  // One word can be a whole name, but not that of a radio show.
  const stories = ['गबन', 'निर्मला', 'गोदान'].map(title => item(title, title, 'प्रेमचंद'));
  const read = item('read', 'प्रेमचंद', 'ओम', 'audio');
  expect(closestFirst([read, ...stories], closenessTo('प्रेमचंद', [stories, [read]]))[0].title).toBe('गबन');
  const shows = ['1', '2', '3'].map(part => item(part, `Suspense ${part}`, 'Suspense', 'audio'));
  expect(closenessTo('suspense', [shows])(shows[0])).toBe(1);
  const life = item('life', 'Tolstoy', 'L. Winstanley');
  const his = ['Anna Karenina', 'War and Peace', 'Childhood'].map(title => item(title, title, 'Leo Tolstoy'));
  expect(closenessTo('tolstoy', [[...his, life]])(life)).toBe(1);
});

test('the best match is of the side someone came from, with the other beside it', () => {
  const edition = (one: Item) => ({ item: one, others: [] });
  const read = [edition(item('t1', 'Emma')), edition(item('t2', 'Persuasion'))];
  const listen = [edition(item('a2', 'Persuasion', 'Jane Austen', 'audio'))];
  const same = () => 0 as const;
  expect(bestOf(read, listen, same, 'read')).toEqual({ read: read[0].item, listen: undefined });
  expect(bestOf(read, listen, same, 'listen')).toEqual({ read: read[1].item, listen: listen[0].item });
  expect(bestOf([], [], same, 'read')).toBeNull();
  // Whichever way round a library writes a name.
  const [text, recording] = [item('t', '1984', 'Orwell George'), item('a', '1984', 'George Orwell', 'audio')];
  expect(bestOf([edition(text)], [edition(recording)], same, 'read')).toEqual({ read: text, listen: recording });
  const another = item('b', '1984', 'Van Halen', 'audio');
  expect(bestOf([edition(text)], [edition(another)], same, 'read')?.listen).toBeUndefined();
});

test('a recording is matched with its book, whatever else was written into its title', () => {
  const same = () => 0 as const;
  const edition = (one: Item) => ({ item: one, others: [] });
  const heard = (title: string, creator: string | null = null) => ({ ...item(title, title, '', 'audio'), creator });
  const listenTo = (texts: Item[], ...recordings: Item[]) =>
    bestOf(texts.map(edition), recordings.map(edition), same, 'read')?.listen?.title;
  const habits = item('a', 'Atomic Habits', 'James Clear');
  for (const title of [
    'Atomic Habits James Clear [ Full Audiobook Bookclub E 01]',
    '01 Atomic Habits By James Clear Full Audiobook',
    'Atomic Habits Audiobook Atomic Habits Audiobook',
  ])
    expect(listenTo([habits], heard(title))).toBe(title);
  for (const title of ['Atomic Habits Summary', 'Atomic Habits By Hariom Gupta', 'Atomic Habits James Clear Part 3'])
    expect(listenTo([habits], heard(title))).toBeUndefined();
  // The edition on top doesn't say who wrote it, but another does. One in Hindi is only for want of another.
  const dad = [{ ...item('b', 'Rich Dad Poor Dad'), creator: null }, item('c', 'Rich Dad Poor Dad', 'Robert Kiyosaki')];
  const inHindi = heard('Rich Dad Poor Dad (Hindi Edition)', 'Robert Kiyosaki');
  const inEnglish = heard('Rich Dad Poor Dad Robert Kiyosaki Audiobook Unabridged');
  expect(listenTo(dad, inHindi, inEnglish)).toBe(inEnglish.title);
  expect(listenTo(dad, inHindi)).toBe(inHindi.title);
  // Its author may be misspelt there, and right with a recording.
  expect(listenTo([item('e', 'Rich Dad Poor Dad', 'Robert Kiosaky')], inHindi, inEnglish)).toBe(inEnglish.title);
  // A radio show by the same name is something else.
  const holmes = item('d', 'Sherlock Holmes', 'Arthur Conan Doyle');
  expect(listenTo([holmes], { ...heard('Sherlock Holmes'), itemId: 'sherlockholmes_otr' })).toBeUndefined();
  expect(listenTo([holmes], heard('Sherlock Holmes'))).toBe('Sherlock Holmes');
});

test('music and podcasts are no audiobooks, and are asked for only when someone wants them', async () => {
  const [audiobooks, others] = (['audiobooks', 'recordings'] as const).map(wanted => foundQuery('batman', [], wanted));
  expect(audiobooks).toMatch(/ AND \(collection:\(librivoxaudio .*NOT collection:\(podcasts /);
  // What's in one is never in the other, and nothing is lost.
  expect(others).toBe(audiobooks.replace(' AND (collection:(librivox', ' AND NOT (collection:(librivox'));
  expect(foundQuery('batman', [], 'books')).toContain('mediatype:(texts) AND NOT collection:(');
  expect(foundQuery('?!', [], 'recordings')).toBe('');

  const asked = archive({ texts: 1, audio: 2 });
  await runSearch('austen');
  expect(useSearch.getState().others).toBe('none');
  expect(asked.length).toBe(2);
  await findOthers();
  expect(useSearch.getState().kind).toBe('listen');
  expect(useSearch.getState().others).toHaveLength(1);
  expect(asked.length).toBe(3);
  await runSearch('austen');
  expect(useSearch.getState().others).toBe('none');
});

test('magazines come after the books that have the same word in their name', () => {
  const titles = ['Time 1984 All Numbers', 'Hustler 1984-1988', 'Winter 1984', 'Blueboy Sept 1984 Vol 91'];
  const all = titles.map(title => item(title, title, ''));
  expect(closestFirst(all, closenessTo('1984', [all])).map(({ title }) => title)[0]).toBe('Winter 1984');
});

test('after the book that was meant come others by the same author', () => {
  const [film, dracula, guest] = [
    item('film', 'Dracula: A Film Magazine', 'Dolphin'),
    item('dracula', 'Dracula', 'Bram Stoker'),
    item('guest', "Dracula's Guest", 'Sir Bram Stoker'),
  ];
  const all = [film, dracula, guest];
  expect(closestFirst(all, closenessTo('dracula', [all]))).toEqual([dracula, guest, film]);
});

test("what the archive adds to the suggestions goes under the phone's own", () => {
  const known = withArchive('persu', [], [item('t', 'Persuasion')]);
  const all = withArchive('persu', known, [
    item('x', 'An Essay on Persuasion', 'Someone Else'),
    item('a', 'Persuasion', 'Jane Austen', 'audio'),
  ]);
  expect(all.map(({ title }) => title)).toEqual(['Persuasion', 'An Essay on Persuasion']);
  // The recording found its book, and each side opens its own.
  expect([openedBy(all[0], 'read').itemId, openedBy(all[0], 'listen').itemId]).toEqual(['t', 'a']);
  expect(openedBy(all[1], 'listen').itemId).toBe('x');
});

test('while typing, what is best known comes before what only begins that way', () => {
  const titles = [
    'The Adventures of Sherlock Holmes',
    'The Hound',
    'Magic',
    'Tricks',
    'Fun',
    'Sherlock Holmes at the Zoo',
  ];
  const all = titles.map(title => item(title, title, title));
  expect(
    withArchive('sherlock', [], all)
      .map(({ title }) => title)
      .slice(0, 2),
  ).toEqual([titles[0], 'The Hound']);
  expect(withArchive('the hound', [], all)[0].title).toBe('The Hound');
});

test('the phone suggests its own shelves, in either script', () => {
  expect(suggestKnown('comi', true).places).toEqual([{ type: 'part', part: 'Comics' }]);
  expect(suggestKnown('movies', true).places).toEqual([{ type: 'part', part: 'Films' }]);
  expect(suggestKnown('hindi', true).places).toContainEqual({ type: 'shelf', shelf: 'hindiBooks' });
  expect(suggestKnown('ghost st', true).places).toContainEqual({ type: 'subject', name: 'Ghost stories' });
  expect(suggestKnown('godan', true).books[0].title).toBe('गोदान');
  expect(suggestKnown('गोदान', true).books[0].title).toBe('गोदान');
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

test('a name is found however it is spelled, also while it is being typed', () => {
  expect(finder('dostoevsky')('Fyodor Dostoyevsky')).toBe(true);
  expect(finder('dostoy')('Fyodor Dostoevsky')).toBe(false);
  expect(finder('dostoy')('Fyodor Dostoyevsky')).toBe(true);
  expect(finder('geeta')('Shrimad Bhagavad Gita')).toBe(true);
  expect(finder('tolstoi')('Leo Tolstoy')).toBe(true);
  expect(finder('poe', true)('Poems')).toBe(false);
  expect(foundQuery('dostoevsky', ['author'], 'books')).toContain('(creator:(dostoevsky OR dostoyevsky OR');
  expect(suggestionQuery('dostoe')).toContain('dostoe* OR dostoevsky OR dostoyevsky');
  expect(suggestionQuery('dos')).not.toContain('dostoevsky');
});

test('while the archive takes its time, the page has what the phone knows, and keeps it where it is', async () => {
  // A kind of book the app has a list for is there at once.
  archive({ texts: 3 });
  const done = runSearch('ghost stories');
  const { status, best, found } = useSearch.getState();
  expect(status).toBe('done');
  expect(best?.read?.title).toBe('Dracula');
  const first = found.read!.map(({ item: { itemId } }) => itemId);
  expect(useSearch.getState().waiting).toEqual({ read: true, listen: true });
  await done;
  const all = useSearch.getState().found.read!.map(({ item: { itemId } }) => itemId);
  expect(all.slice(0, first.length)).toEqual(first);
  expect(all.length).toBeGreaterThan(first.length);
  expect(useSearch.getState().best).toBe(best);
  expect(useSearch.getState().waiting).toEqual({});
});

test('without a connection, a search still finds what the phone knows', async () => {
  archive(new TypeError('Network request failed'));
  await runSearch('godan');
  const { status, best, failed } = useSearch.getState();
  expect([status, best?.read?.title, failed.read]).toEqual(['done', 'गोदान', true]);
});

test('a title that says who wrote it is still the same book', () => {
  const all = [
    item('a', 'Emma'),
    item('b', 'Emma, Jane Austen'),
    item('c', 'Emma [microform]'),
    item('d', 'Emma - Jane Austen'),
    { ...item('e', 'Emma by Jane Austen'), creator: null },
  ];
  expect(byBook(all)).toHaveLength(1);
  // These only look like it.
  const others = [
    item('f', 'The Letters of Jane Austen'),
    { ...item('g', 'Mahabharata - Adi Parva'), creator: null },
    { ...item('h', 'Mahabharata - Sabha Parva'), creator: null },
    item('i', 'Emma, Lady Hamilton', 'Hilda Gamlin'),
  ];
  expect(byBook([...all, ...others])).toHaveLength(5);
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
