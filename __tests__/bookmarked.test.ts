import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { write } from '../src/data/db';
import { addLoved, clearLoved } from '../src/data/library';
import { fetchLists, setKept } from '../src/data/lists';
import { saveArticle } from '../src/data/articles';
import type { Item } from '../src/data/types';
import type { HomePart } from '../src/nav/types';
import { partOfItem, useBookmarked, type Bookmarked } from '../src/state/bookmarked';

const item = (itemId: string, more: Partial<Item> = {}): Item => ({
  itemId,
  title: itemId,
  creator: null,
  mediaType: 'texts',
  coverArt: '',
  ...more,
});

function bookmarked(part?: HomePart): string[] {
  let last: Bookmarked[] = [];
  const Probe = () => {
    last = useBookmarked(part);
    return null;
  };
  let page: ReactTestRenderer;
  act(() => {
    page = create(createElement(Probe));
  });
  act(() => page.unmount());
  return last.map(({ id }) => id);
}

test('what belongs to the archive is sorted into the parts of the app', () => {
  expect(partOfItem(item('a-novel'))).toBe('Books');
  expect(partOfItem(item('x', { title: 'Batman Comics 12' }))).toBe('Comics');
  expect(partOfItem(item('a-recording', { mediaType: 'audio' }))).toBe('Audiobooks');
});

test('everything is together, the newest first, and each part has its own', async () => {
  const entry = (id: string, kind: string) => ({ id, kind, title: id, sections: [['A list', 'A part', 0]] });
  const sent = [entry('novel', 'book'), entry('film', 'film'), entry('talk', 'talk'), entry('manga', 'manga')];
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => sent,
    text: async () => JSON.stringify(sent),
  } as Response);
  await fetchLists();
  write(
    'articles',
    `INSERT INTO articles (id, title, about, link, subject, source, at, plain)
      VALUES ('essay', 'E', '', 'https://a.example', 'History', 'A', 1, 'e')`,
  );

  clearLoved();
  setKept('film', true, 1000);
  saveArticle('essay', true, 3000);
  setKept('novel', true, 2000);
  setKept('manga', true, 500);
  addLoved(item('archive-book'));

  expect(bookmarked()).toEqual(['archive-book', 'essay', 'novel', 'film', 'manga']);
  expect(bookmarked('Books')).toEqual(['archive-book', 'novel']);
  expect(bookmarked('Comics')).toEqual(['manga']);
  expect(bookmarked('Articles')).toEqual(['essay']);
  expect(bookmarked('Films')).toEqual(['film']);
  expect(bookmarked('Talks')).toEqual([]);

  setKept('film', false);
  saveArticle('essay', false);
  expect(bookmarked()).toEqual(['archive-book', 'novel', 'manga']);
});
