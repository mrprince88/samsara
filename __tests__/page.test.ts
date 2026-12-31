import { AD_HOSTS, mayGoTo, messageOf, readPage, startPage } from '../src/data/page';

const vm: {
  createContext: (page: object) => object;
  runInContext: (code: string, context: object) => void;
} = jest.requireActual('vm');

/** Runs what the app gives a page, in a page that has just enough to it. */
function openPage(protocol: string) {
  const said: string[] = [];
  const page: Record<string, unknown> = {
    document: { readyState: 'complete', querySelectorAll: () => [] },
    location: { protocol },
    addEventListener: () => {},
    ReactNativeWebView: { postMessage: (message: string) => said.push(message) },
  };
  page.window = page;
  page.top = page;
  const context = vm.createContext(page);
  return { said, give: () => vm.runInContext(startPage, context) };
}

test('a website answers once, however often it is given the script', () => {
  const { said, give } = openPage('https:');
  give();
  give();
  expect(said.map(messageOf)).toEqual([{ type: 'ready' }]);
});

test('the empty page before the website does not answer for it', () => {
  const { said, give } = openPage('about:');
  give();
  expect(said).toEqual([]);
});

/** A piece of a page: how tall it is, where it starts, and what it's in. */
interface Piece {
  text?: string;
  top: number;
  height: number;
  overflowY?: string;
  parentElement?: Piece | null;
}

const WORDS = 'word '.repeat(400);

/** A website with an article on it. `asks` is what it asks its readers for, once it does. */
function openArticle({ html = '', pieces = [], asks }: { html?: string; pieces?: Piece[]; asks?: () => string }) {
  const said: string[] = [];
  const make = ({ text = '', top, height, overflowY = 'visible', parentElement = null }: Piece): object => ({
    innerText: text,
    parentElement: parentElement && make(parentElement),
    overflowY,
    getBoundingClientRect: () => ({ top, bottom: top + height, height, width: 300 }),
    getClientRects: () => [1],
    setAttribute: () => {},
    removeAttribute: () => {},
    remove: () => {},
  });
  const gate = () => (asks?.() ? [make({ text: asks(), top: 0, height: 200 })] : []);
  const document: Record<string, unknown> = {
    readyState: 'complete',
    documentElement: { innerHTML: html },
    body: {},
    elementFromPoint: () => null,
    querySelectorAll: (selector: string) =>
      selector.startsWith('p,') ? pieces.map(make) : selector.includes('paywall') ? gate() : [],
  };
  document.cloneNode = () => document;
  const page: Record<string, unknown> = {
    document,
    location: { protocol: 'https:' },
    innerHeight: 900,
    innerWidth: 400,
    setTimeout,
    Date,
    getComputedStyle: (element: { overflowY: string }) => ({
      overflowY: element.overflowY,
      opacity: '1',
      visibility: 'visible',
      position: 'static',
    }),
    DOMParser: class {
      parseFromString = () => ({ body: { querySelectorAll: () => [], innerHTML: '<p>…</p>', textContent: WORDS } });
    },
    addEventListener: () => {},
    ReactNativeWebView: { postMessage: (message: string) => said.push(message) },
  };
  page.window = page;
  page.top = page;
  const context = vm.createContext(page);
  vm.runInContext(startPage, context);
  vm.runInContext(readPage, context);
  // What's packed with the script needs a whole browser.
  page.Readability = class {
    parse = () => ({ content: '', byline: '' });
  };
  return () => said.map(message => messageOf(message)?.type);
}

test('text the website may still take away waits until it has had its time', async () => {
  jest.useFakeTimers();
  try {
    let asking = '';
    const said = openArticle({ html: '<div class="paywall">', asks: () => asking });
    await jest.advanceTimersByTimeAsync(3000);
    expect(said()).toEqual(['ready']);
    asking = 'Unlock this story. Subscribe';
    await jest.advanceTimersByTimeAsync(20_000);
    expect(said()).toEqual(['ready', 'notice']);
  } finally {
    jest.useRealTimers();
  }
});

test('the text of a website that asks for nothing arrives first and is kept later', async () => {
  jest.useFakeTimers();
  try {
    const said = openArticle({});
    await jest.advanceTimersByTimeAsync(1500);
    expect(said()).toEqual(['ready', 'text']);
    await jest.advanceTimersByTimeAsync(20_000);
    expect(said()).toEqual(['ready', 'text', 'settled']);
  } finally {
    jest.useRealTimers();
  }
});

test('a text that breaks off is told from a folded box beside it', async () => {
  jest.useFakeTimers();
  try {
    const cut = (height: number): Piece => ({
      text: 'About whoever wrote it. '.repeat(10),
      top: 640,
      height: 90,
      parentElement: { top: 630 - height, height, overflowY: 'hidden' },
    });
    const folded = openArticle({ pieces: [cut(0)] });
    const broken = openArticle({ pieces: [cut(500)] });
    await jest.advanceTimersByTimeAsync(20_000);
    expect(folded()).toEqual(['ready', 'text', 'settled']);
    expect(broken()).toEqual(['ready', 'notice']);
  } finally {
    jest.useRealTimers();
  }
});

test('a page nobody sees opens no other app', () => {
  expect(['https://aeon.co/essays/x', 'http://aeon.co', 'about:blank'].filter(mayGoTo)).toHaveLength(3);
  expect(
    ['market://details?id=x', 'intent://x#Intent;end', 'tel:1', 'mailto:a@b.c', 'whatsapp://x'].filter(mayGoTo),
  ).toEqual([]);
});

test('what is not a message from the page is left alone', () => {
  expect(messageOf('not json')).toBeNull();
  expect(messageOf('null')).toBeNull();
  expect(messageOf('{"type":3}')).toBeNull();
});

test('no service that websites sign in or subscribe with is taken for an ad', () => {
  const theirs = [
    'tinypass.com',
    'piano.io',
    'poool.fr',
    'zephr.com',
    'cxense.com',
    'googletagmanager.com',
    'google.com',
  ];
  for (const host of theirs) {
    expect(AD_HOSTS.filter(ad => host === ad || host.endsWith(`.${ad}`))).toEqual([]);
  }
});
