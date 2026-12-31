import { AD_HOSTS, messageOf, startPage } from '../src/data/page';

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
