import { Image } from 'react-native';
import home from '../src/data/home.json';
import { getValue, setValue } from '../src/data/db';
import { itemsById } from '../src/data/library';
import { shelvesOf } from '../src/data/shelves';
import type { HomeSection } from '../src/data/types';
import { inOrder, refreshLists } from '../src/state/home';
import { anyPlace, dateOf, isFirstVisit, turnPages, useTurn, whenNew } from '../src/state/turn';
import { buildSections, makeShuffle } from '../src/data/homepage';
import type { SectionPlan } from '../src/data/types';

const DAY = 24 * 60 * 60 * 1000;
/** Noon, so that an hour more or less is still the same day. */
const start = new Date(2026, 5, 10, 12).getTime();
const kept = () => getValue<{ id: string; ids: string[] }[][]>('homepage', []);
const own = home.sections.map(section => section.id);
const popular = ['archive-books', 'gutenberg-books', 'librivox-recordings', 'librivox-new', 'subjects'];
const idsOf = (lists: { id: string }[][]) => lists.map(list => list.map(section => section.id));

/** Answers for archive.org with this many books of each kind. */
const answer = (count: number) =>
  jest.spyOn(globalThis, 'fetch').mockImplementation(async url => {
    const asked = decodeURIComponent(String(url));
    const kind = asked.includes('mediatype:texts AND') ? 'texts' : 'audio';
    // Beside each list goes the question which of its books aren't for everyone: none.
    const docs = Array.from({ length: asked.includes('collection:no-preview') ? 0 : count }, (_, i) => ({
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

test('whoever just got the app keeps the books they saw first for two hours', () => {
  const { at, seed } = getValue('homepageFirst', { at: 0, seed: 0 });
  expect(Math.abs(Date.now() - at)).toBeLessThan(60_000);
  expect(seed).toBeGreaterThan(0);
  const minute = 60_000;
  expect([0, 119, 120, 60 * 24].map(after => isFirstVisit(at + after * minute))).toEqual([true, true, false, false]);
  // A clock that was set back.
  expect(isFirstVisit(at - minute)).toBe(false);
  const [popularList, ownList] = [[{ id: 'popular' }], [{ id: 'own' }]] as unknown as SectionPlan[][];
  expect(inOrder([popularList, ownList], true)).toEqual([ownList, popularList]);
  expect(inOrder([popularList, ownList], false)).toEqual([popularList, ownList]);
  expect(inOrder([ownList], true)).toEqual([ownList]);
});

test('whoever had the app before has no first two hours', () => {
  const before = getValue('homepageFirst', {});
  setValue('homepageFirst', { at: 0, seed: 0 });
  expect(isFirstVisit(Date.now())).toBe(false);
  setValue('homepageFirst', before);
});

test('an answer with nothing in it changes nothing', async () => {
  answer(0);
  await refreshLists(start);
  expect(idsOf(kept())).toEqual([own]);
  expect(getValue('homepageChecked', 0)).toBe(0);
});

test('the archive’s favourites are asked for every two days, and go first from the next start on', async () => {
  const fetch = answer(2);
  fetch.mockClear();
  await refreshLists(start);
  expect(fetch).toHaveBeenCalledTimes(4);
  expect(idsOf(kept())).toEqual([popular, own]);
  expect(
    kept()[0]
      .map(section => section.ids)
      .slice(0, 4),
  ).toEqual([
    ['texts0', 'texts1'],
    ['texts0', 'texts1'],
    ['audio0', 'audio1'],
    ['audio0', 'audio1'],
  ]);
  expect(itemsById(['texts0', 'audio1']).size).toBe(2);
  expect(Image.prefetch).toHaveBeenCalledWith(expect.stringContaining('texts0'));
  fetch.mockClear();
  await refreshLists(start + 1000);
  expect(fetch).not.toHaveBeenCalled();
});

test('it is asked again two mornings later, even if that is earlier in the day', async () => {
  const fetch = answer(2);
  fetch.mockClear();
  await refreshLists(start + DAY);
  expect(fetch).not.toHaveBeenCalled();
  await refreshLists(start + 2 * DAY - 3 * 60 * 60 * 1000);
  expect(fetch).toHaveBeenCalledTimes(4);
});

test('another version of the app asks again on the same day', async () => {
  const fetch = answer(2);
  const again = getValue('homepageChecked', 0) + 1000;
  fetch.mockClear();
  await refreshLists(again);
  expect(fetch).not.toHaveBeenCalled();
  setValue('homepageVersion', 7);
  await refreshLists(again);
  expect(fetch).toHaveBeenCalledTimes(4);
});

test('a list that does not come stays as it was, and is asked for again', async () => {
  const fetch = answer(3);
  const all = fetch.getMockImplementation()!;
  fetch.mockImplementation(async (url, init) => {
    if (decodeURIComponent(String(url)).includes('collection:gutenberg')) throw new TypeError('Network request failed');
    return all(url, init);
  });
  await refreshLists(start + 4 * DAY);
  const [books, gutenberg] = kept()[0];
  expect([books.ids.length, gutenberg.ids.length]).toEqual([3, 2]);
  expect(getValue('homepageChecked', 0)).toBeLessThan(start + 2 * DAY);
});

test('every turn has other books at the front, though the archive’s list is the same', () => {
  const shelf = (id: string, more = {}): SectionPlan => {
    const ids = Array.from({ length: 100 }, (_, i) => `${id}${i}`);
    return { id, type: 'books', label: '', shuffle: false, ids, ...more };
  };
  const lists = [shelf('a'), shelf('g')];
  const items = new Map(
    lists.flatMap(({ ids }) =>
      ids.map(
        itemId => [itemId, { itemId, title: itemId, creator: null, mediaType: 'texts', coverArt: itemId }] as const,
      ),
    ),
  );
  const frontOn = (turn: number) =>
    shelvesOf([buildSections(lists, items as never, makeShuffle(), turn)], 'read').front.map(item => item.itemId);
  expect(frontOn(0).slice(0, 3)).toEqual(['a0', 'g0', 'a1']);
  for (let turn = 0; turn < 19; turn++) {
    const today = new Set(frontOn(turn));
    expect(today.size).toBe(9);
    expect(frontOn(turn + 1).filter(id => today.has(id))).toEqual([]);
  }
  const latest = buildSections([shelf('n', { newest: true })], items as never, makeShuffle(), 7);
  expect(latest).toEqual(buildSections([shelf('n', { newest: true })], items as never, makeShuffle(), 0));
});

test('the pages turn every day, when the next books are ready', () => {
  const ready = (state: object) => setValue('turn', state);
  ready({ turn: 3, date: dateOf(start), ready: 4 });
  turnPages(start + 1000);
  expect(useTurn.getState().turn).toBe(3);
  turnPages(start + DAY);
  expect(useTurn.getState()).toMatchObject({ turn: 4, date: dateOf(start) + 1 });
  // The covers for the next ones never came, so they wait until they have.
  turnPages(start + 2 * DAY);
  expect(useTurn.getState().turn).toBe(4);
  ready({ ...getValue('turn', {}), ready: 5 });
  turnPages(start + 3 * DAY);
  expect(useTurn.getState()).toMatchObject({ turn: 5, date: dateOf(start) + 3 });
});

test('on a bad connection the next books come after two days, though some covers are missing', async () => {
  answer(30);
  let asked = 0;
  // Every other cover comes.
  jest.mocked(Image.prefetch).mockImplementation(async () => {
    if (asked++ % 2 === 0) throw new Error('timeout');
    return true;
  });
  const day = 100;
  const readyOn = async (days: number) => {
    setValue('turn', { turn: 7, date: dateOf(start) + day, ready: 7 });
    useTurn.setState({ turn: 7 });
    await refreshLists(start + (day + days) * DAY);
    return getValue('turn', { ready: 0 }).ready;
  };
  expect(await readyOn(1)).toBe(7);
  expect(await readyOn(2)).toBe(8);
  jest.mocked(Image.prefetch).mockRejectedValue(new Error('Network request failed'));
  expect(await readyOn(3)).toBe(7);
});

test('not everyone who gets the app begins at the same books', () => {
  const places = new Set(Array.from({ length: 200 }, anyPlace));
  expect(places.size).toBeGreaterThan(10);
  for (const place of places) expect(place >= 0 && place < 20).toBe(true);
  // Whoever had the app before begins where they always did.
  const before = getValue('homepageFirst', {});
  setValue('homepageFirst', { at: 1, seed: 2 });
  expect(whenNew()).toEqual({ at: 1, seed: 2, place: 0 });
  setValue('homepageFirst', before);
  expect(whenNew()).toHaveProperty('place', expect.any(Number));
});

test('without a connection the lists stay, and it is asked for again next time', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Network request failed'));
  jest.mocked(Image.prefetch).mockRejectedValue(new Error('Network request failed'));
  const order = getValue('homepageOrder', 0);
  await refreshLists(start + 9 * DAY);
  fetch.mockClear();
  await refreshLists(start + 9 * DAY + 1000);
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
