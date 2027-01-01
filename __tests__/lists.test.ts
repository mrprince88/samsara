import { createElement } from 'react';
import { act, create } from 'react-test-renderer';
import { findCopies } from '../src/data/copies';
import { getValue, setValue, write } from '../src/data/db';
import { HttpError } from '../src/data/http';
import {
  booksToLookFor,
  bySection,
  copiesOf,
  countEntries,
  entriesOf,
  fetchLists,
  findEntries,
  getEntry,
  keepCopies,
  listsOf,
  setKept,
  useFaces,
  type EntryKind,
} from '../src/data/lists';
import { lookForCopies, refreshLists, useLists, whyNot } from '../src/state/lists';

jest.mock('../src/data/copies', () => ({
  ...jest.requireActual('../src/data/copies'),
  findCopies: jest.fn(async () => new Map()),
}));

const DAY = 24 * 60 * 60 * 1000;
const book = (id: string, title: string, by: string, more: object = {}) => ({
  id,
  kind: 'book',
  title,
  by,
  sections: [['Novels', 'Russian', 0]],
  ...more,
});

const SENT = [
  book('b1', 'Crime and Punishment', 'Fyodor Dostoevsky', {
    score: 4.3,
    pages: 545,
    coverUrl: 'http://covers.example/b1.jpg',
    colour: '#aa3311',
    links: [
      ['Goodreads', 'https://books.example/b1'],
      ['Notes', 'obsidian://open?vault=notes'],
    ],
  }),
  book('b2', 'Dead Souls', 'Nikolai Gogol'),
  book('b3', 'Middlemarch', 'George Eliot', { sections: [['Novels', 'English', 1]] }),
  // It stands on two lists.
  book('b4', 'Walden', 'Henry David Thoreau', {
    sections: [
      ['Novels', 'English', 1],
      ['Essays and Life', 'Nature', 0],
    ],
  }),
  { id: 'f1', kind: 'film', title: 'Nosferatu', year: 1922, sections: [['Films', 'Horror', 0]], actors: 'Max Schreck' },
  { id: 'f2', kind: 'film', title: 'Metropolis', year: 1927, sections: [['Films', 'Science Fiction', 1]] },
];

/** What the server does with each question. Returns what it was asked. */
function server(answer: { status: number; body?: unknown; tag?: string } | Error) {
  const asked: { url: string; headers: Record<string, string> }[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    asked.push({ url: String(url), headers: (options?.headers ?? {}) as Record<string, string> });
    if (answer instanceof Error) throw answer;
    const { status, body, tag } = answer;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: new Map(tag ? [['etag', tag]] : []),
      text: async () => (body === undefined ? '' : JSON.stringify(body)),
    } as unknown as Response;
  });
  return asked;
}

/** As on a phone that never heard of them. */
beforeEach(() => {
  for (const table of ['entries', 'entry_places', 'entry_marks', 'entry_copies']) write(table, `DELETE FROM ${table}`);
  setValue('listsTag', null);
  setValue('listsFetched', -1);
  setValue('listsNone', false);
  useLists.setState({ where: 'coming', trouble: null });
  server({ status: 200, body: SENT, tag: '"one"' });
});
afterEach(() => jest.restoreAllMocks());

