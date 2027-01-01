import { createElement } from 'react';
import { Image } from 'react-native';
import { act, create } from 'react-test-renderer';
import { getValue, setValue } from '../src/data/db';
import { ownComics, ownHindiBooks, ownManga, showsIn, type Collection } from '../src/data/ours';
import { subjectQuery, WEEKLY } from '../src/data/query';
import type { Item } from '../src/data/types';
import { setPrefs } from '../src/state/prefs';
import { useTurn } from '../src/state/turn';
import { refreshWeek, turnShelves, useOwnShelf } from '../src/state/week';

const DAY = 24 * 60 * 60 * 1000;
/** Noon, so that an hour more or less is still the same day. */
const start = new Date(2026, 5, 10, 12).getTime();

/** What's on a shelf now. */
function on(shelf: Collection): Item[] {
  let items: Item[] = [];
  const Page = () => {
    items = useOwnShelf(shelf);
    return null;
  };
  let page: ReturnType<typeof create>;
  act(() => {
    page = create(createElement(Page));
  });
  act(() => page.unmount());
  return items;
}
beforeEach(() => jest.spyOn(Image, 'prefetch').mockResolvedValue(true));

const idsOn = (shelf: Collection) => on(shelf).map(item => item.itemId);
const own = (shelf: 'radio' | 'hindi') => showsIn(shelf).map(show => show.id);

const doc = (identifier: string, title: string, mediatype: string) => ({
  identifier,
  title,
  mediatype,
  language: 'hin',
});
/** What the archive says of each shelf. An error is a connection that fails. */
function archive(answers: Record<Exclude<Collection, 'comics'>, object[] | Error>, comics: object[] | Error = []) {
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input));
    // Which of them aren't for everyone: none that don't say so in their title.
    if (url.includes('collection:no-preview'))
      return { ok: true, status: 200, text: async () => '{"response":{"docs":[]}}' } as Response;
    asked.push(url);
    const named = url.includes('identifier:');
    const answer =
      url.includes('addeddate') || (named && !url.includes('OTRR'))
        ? comics
        : answers[named ? 'radio' : url.includes('mediatype:texts') ? 'hindiBooks' : 'hindi'];
    if (answer instanceof Error) throw answer;
    // Asked by name, it only says something of those. What's new among the comics has a test of its own.
    const docs = (answer as { identifier: string }[]).filter(
      ({ identifier }) => !url.includes('addeddate') && (!named || url.includes(`"${identifier}"`)),
    );
    return { ok: true, status: 200, text: async () => JSON.stringify({ response: { docs } }) } as Response;
  });
  return asked;
}

const radio = [{ identifier: 'OTRR_Dragnet_Singles' }, { identifier: 'OTRR_Gunsmoke_Singles' }];
const books = [
  doc('yayatihindi', 'ययाति - उपन्यास - हिंदी', 'texts'),
  doc('premchandgabanhindi', 'गबन - उपन्यास - हिंदी', 'texts'),
  doc('GodanByPremchand', 'Godan By Premchand', 'texts'),
  doc('kamuk', 'कामुक कहानियां', 'texts'),
];

/** Thirty names at a time for radio and comics, two questions for what's new in comics, and one for each Hindi shelf. */
const QUESTIONS = Math.ceil(showsIn('radio').length / 30) + Math.ceil(ownComics().length / 30) + 2 + 2;

test('without having asked, the shelves are whole', () => {
  expect(idsOn('radio')).toEqual(own('radio'));
  expect(idsOn('hindi').sort()).toEqual(own('hindi').sort());
  expect(on('hindiBooks')).toEqual(ownHindiBooks());
  // Hindi ones, English ones and manga take turns.
  const [hindi, english, manga] = [ownComics('hin'), ownComics('eng'), ownManga()];
  expect(on('comics').slice(0, 6)).toEqual([hindi[0], english[0], manga[0], hindi[1], english[1], manga[1]]);
  expect(on('comics')).toHaveLength(ownComics().length);
});

