import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Side } from '../src/data/types';
import { useSubject } from '../src/state/browse';

/** The lists that come with the app are another every year, and these tests aren't about them. */
jest.mock('../src/data/genres.json', () => ({
  read: { Sea: ['whale', 'gone', 'island'] },
  listen: {},
  books: [
    { identifier: 'whale', title: 'Whale', mediatype: 'texts' },
    { identifier: 'island', title: 'Island', mediatype: 'texts' },
  ],
}));

/** Answers every search with one book, or fails if `answer` is an error. Returns the addresses asked for. */
function archive(answer: string | Error) {
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input));
    // Which of them aren't for every shelf is asked for separately. None are.
    const aside = url.includes('collection:no-preview');
    if (!aside) asked.push(url);
    if (answer instanceof Error) throw answer;
    const docs = aside ? [] : [{ identifier: answer, title: answer, mediatype: 'texts' }];
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ response: { numFound: 1, docs } }),
    } as Response;
  });
  return asked;
}

/** A page with a subject chosen on it, as the home pages have. */
function open(side: Side, subject: string | null) {
  let last: ReturnType<typeof useSubject> = { items: null, loading: false, failed: false, more: () => {} };
  const Page = ({ chosen }: { chosen: string | null }) => {
    last = useSubject(side, chosen);
    return null;
  };
  let page: ReactTestRenderer;
  const settle = () => new Promise<void>(done => setTimeout(() => done(), 5));
  return {
    start: () =>
      act(() => {
        page = create(createElement(Page, { chosen: subject }));
      }),
    choose: (chosen: string | null) => act(() => page.update(createElement(Page, { chosen }))),
    settle: () => act(settle),
    more: () => act(() => last.more()),
    loading: () => last.loading,
    shown: () => ({ books: last.items?.map(item => item.itemId) ?? null, failed: last.failed }),
    close: () => act(() => page.unmount()),
  };
}

test('the books of a subject are shown as soon as they come', async () => {
  const asked = archive('treasure');
  const page = open('read', 'Adventure');
  page.start();
  expect(page.shown()).toEqual({ books: null, failed: false });
  await page.settle();
  expect(page.shown()).toEqual({ books: ['treasure'], failed: false });
  expect(asked.length).toBe(1);
  page.close();
});

test('a subject chosen after another shows its own books, and going back asks for nothing', async () => {
  archive('verse');
  const page = open('read', null);
  page.start();
  page.choose('Poetry');
  await page.settle();
  expect(page.shown()).toEqual({ books: ['verse'], failed: false });
  archive('stage');
  page.choose('Drama');
  expect(page.shown()).toEqual({ books: null, failed: false });
  await page.settle();
  expect(page.shown()).toEqual({ books: ['stage'], failed: false });
  const asked = archive('anything');
  page.choose('Poetry');
  expect(page.shown()).toEqual({ books: ['verse'], failed: false });
  expect(asked).toEqual([]);
  page.close();
});

test('a subject that cannot be fetched says so, and can be tried again', async () => {
  archive(new Error('offline'));
  const page = open('read', 'Travel');
  page.start();
  await page.settle();
  expect(page.shown()).toEqual({ books: null, failed: true });
  archive('voyage');
  page.more();
  expect(page.shown()).toEqual({ books: null, failed: false });
  await page.settle();
  expect(page.shown()).toEqual({ books: ['voyage'], failed: false });
  page.close();
});

test('what was chosen for a subject is there at once, and the rest of the archive below it', async () => {
  const asked = archive(new TypeError('Network request failed'));
  const page = open('read', 'Sea');
  page.start();
  await page.settle();
  expect(page.shown()).toEqual({ books: ['whale', 'island'], failed: false });
  expect(asked).toEqual([]);
  // The end of the list, without a connection.
  page.more();
  expect(page.loading()).toBe(true);
  await page.settle();
  expect(page.shown()).toEqual({ books: ['whale', 'island'], failed: true });
  archive('voyage');
  page.more();
  await page.settle();
  expect(page.shown()).toEqual({ books: ['whale', 'island', 'voyage'], failed: false });
  const again = archive('anything');
  page.more();
  await page.settle();
  expect([page.loading(), again]).toEqual([false, []]);
  page.close();
});
