import { isArchive, onlinePlaceOf, watchPages } from '../src/data/onlineReader';

const HERE = 'https://archive.org';
const place = { page: 51, last: 52, pages: 52, whole: true };

describe('what the archive’s reader says', () => {
  test('is where somebody is in a book', () => {
    expect(onlinePlaceOf(JSON.stringify(place), HERE)).toEqual({ page: 51, last: 52, pages: 52 });
  });

  test('only counts for a book that can be read whole', () => {
    expect(onlinePlaceOf(JSON.stringify({ ...place, whole: false }), HERE)).toBeNull();
    expect(onlinePlaceOf(JSON.stringify({ ...place, whole: undefined }), HERE)).toBeNull();
  });

  test('only counts from the archive', () => {
    expect(onlinePlaceOf(JSON.stringify(place), 'https://example.org')).toBeNull();
    expect(onlinePlaceOf(JSON.stringify(place), 'https://archive.org.example.org')).toBeNull();
  });

  test.each([
    '',
    'null',
    '7',
    '{"page":1}',
    JSON.stringify({ ...place, page: -1 }),
    JSON.stringify({ ...place, last: 53 }),
  ])('is left alone when it makes no sense: %s', said => expect(onlinePlaceOf(said, HERE)).toBeNull());
});

test('the archive’s addresses are told from those that only look like them', () => {
  for (const url of [
    'https://archive.org',
    'https://archive.org/details/a',
    'https://www.archive.org/a',
    'https://ia800.us.archive.org/b',
  ])
    expect(isArchive(url)).toBe(true);
  for (const url of [
    'http://archive.org/a',
    'https://notarchive.org/',
    'https://archive.org.example.com/',
    'https://archive.org@example.com/',
    'https://example.com/?https://archive.org/',
    'https://example.com/archive.org/',
    'javascript:location="https://archive.org/"',
    'intent://archive.org/#Intent;scheme=https;end',
  ])
    expect(isArchive(url)).toBe(false);
});

describe('the script that watches the pages', () => {
  const run = (pages: number, hidden: number[] = []) => {
    const said: unknown[] = [];
    const br = {
      book: { getNumLeafs: () => pages, getPage: (i: number) => ({ isViewable: !hidden.includes(i) }) },
      currentIndex: () => br.at,
      displayedIndices: [0],
      at: 0,
    };
    const page: Record<string, unknown> = {
      br,
      ReactNativeWebView: { postMessage: (m: string) => said.push(JSON.parse(m)) },
    };
    page.top = page;
    // eslint-disable-next-line no-new-func
    const start = () => new Function('window', watchPages)(page);
    start();
    return { br, said, start };
  };
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test('says each place once, and the last page on the screen', () => {
    const { br, said, start } = run(52);
    start();
    jest.advanceTimersByTime(3000);
    expect(said).toEqual([{ page: 1, last: 1, pages: 52, whole: true }]);
    br.at = 50;
    br.displayedIndices = [50, 51];
    jest.advanceTimersByTime(3000);
    expect(said).toHaveLength(2);
    expect(said[1]).toEqual(place);
  });

  test('says when only a few pages can be seen', () => {
    const { said } = run(84, [3, 5, 6]);
    jest.advanceTimersByTime(1000);
    expect(said).toEqual([{ page: 1, last: 1, pages: 84, whole: false }]);
  });
});
