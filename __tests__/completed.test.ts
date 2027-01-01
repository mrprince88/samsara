import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { allArticles, articleAfter, fetchArticles, keepPart } from '../src/data/articles';
import {
  entriesLeft,
  isCompleted,
  isDoneEntry,
  isDoneItem,
  NOTHING_DONE,
  setCompleted,
  whatsDone,
} from '../src/data/completed';
import { getValue, write } from '../src/data/db';
import { entriesOf, fetchLists, getEntry, setKept, type EntryKind } from '../src/data/lists';
import { shelvesOf } from '../src/data/shelves';
import type { HomeSection, Item } from '../src/data/types';
import type { Bookmarked } from '../src/state/bookmarked';
import { useCompleted } from '../src/state/completed';
import { ONLY_BOOKS } from '../src/state/lists';
import { pickAnother } from '../src/state/picks';

const item = (itemId: string, title = itemId, creator: string | null = null, mediaType = 'texts'): Item => ({
  itemId,
  title,
  creator,
  mediaType,
  coverArt: '',
});

const entry = (id: string, kind: EntryKind, title = id, creator: string | null = null) => ({
  id,
  kind,
  title,
  creator,
  sections: [['A list', 'A part', 0]],
});

async function putOnLists(entries: ReturnType<typeof entry>[]) {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => entries,
    text: async () => JSON.stringify(entries),
  } as Response);
  await fetchLists();
}

const article = (id: string, subject = 'History', at = 1) =>
  write(
    'articles',
    `INSERT OR REPLACE INTO articles (id, title, about, link, subject, source, at, plain)
      VALUES (?, ?, '', 'https://a.example', ?, 'A', ?, 'e')`,
    [id, id, subject, at],
  );

function completed(): string[] {
  let last: Bookmarked[] = [];
  const Probe = () => {
    last = useCompleted();
    return null;
  };
  let page: ReactTestRenderer;
  act(() => {
    page = create(createElement(Probe));
  });
  act(() => page.unmount());
  return last.map(({ id, part }) => `${part}/${id}`);
}

beforeEach(() => {
  for (const table of ['completed', 'entry_copies', 'articles', 'article_marks', 'article_texts'])
    write(table, `DELETE FROM ${table}`);
});

test('something is completed until that is taken back, whether or not it has a bookmark', async () => {
  await putOnLists([entry('film', 'film')]);
  expect(isCompleted('film')).toBe(false);
  setKept('film', true);
  setCompleted('film', true);
  expect(isCompleted('film')).toBe(true);
  expect(getEntry('film')?.kept).toBe(true);
  setCompleted('film', false);
  expect(isCompleted('film')).toBe(false);
  expect(whatsDone()).toBe(NOTHING_DONE);
});

test('all of it is on one page, the newest first, each with its part of the app', async () => {
  await putOnLists([entry('film', 'film'), entry('manga', 'manga')]);
  article('news');
  setCompleted('film', true, null, 1);
  setCompleted('a-book', true, item('a-book'), 2);
  setCompleted('news', true, null, 3);
  setCompleted('a-recording', true, item('a-recording', 'R', null, 'audio'), 4);
  setCompleted('manga', true, null, 5);
  setCompleted('gone-from-everywhere', true, null, 6);
  expect(completed()).toEqual([
    'Comics/manga',
    'Audiobooks/a-recording',
    'Articles/news',
    'Books/a-book',
    'Films/film',
  ]);
});

test('a book is done in every edition, but not one of the same name by someone else', () => {
  setCompleted('emma-1', true, item('emma-1', 'Emma', 'Jane Austen'));
  const done = whatsDone();
  expect(isDoneItem(done, item('emma-1', 'Emma', 'Jane Austen'))).toBe(true);
  expect(isDoneItem(done, item('emma-2', 'Emma', 'Jane Austen'))).toBe(true);
  expect(isDoneItem(done, item('emma-read', 'Emma', 'Jane Austen', 'audio'))).toBe(true);
  expect(isDoneItem(done, item('emma-3', 'Emma', null))).toBe(true);
  expect(isDoneItem(done, item('emma-4', 'Emma', 'Someone Else'))).toBe(false);
  expect(isDoneItem(done, item('persuasion', 'Persuasion', 'Jane Austen'))).toBe(false);
});