test('an answer goes on the shelves when nobody is looking, and what the app has stays behind it', async () => {
  const asked = archive({ radio, hindi: [doc('vikrant', 'Detective Vikrant', 'audio')], hindiBooks: books }, [
    { identifier: 'tintin_201806' },
    { identifier: 'chacha-chaudhary' },
  ]);
  await refreshWeek(start);
  expect(asked).toHaveLength(QUESTIONS);
  expect(asked.every(url => url.includes('sort[]=week desc&sort[]=downloads desc'))).toBe(true);
  expect(idsOn('radio')).toEqual(own('radio'));

  turnShelves();
  expect(idsOn('radio').slice(0, 2)).toEqual(['OTRR_Dragnet_Singles', 'OTRR_Gunsmoke_Singles']);
  expect(idsOn('radio').sort()).toEqual(own('radio').sort());
  // The new recording comes second, after one of the app's own pages.
  expect(idsOn('hindi')[1]).toBe('vikrant');
  expect(idsOn('hindi')).toHaveLength(own('hindi').length + 1);

  // What's opened most comes first in each language.
  expect(idsOn('comics').slice(0, 2)).toEqual(['chacha-chaudhary', 'tintin_201806']);

  const shelf = on('hindiBooks');
  expect(shelf.slice(0, 3).map(item => item.title)).toEqual(['ययाति', 'गबन', 'गोदान']);
  // The app has a copy of it too, under a name with a dot more.
  expect(shelf.map(item => item.itemId)).not.toContain('premchand-gaban');
  expect(shelf.length).toBeGreaterThan(90);
});

test('whoever just got the app keeps the shelves that came with it for two hours', () => {
  const later = idsOn('radio');
  setValue('homepageFirst', { at: Date.now(), seed: 1 });
  turnShelves();
  expect(idsOn('radio')).toEqual(own('radio'));
  setValue('homepageFirst', { at: Date.now() - 121 * 60_000, seed: 1 });
  turnShelves();
  expect(idsOn('radio')).toEqual(later);
});

test('it is asked every two days', async () => {
  const asked = archive({ radio, hindi: [], hindiBooks: books }, [{ identifier: 'billoo' }]);
  await refreshWeek(start + DAY);
  expect(asked).toHaveLength(0);
  await refreshWeek(start + 2 * DAY);
  expect(asked).toHaveLength(QUESTIONS);
  // The one that got no answer is asked for again, and keeps what it had.
  await refreshWeek(start + 2 * DAY + 1000);
  expect(asked).toHaveLength(QUESTIONS + 1);
  expect(getValue<Record<string, { ids: string[] }>>('week', {}).hindi.ids).toEqual(['vikrant']);
});

test('without a connection everything stays, and it is asked for again next time', async () => {
  const none = new TypeError('Network request failed');
  const before = getValue('week', {});
  const asked = archive({ radio: none, hindi: none, hindiBooks: none }, none);
  await refreshWeek(start + 5 * DAY);
  expect(getValue('week', {})).toEqual(before);
  asked.length = 0;
  await refreshWeek(start + 5 * DAY + 1000);
  expect(asked.length).toBeGreaterThanOrEqual(3);
});

test('each time the shelves begin further on, and nothing falls off them', () => {
  for (const shelf of ['radio', 'hindi', 'hindiBooks', 'comics'] as const) {
    useTurn.setState({ turn: 0 });
    const monday = idsOn(shelf);
    useTurn.setState({ turn: 1 });
    const tuesday = idsOn(shelf);
    const inSight = shelf === 'hindi' ? 1 : 3;
    for (const id of tuesday.slice(0, inSight)) expect(monday.slice(0, inSight)).not.toContain(id);
    expect([...tuesday].sort()).toEqual([...monday].sort());
  }
  useTurn.setState({ turn: 0 });
});

test('titles for adults are there, unless someone has chosen to hide them', () => {
  expect(idsOn('hindiBooks')).toContain('kamuk');
  setPrefs({ hideAdult: true });
  expect(idsOn('hindiBooks')).not.toContain('kamuk');
  setPrefs({ hideAdult: false });
});

test('children’s books are never asked for', () => {
  for (const query of [WEEKLY.hindi, WEEKLY.hindiBooks, subjectQuery('hindi', 'texts')]) {
    expect(query).toMatch(/NOT title:\(children OR/);
    expect(query).toContain('बालसाहित्य');
    expect(query.split('(').length).toBe(query.split(')').length);
  }
});
