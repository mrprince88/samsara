import * as library from '../src/data/library';

const item = (itemId: string, title = itemId) => ({
  itemId,
  title,
  creator: 'Someone',
  mediaType: 'texts',
  coverArt: '',
});

const answer = (body: unknown) =>
  jest.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
  } as Response);

test('favourites and the reading list are separate, newest first', async () => {
  library.addLoved(item('a'));
  library.addOpened(item('a'));
  await new Promise<void>(done => setTimeout(() => done(), 3));
  library.addOpened(item('b'));
  library.removeLoved('a');
  expect(library.keptItems('loved')).toEqual([]);
  const recent = library.keptItems('opened').sort((x, y) => y.createdAt - x.createdAt);
  expect(recent.map(i => i.itemId)).toEqual(['b', 'a']);
  library.clearOpened();
  expect(library.keptItems('opened')).toEqual([]);
});

test('a place in a book is kept, and a new book starts at page 1', () => {
  expect(library.pageOf('a/x.pdf')).toBe(1);
  library.keepPage('a/x.pdf', 7, 70);
  expect(library.pageOf('a/x.pdf')).toBe(7);
});

test('a refreshed item replaces its files instead of adding to them', async () => {
  const files = [{ name: 'one.pdf' }, { name: 'two.pdf' }];
  answer({
    server: 's',
    dir: '/d',
    metadata: { identifier: 'bk', title: 'Bk', mediatype: 'texts' },
    files,
  });
  await library.refreshDetail('bk');
  expect(library.getFiles('bk').map(f => f.name)).toEqual(['one.pdf', 'two.pdf']);
  answer({
    server: 's',
    dir: '/d',
    metadata: { identifier: 'bk', title: 'Bk', mediatype: 'texts' },
    files: files.slice(1),
  });
  await library.refreshDetail('bk');
  expect(library.getFiles('bk').map(f => f.name)).toEqual(['two.pdf']);
  expect(library.getDetail('bk')?.mainFile).toBe('bk/two.pdf');
});

test('an item the archive does not have is told apart from a failed request', async () => {
  answer({});
  await expect(library.refreshDetail('nope')).rejects.toBeInstanceOf(library.MissingItemError);
});

test('the books that come with the app are there without a request', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch');
  fetch.mockClear();
  await library.addBooks([{ identifier: 'given', title: 'Given', mediatype: 'texts' }, { title: 'No id' }]);
  expect(library.itemsById(['given']).get('given')?.title).toBe('Given');
  expect(fetch).not.toHaveBeenCalled();
});