describe('getting the lists', () => {
  test('asks for them without any key, and keeps what comes', async () => {
    const asked = server({ status: 200, body: SENT, tag: '"one"' });
    expect(await fetchLists()).toBe(true);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toMatch(/\/lists$/);
    expect(asked[0].headers).toEqual({});
    expect(countEntries()).toBe(6);
    expect(getEntry('b1')).toMatchObject({
      title: 'Crime and Punishment',
      creator: 'Fyodor Dostoevsky',
      cover: 'https://covers.example/b1.jpg',
      colour: '#aa3311',
      list: 'Novels',
      section: 'Russian',
      // Only what a browser opens.
      links: [{ name: 'Goodreads', url: 'https://books.example/b1' }],
      kept: false,
      free: false,
      aloud: false,
    });
  });

  test('nothing is written when nothing has changed', async () => {
    await fetchLists();
    const asked = server({ status: 304 });
    expect(await fetchLists()).toBe(false);
    expect(asked[0].headers['If-None-Match']).toBe('"one"');
    expect(countEntries()).toBe(6);
  });

  test('a phone without entries asks for all of them, whatever it remembers', async () => {
    setValue('listsTag', '"one"');
    const asked = server({ status: 200, body: SENT, tag: '"one"' });
    await fetchLists();
    expect(asked[0].headers['If-None-Match']).toBeUndefined();
  });

  test('what left the lists leaves the phone, and bookmarks stay', async () => {
    await fetchLists();
    setKept('b1', true);
    setKept('b2', true);
    server({ status: 200, body: SENT.slice(1), tag: '"two"' });
    await fetchLists();
    expect(getEntry('b1')).toBeNull();
    expect(getEntry('b2')?.kept).toBe(true);
    server({ status: 200, body: SENT, tag: '"three"' });
    await fetchLists();
    expect(getEntry('b1')?.kept).toBe(true);
  });

  test('empty or broken lists change nothing', async () => {
    await fetchLists();
    server({ status: 200, body: [], tag: '"two"' });
    await expect(fetchLists()).rejects.toThrow();
    server({ status: 200, body: [{ id: 'x' }, { id: 'y', kind: 'game', title: 'Chess', sections: [['A', 'B', 0]] }] });
    await expect(fetchLists()).rejects.toThrow();
    server({ status: 502 });
    await expect(fetchLists()).rejects.toThrow();
    expect(countEntries()).toBe(6);
  });
});

test('a manga has nothing on it that is about the series made of it', async () => {
  const manga = { id: 'm1', kind: 'manga', title: 'Planets', by: 'Someone', sections: [['Comics', 'Manga', 0]] };
  const links = ['IMDb', 'AniList', 'AniList manga'].map(name => [name, `https://planets.example/${name.length}`]);
  server({ status: 200, body: [{ ...manga, year: 2017, score: 5.8, episodes: 12, actors: 'An actor', links }] });
  await fetchLists();
  expect(getEntry('m1')).toMatchObject({ creator: 'Someone', year: null, score: null, episodes: null, actors: null });
  expect(getEntry('m1')?.links).toEqual([{ name: 'AniList', url: 'https://planets.example/13' }]);
});

describe('keeping them up to date', () => {
  test('a phone without them says why they did not come, and asks again', async () => {
    const after = async (answer: Parameters<typeof server>[0]) => {
      server(answer);
      await refreshLists().catch(() => {});
      return useLists.getState();
    };
    expect(await after(new TypeError('Network request failed'))).toEqual({
      where: 'coming',
      trouble: expect.stringMatching(/connection/),
    });
    expect(await after({ status: 502 })).toEqual({ where: 'coming', trouble: expect.stringMatching(/trouble/) });
    // The server has none, which the app remembers, so that no page waits for them.
    expect(await after({ status: 404 })).toEqual({ where: 'none', trouble: null });
    expect(getValue('listsNone', false)).toBe(true);
    expect(await after({ status: 200, body: SENT })).toEqual({ where: 'here', trouble: null });
    expect(getValue('listsNone', true)).toBe(false);
  });

  test('whoever has them goes on seeing them', async () => {
    await refreshLists();
    for (const status of [404, 502]) {
      server({ status });
      await expect(refreshLists(Date.now() + DAY)).rejects.toThrow();
      expect(useLists.getState()).toEqual({ where: 'here', trouble: null });
      expect(countEntries()).toBe(6);
    }
  });

  test('they are asked for once a day', async () => {
    const now = Date.now();
    await refreshLists(now);
    const asked = server({ status: 304 });
    await refreshLists(now);
    expect(asked).toHaveLength(0);
    await refreshLists(now + DAY);
    await refreshLists(now + DAY);
    expect(asked.map(({ url }) => url)).toEqual([expect.stringMatching(/\/lists$/)]);
  });

  test('two that ask at the same time get one answer', async () => {
    const asked = server({ status: 200, body: SENT });
    await Promise.all([refreshLists(), refreshLists()]);
    expect(asked).toHaveLength(1);
  });

  test('every failure is said in words', () => {
    expect(whyNot(new TypeError('Network request failed'))).toMatch(/connection/);
    expect(whyNot(new HttpError(404, ''))).toMatch(/no curated lists/);
    expect(whyNot(new HttpError(500, ''))).toMatch(/trouble/);
  });
});