test('a book on the lists and its copies at the archive count as one', async () => {
  await putOnLists([entry('b1', 'book', 'A Book', 'Ann Bee'), entry('b2', 'book', 'Another', 'Cee Dee')]);
  write('entry_copies', "INSERT INTO entry_copies VALUES ('b1', 'copy-read', 'copy-heard', 1)");
  setCompleted('b1', true);
  expect(isDoneItem(whatsDone(), item('copy-read', 'With a longer name'))).toBe(true);
  expect(isDoneItem(whatsDone(), item('copy-heard', 'With a longer name'))).toBe(true);
  setCompleted('b1', false);
  setCompleted('copy-heard', true, item('copy-heard', 'With a longer name', null, 'audio'));
  expect(isDoneEntry(whatsDone(), getEntry('b1')!)).toBe(true);
  expect(isDoneEntry(whatsDone(), getEntry('b2')!)).toBe(false);
});

test('a film and a book of the same name are two things', async () => {
  await putOnLists([entry('film', 'film', 'Emma'), entry('book', 'book', 'Emma')]);
  setCompleted('film', true);
  expect(isDoneEntry(whatsDone(), getEntry('book')!)).toBe(false);
  expect(isDoneItem(whatsDone(), item('emma', 'Emma'))).toBe(false);
});

test('what is left to pick from is without it, unless there is nothing else', async () => {
  await putOnLists([entry('one', 'book'), entry('two', 'book')]);
  setCompleted('one', true);
  expect(entriesLeft(whatsDone(), entriesOf(ONLY_BOOKS)).map(({ id }) => id)).toEqual(['two']);
  setCompleted('two', true);
  expect(entriesLeft(whatsDone(), entriesOf(ONLY_BOOKS)).map(({ id }) => id)).toEqual(['one', 'two']);
});

test('the front of a home closes up, and everything else keeps its order', () => {
  const items = Array.from({ length: 12 }, (_, i) => item(`n${i}`));
  const sections: HomeSection[] = [{ type: 'books', key: 'k', items }];
  setCompleted('n1', true, items[1]);
  const { front, picks } = shelvesOf([sections], 'read', whatsDone());
  expect(front.map(({ itemId }) => itemId)).toEqual(['n0', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9']);
  expect(picks.map(({ itemId }) => itemId)).toEqual(['n10', 'n11']);
});

test('an article that is completed is passed over, as one that was read is', () => {
  ['a', 'b', 'c', 'd'].forEach(id => article(id));
  setCompleted('b', true);
  keepPart('c', 1);
  expect(articleAfter('a', ['a', 'b', 'c', 'd'])?.id).toBe('d');
});

/** A page of the list of articles, as the server sends it. */
const sendArticles = (ids: string[]) =>
  jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const page = {
      items: ids.map(id => ({
        id,
        title: id,
        description: '',
        link: `https://a.example/${id}`,
        category: 'History',
        source: { name: 'A' },
        publishedAt: '2026-12-30T00:00:00.000Z',
        imageUrl: null,
      })),
      total: ids.length,
    };
    return {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => page,
      text: async () => JSON.stringify(page),
    } as Response;
  });

test('an article that is completed stays on the phone when the list moves on', async () => {
  article('done');
  article('old');
  setCompleted('done', true);
  sendArticles(['new']);
  await fetchArticles([]);
  expect(
    allArticles()
      .map(({ id }) => id)
      .sort(),
  ).toEqual(['done', 'new']);
});

test('nothing completed is picked for the day, and an essay that was read isn’t either', async () => {
  const covered = (id: string, kind: EntryKind) => ({ ...entry(id, kind), coverUrl: 'https://a.example/cover.jpg' });
  await putOnLists([
    covered('film-1', 'film'),
    covered('film-2', 'film'),
    covered('film-3', 'film'),
    covered('essay-1', 'essay'),
    covered('essay-2', 'essay'),
    covered('essay-3', 'essay'),
  ]);
  setCompleted('film-1', true);
  setCompleted('essay-1', true);
  keepPart('essay-2', 1);
  const seen = new Set<string | undefined>();
  for (let i = 0; i < 40; i++) {
    pickAnother('film');
    pickAnother('essay');
    const { ids } = getValue<{ ids: Record<string, string> }>('picks', { ids: {} });
    seen.add(ids.film).add(ids.essay);
  }
  expect([...seen].sort()).toEqual(['essay-3', 'film-2', 'film-3']);
});
