import { copyOfPage, isCopy, isGone, isNowhere, isPdf, safeLink } from '../src/data/pageCopy';

const LINK = 'http://gone.example/one/';
const fetchMock = jest.fn();
const answer = (closest?: object) =>
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ archived_snapshots: closest ? { closest } : {} }),
  });

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});

test('the newest copy of a page is looked for, and opens without the bar of the archive', async () => {
  answer({ available: true, status: '200', timestamp: '20261109214035' });
  expect(await copyOfPage(LINK)).toEqual({
    link: `https://web.archive.org/web/20261109214035if_/${LINK}`,
    at: new Date(2026, 10, 9).getTime(),
  });
  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://archive.org/wayback/available?url=http%3A%2F%2Fgone.example%2Fone%2F',
  );
});

test('a page that was never kept has no copy, and neither has one that was broken then', async () => {
  answer();
  expect(await copyOfPage(LINK)).toBeNull();
  answer({ available: true, status: '404', timestamp: '20261109214035' });
  expect(await copyOfPage(LINK)).toBeNull();
});

test('without a connection nobody knows', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));
  await expect(copyOfPage(LINK)).rejects.toThrow();
});

test('only a page that is not there is looked for elsewhere, and not one that asks for something', () => {
  expect([404, 410, 500, 522].every(isGone)).toBe(true);
  expect([200, 401, 402, 403, 429, 503].some(isGone)).toBe(false);
  expect(
    ['net::ERR_NAME_NOT_RESOLVED', 'net::ERR_SSL_PROTOCOL_ERROR', 'SSL error: Hostname mismatch'].every(isNowhere),
  ).toBe(true);
  expect(['net::ERR_TIMED_OUT', 'net::ERR_CONNECTION_RESET', 'net::ERR_INTERNET_DISCONNECTED'].some(isNowhere)).toBe(
    false,
  );
});

test('an address is opened safely, and a PDF by the browser', () => {
  expect(safeLink(LINK)).toBe('https://gone.example/one/');
  expect(safeLink('https://one.example')).toBe('https://one.example');
  expect(isCopy('https://web.archive.org/web/2020/https://one.example')).toBe(true);
  expect(isCopy('https://one.example/web.archive.org/')).toBe(false);
  expect(isPdf('https://one.example/a/Paper.PDF?x=1')).toBe(true);
  expect(isPdf('https://arxiv.org/pdf/1706.03762')).toBe(true);
  expect(isPdf('https://one.example/pdf-files/')).toBe(false);
});