describe('what the phone has', () => {
  beforeEach(() => fetchLists());
  const titles = (entries: readonly { title: string }[]) => entries.map(({ title }) => title);

  test('sections stay in the order they were written in', () => {
    const novels = entriesOf(['book']).filter(({ list }) => list === 'Novels');
    expect(bySection(novels).map(({ name, entries }) => [name, titles(entries)])).toEqual([
      ['Russian', ['Crime and Punishment', 'Dead Souls']],
      ['English', ['Middlemarch']],
    ]);
  });

  test('a list shows the covers of those it begins with', () => {
    const withCovers = entriesOf(['film']).map(film => ({ ...film, cover: 'https://covers.example/f.jpg' }));
    const [films] = listsOf(withCovers);
    expect(films).toMatchObject({ name: 'Films', kind: 'film', count: 2 });
    expect(titles(films.front)).toEqual(['Nosferatu', 'Metropolis']);
  });

  test('a bookmark can be taken back', () => {
    setKept('b1', true);
    expect(getEntry('b1')?.kept).toBe(true);
    setKept('b1', false);
    expect(getEntry('b1')?.kept).toBe(false);
  });

  test('searching finds every word, in any order, in titles first', () => {
    expect(titles(findEntries('punishment CRIME'))).toEqual(['Crime and Punishment']);
    expect(titles(findEntries('dostoévsky'))).toEqual(['Crime and Punishment']);
    expect(titles(findEntries('schreck'))).toEqual(['Nosferatu']);
    expect(titles(findEntries('crime peace'))).toEqual([]);
    expect(titles(findEntries(' … '))).toEqual([]);
  });

  test('an entry on two lists is found once', () => {
    expect(titles(findEntries('walden'))).toEqual(['Walden']);
  });

  test('a book is looked for once, and again after a month if it was not there', async () => {
    const now = Date.now();
    const left = (at: number) => titles(booksToLookFor(at)).sort();
    expect(left(now)).toEqual(['Crime and Punishment', 'Dead Souls', 'Middlemarch', 'Walden']);
    await keepCopies(
      new Map([
        ['b1', { read: 'crime', listen: 'crime_librivox' }],
        ['b2', { read: null, listen: null }],
        ['b3', { read: 'middlemarch', listen: null }],
        ['b4', { read: 'walden', listen: 'walden_librivox' }],
      ]),
      now,
    );
    expect(left(now + DAY)).toEqual([]);
    expect(left(now + 31 * DAY)).toEqual(['Dead Souls', 'Middlemarch']);
    expect(getEntry('b1')).toMatchObject({ free: true, aloud: true });
    expect(getEntry('b3')).toMatchObject({ free: true, aloud: false });
    expect(copiesOf('b2')).toEqual({ read: null, listen: null });
  });
});

