import { Image } from 'react-native';
import home from '../src/data/home.json';
import { getValue } from '../src/data/db';
import { itemsById } from '../src/data/library';
import { shelvesOf } from '../src/data/shelves';
import type { HomeSection } from '../src/data/types';
import { refreshLists } from '../src/state/home';

const DAY = 24 * 60 * 60 * 1000;
const start = Date.now();
const kept = () => getValue<{ id: string; ids: string[] }[][]>('homepage', []);
const own = home.sections.map(section => section.id);
const popular = ['archive-books', 'gutenberg-books', 'librivox-recordings', 'subjects'];
const idsOf = (lists: { id: string }[][]) => lists.map(list => list.map(section => section.id));

/** Answers for archive.org with this many books of each kind. */
const answer = (count: number) =>
  jest.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    const kind = String(url).includes('texts') ? 'texts' : 'audio';
    const docs = Array.from({ length: count }, (_, i) => ({
      identifier: `${kind}${i}`,
      title: `${kind} ${i}`,
      mediatype: kind,
    }));
    return { ok: true, status: 200, text: async () => JSON.stringify({ response: { docs } }) } as Response;
  });

beforeEach(() => jest.spyOn(Image, 'prefetch').mockResolvedValue(true));

test('the app starts with its own list', () => {
  expect(idsOf(kept())).toEqual([own]);
});

test('an answer with nothing in it changes nothing', async () => {
  answer(0);
  await refreshLists(start);
  expect(idsOf(kept())).toEqual([own]);
  expect(getValue('homepageChecked', 0)).toBe(0);
});

test('the archive’s favourites are asked for once a day, and go first from the next start on', async () => {
  const fetch = answer(2);
  fetch.mockClear();
  await refreshLists(start);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(idsOf(kept())).toEqual([popular, own]);
  expect(
    kept()[0]
      .map(section => section.ids)
      .slice(0, 3),
  ).toEqual([
    ['texts0', 'texts1'],
    ['texts0', 'texts1'],
    ['audio0', 'audio1'],
  ]);
  expect(itemsById(['texts0', 'audio1']).size).toBe(2);
  expect(Image.prefetch).toHaveBeenCalledWith(expect.stringContaining('texts0'));
  fetch.mockClear();
  await refreshLists(start + 1000);
  expect(fetch).not.toHaveBeenCalled();
});

test('without a connection the lists stay, and it is asked for again next time', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
  jest.mocked(Image.prefetch).mockRejectedValue(new Error('Network request failed'));
  const order = getValue('homepageOrder', 0);
  await refreshLists(start + 2 * DAY);
  fetch.mockClear();
  await refreshLists(start + 2 * DAY + 1000);
  expect(fetch).toHaveBeenCalled();
  expect(idsOf(kept())).toEqual([popular, own]);
  expect(getValue('homepageOrder', 0)).toBe(order);
});

test('a list that arrives later never moves what is already on the page', () => {
  const book = (itemId: string) => ({ itemId, title: itemId, creator: null, mediaType: 'texts', coverArt: itemId });
  const shelf = (ids: string[]) => [
    { type: 'books', id: ids[0], label: '', items: ids.map(book) } as unknown as HomeSection,
  ];
  const first = shelf(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']);
  const before = shelvesOf([first], 'read');
  const after = shelvesOf([first, shelf(['eleven', 'two', 'twelve'])], 'read');
  expect(after.front).toEqual(before.front);
  expect(after.picks.map(item => item.itemId)).toEqual(['ten', 'eleven', 'twelve']);
});
