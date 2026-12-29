/**
 * Accounts and sync against a real Firebase emulator, with two "devices".
 * Start one with `npx firebase-tools emulators:start --only auth,firestore --project demo-samsara`,
 * then `npm run test:emulator`.
 */
jest.mock('../../src/config.local.json', () => ({
  firebase: {
    apiKey: 'demo',
    projectId: 'demo-samsara',
    authBaseUrl: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1',
    tokenBaseUrl: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1',
    firestoreBaseUrl: 'http://127.0.0.1:8080/v1',
  },
  openAiKey: null,
}));

type Device = { account: typeof import('../../src/state/account'); library: typeof import('../../src/data/library') };

/** A fresh set of modules has its own empty database and its own session. */
function newDevice(): Device {
  jest.resetModules();
  return { account: require('../../src/state/account'), library: require('../../src/data/library') };
}

const book = (itemId: string) => ({ itemId, title: `T ${itemId}`, creator: null, mediaType: 'texts', coverArt: 'c' });
const ids = (d: Device, table: 'loved' | 'opened' = 'loved') =>
  d.library
    .keptItems(table)
    .map(i => i.itemId)
    .sort();
const session = (d: Device) => d.account.useAccount.getState().session;

const email = `reader${Date.now()}@example.com`;
const password = 'correct horse';
let phone: Device;
let tablet: Device;

beforeAll(() => {
  phone = newDevice();
  tablet = newDevice();
});

test('a first launch signs in anonymously and sends what is already kept', async () => {
  phone.account.setLoved(book('before'), true);
  await phone.account.sync();
  expect(session(phone)).toMatchObject({ uid: expect.any(String), email: null });
  phone.account.setLoved(book('after'), true);
  phone.account.markOpened(book('opened'));
  await phone.account.sync();
  expect(ids(phone)).toEqual(['after', 'before']);
});

test('signing up keeps the anonymous account and its books', async () => {
  const { uid } = session(phone)!;
  await phone.account.signUp(email, password, 'Reader');
  expect(session(phone)).toMatchObject({ uid, email, name: 'Reader' });
});

test('a second device gets the books, plus its own', async () => {
  tablet.account.setLoved(book('tablet'), true);
  await tablet.account.logIn(email, password);
  expect(session(tablet)).toMatchObject({ name: 'Reader' });
  expect(ids(tablet)).toEqual(['after', 'before', 'tablet']);
  expect(ids(tablet, 'opened')).toEqual(['opened']);
  await phone.account.sync();
  expect(ids(phone)).toEqual(['after', 'before', 'tablet']);
});

test('a removal reaches the other device instead of coming back', async () => {
  tablet.account.setLoved(book('before'), false);
  tablet.account.forgetAllOpened();
  await tablet.account.sync();
  await phone.account.sync();
  expect(ids(phone)).toEqual(['after', 'tablet']);
  expect(ids(phone, 'opened')).toEqual([]);
});

test('an expired sign-in is renewed', async () => {
  const old = session(phone)!;
  phone.account.useAccount.setState({ session: { ...old, idToken: 'stale', expiresAt: 0 } });
  await phone.account.sync();
  expect(session(phone)!.idToken).not.toBe('stale');
  expect(session(phone)!.uid).toBe(old.uid);
});

test('mistakes are explained', async () => {
  const other = newDevice();
  const say = (work: Promise<unknown>) => work.then(() => 'fine', other.account.describeAuthError);
  expect(await say(other.account.logIn(email, 'wrong'))).toMatch('wrong');
  expect(await say(other.account.logIn('nobody@example.com', password))).toMatch(/No account|wrong/);
  await other.account.sync();
  expect(await say(other.account.signUp(email, password, ''))).toMatch('already an account');
  expect(await say(other.account.resetPassword(email))).toBe('fine');
});

test('logging out leaves nothing for the next person', async () => {
  const { uid } = session(phone)!;
  await phone.account.logOut();
  expect(ids(phone)).toEqual([]);
  expect(session(phone)).toMatchObject({ email: null });
  expect(session(phone)!.uid).not.toBe(uid);
  await phone.account.logIn(email, password);
  expect(ids(phone)).toEqual(['after', 'tablet']);
});