describe('free copies', () => {
  const { findCopies: look } = jest.requireActual<typeof import('../src/data/copies')>('../src/data/copies');
  const copies = (docs: object[]) =>
    server({
      status: 200,
      body: { response: { numFound: docs.length, docs: docs.map(doc => ({ mediatype: 'texts', ...doc })) } },
    });
  const wanted = (title: string, creator: string | null, kind: EntryKind = 'book') =>
    look([{ id: 'x', kind, title, creator }]).then(found => found.get('x'));

  test('both the title and the author have to be the same', async () => {
    copies([
      { identifier: 'deadsouls_other', title: 'Dead Souls', creator: 'Ian Rankin', downloads: 900 },
      { identifier: 'overcoat', title: 'The Overcoat', creator: 'Gogol, Nikolai', downloads: 800 },
      { identifier: 'deadsouls', title: 'Dead Souls: A Poem', creator: 'Gogol, Nikolai', downloads: 7 },
      { identifier: 'deadsouls_librivox', title: 'Dead Souls', creator: 'Nikolai Gogol', mediatype: 'audio' },
    ]);
    expect(await wanted('Dead Souls', 'Nikolai Gogol')).toEqual({ read: 'deadsouls', listen: 'deadsouls_librivox' });
  });

  test('a whole book comes before a volume, and the book itself before one about it', async () => {
    const creator = 'Dumas, Alexandre';
    copies([
      { identifier: 'countofmontecris01duma', title: 'The Count of Monte Cristo', creator, downloads: 900 },
      { identifier: 'monte-notes', title: 'The Count of Monte Cristo: study guide', creator, downloads: 800 },
      { identifier: 'monte-sel', title: 'The Count of Monte Cristo (selections)', creator, downloads: 700 },
      { identifier: 'monte-two', title: 'The Count of Monte Cristo: The Return', creator, downloads: 600 },
      { identifier: 'monte', title: 'The Count of Monte Cristo', creator, downloads: 5 },
    ]);
    expect((await wanted('The Count of Monte Cristo', 'Alexandre Dumas'))?.read).toBe('monte');
  });

  test('a comic is found by its name, as few say who made them', async () => {
    copies([
      { identifier: 'film', title: 'Captain Nobody: Year Zero (unproduced screenplay)', downloads: 900 },
      { identifier: 'german', title: 'Captain Nobody: Year Zero', language: 'ger', downloads: 800 },
      { identifier: 'italian', title: 'Captain Nobody - Year Zero e Altre Storie', downloads: 700 },
      { identifier: 'volume', title: 'Captain Nobody Vol. 1: Year Zero', downloads: 600 },
      { identifier: 'other', title: 'Captain Nobody: Year Zero', creator: 'Jane Roe', downloads: 500 },
      { identifier: 'comic', title: 'Captain Nobody: Year Zero (1941) (digital)', downloads: 5 },
    ]);
    expect(await wanted('Captain Nobody: Year Zero', 'John Doe', 'comic')).toEqual({ read: 'comic', listen: null });
  });

  test('a comic with a title of one word has to say that it is one, or who made it', async () => {
    copies([
      { identifier: 'history', title: 'Nobody', creator: 'Ann Other', downloads: 900 },
      { identifier: 'manga', title: 'MANGA: Nobody!', downloads: 20 },
    ]);
    expect((await wanted('Nobody!', null, 'manga'))?.read).toBe('manga');
    copies([
      { identifier: 'history', title: 'Nobody', creator: 'Ann Other', downloads: 900 },
      { identifier: 'comic', title: 'Nobody', creator: 'John Doe', downloads: 2 },
    ]);
    expect((await wanted('Nobody', 'John Doe', 'comic'))?.read).toBe('comic');
  });

  test('what was not found is known to be missing', async () => {
    copies([]);
    expect(await wanted('Middlemarch', 'George Eliot')).toEqual({ read: null, listen: null });
  });

  test('all books are looked for, a few at a time', async () => {
    jest.useFakeTimers();
    const mocked = jest.mocked(findCopies).mockClear();
    await lookForCopies();
    expect(mocked).not.toHaveBeenCalled();
    await refreshLists();
    const done = lookForCopies();
    await jest.runAllTimersAsync();
    await done;
    expect(mocked.mock.calls.flatMap(([books]) => books.map(({ id }) => id)).sort()).toEqual(['b1', 'b2', 'b3', 'b4']);
    jest.useRealTimers();
  });
});

test('the best of each kind stand for it, and sooner those with a picture', async () => {
  const film = (id: string, score: number, coverUrl?: string) => ({
    id,
    kind: 'film',
    title: id,
    score,
    coverUrl,
    sections: [['Films', 'Drama', 0]],
  });
  const picture = 'https://covers.example/x.jpg';
  server({
    status: 200,
    body: [film('good', 7, picture), film('better', 8, picture), film('best', 9), film('poor', 3, picture)],
  });
  await fetchLists();
  let faces: ReturnType<typeof useFaces> = {};
  const Probe = () => {
    faces = useFaces();
    return null;
  };
  act(() => {
    create(createElement(Probe));
  });
  expect(faces.film?.map(({ id }) => id)).toEqual(['better', 'good']);
  expect(faces.talk).toBeUndefined();
});
