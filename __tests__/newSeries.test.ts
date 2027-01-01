import { getDetail } from '../src/data/library';
import { fetchNewSeries, isNewInHindi, newSeriesAmong } from '../src/data/newSeries';
import { isKnownManga } from '../src/data/knownManga';
import { orderOfWeek } from '../src/data/archive';
import { newSeriesQuery } from '../src/data/query';

const doc = (identifier: string, title: string, downloads: number, language = 'eng') => ({
  ...{ identifier, title, downloads, language, mediatype: 'texts', files_count: 90 },
});
const upload = (identifier: string, sets: number, metadata = {}) => ({
  server: 'ia1.us.archive.org',
  dir: `/1/items/${identifier}`,
  metadata: { identifier, title: identifier, mediatype: 'texts', collection: ['comics'], ...metadata },
  files: Array.from({ length: sets }, (_, i) => ({ name: `Part ${i + 1}_jp2.zip`, size: '9' })),
});

/** What the archive has: series by the question they answer, and what's in each. */
function archive(comics: object[], manga: object[], uploads: Record<string, object | Error>) {
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input));
    // Which of them aren't for everyone: none.
    const aside = url.includes('collection:no-preview');
    if (!aside) asked.push(url);
    const id = /metadata\/(.+)$/.exec(url)?.[1];
    const series = url.includes('title:manga') ? manga : comics;
    const answer = id ? uploads[id] : { response: { docs: aside ? [] : series } };
    if (answer instanceof Error) throw answer;
    return { ok: true, status: 200, text: async () => JSON.stringify(answer) } as Response;
  });
  return asked;
}

test('new series are opened once, and only those that hold up join the shelf', async () => {
  const comics = [
    doc('magik', 'Magik', 900),
    doc('naya', 'Naya Nayak', 500, 'hin'),
    doc('two', 'Only Two', 400),
    doc('slow', 'No Answer', 300),
    doc('pinups', 'Pin-Up Parade', 200),
    doc('tintin-again', 'The Adventures of Tintin (Digital)', 100),
  ];
  const manga = [
    doc('splatoon', 'Splatoon Manga', 700),
    doc('akira-again', 'Akira (Coloured version)', 650),
    doc('unknown', 'Something Nobody Knows', 600),
  ];
  const uploads = {
    ...{ magik: upload('magik', 12), naya: upload('naya', 6), two: upload('two', 2) },
    ...{
      slow: new Error('timeout'),
      splatoon: upload('splatoon', 17, { collection: ['opensource'], subject: 'Manga' }),
    },
  };
  let asked = archive(comics, manga, uploads);
  const ids = await fetchNewSeries();
  expect(ids).toEqual(['magik', 'splatoon', 'naya']);
  const opened = asked.filter(url => url.includes('/metadata/')).map(url => url.split('/').pop());
  // One that doesn't answer is tried again at once.
  expect([...new Set(opened)]).toEqual(['magik', 'splatoon', 'naya', 'two', 'slow']);

  expect(newSeriesAmong(ids).map(({ title, issues, part }) => [title, issues, part])).toEqual([
    ['Magik', 12, undefined],
    ['Splatoon Manga', 17, 'volume'],
    ['Naya Nayak', 6, undefined],
  ]);
  expect(ids.map(isNewInHindi)).toEqual([false, false, true]);
  expect(isNewInHindi('unknown')).toBeUndefined();
  // Its page is there as soon as it's opened.
  expect(getDetail('magik')?.inside).toHaveLength(12);

  asked = archive(comics, manga, { ...uploads, slow: upload('slow', 9) });
  expect(await fetchNewSeries()).toEqual(['magik', 'splatoon', 'naya', 'slow']);
  expect(asked.filter(url => url.includes('/metadata/'))).toHaveLength(1);
});

test('without an answer nothing is said about new series', async () => {
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  await expect(fetchNewSeries()).rejects.toThrow();
});

test('manga joins by its name, and only the series itself', () => {
  for (const title of ['One Piece v01-100', 'Komi Can’t Communicate', "Komi Can't Communicate", 'Dr. Stone', 'NARUTO'])
    expect([title, isKnownManga(title)]).toEqual([title, true]);
  for (const title of [
    ...['One Piece Doujin', 'Naruto novels', 'Haikyu Fan Comic', 'One Piece en español', 'Bleach raws'],
    ...['Boy’s Abyss', 'My Naruto', 'Magical Girl', 'Orangery'],
  ])
    expect([title, isKnownManga(title)]).toEqual([title, false]);
});

test('no question is too long for the archive', async () => {
  for (const query of Object.values(newSeriesQuery())) expect(encodeURIComponent(query).length).toBeLessThan(2500);
  const ids = Array.from({ length: 137 }, (_, i) => `a-name-as-long-as-they-mostly-are-${i}`);
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    asked.push(String(input));
    const docs = ids
      .filter(id => decodeURIComponent(String(input)).includes(`"${id}"`))
      .map(identifier => ({ identifier, week: Number(identifier.split('-').pop()) % 100, downloads: 5 }));
    return { ok: true, status: 200, text: async () => JSON.stringify({ response: { docs } }) } as Response;
  });
  const order = await orderOfWeek(ids);
  expect(order).toHaveLength(137);
  expect(order[0]).toMatch(/-99$/);
  for (const url of asked) expect(url.length).toBeLessThan(3000);
});
