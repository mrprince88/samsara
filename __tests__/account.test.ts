/** Accounts, the queue and summaries against a small stand-in for Firebase, so nothing here needs a network. */
const mockConfig: { firebase: object | null; openAiKey: string | null } = {
  firebase: { apiKey: 'key', projectId: 'demo' },
  openAiKey: 'secret',
};
jest.mock('../src/config.local.json', () => mockConfig);

// Makes this a module, so its names aren't shared with the other tests.
export {};

type Fields = Record<string, Record<string, unknown>>;
interface Call {
  method: string;
  url: string;
  body: string;
}

/** What Firebase would hold, and everything it was asked. */
const server = {
  documents: new Map<string, Fields>(),
  people: new Map<string, { uid: string; password: string; name?: string }>(),
  names: new Map<string, string>(),
  calls: [] as Call[],
  accounts: 0,
  isDown: false,
  /** Runs before a request is answered, and may answer it by itself. */
  before: null as null | ((call: Call) => Promise<unknown> | unknown),
};

const answer = (status: number, body: unknown) =>
  ({ ok: status < 400, status, text: async () => JSON.stringify(body) } as Response);
const refuse = (message: string, status = 400) => answer(status, { error: { code: status, message } });
const tokens = (uid: string) => ({
  localId: uid,
  idToken: `token-${uid}`,
  refreshToken: `refresh-${uid}`,
  expiresIn: '3600',
});

function identify(url: string, call: Call): Response {
  const body = JSON.parse(call.body);
  const uid = String(body.idToken ?? '').replace('token-', '');
  if (url.includes(':signInWithPassword')) {
    const person = server.people.get(body.email);
    return person?.password === body.password ? answer(200, tokens(person!.uid)) : refuse('INVALID_LOGIN_CREDENTIALS');
  }
  if (url.includes(':lookup')) return answer(200, { users: [{ displayName: server.names.get(uid) }] });
  if (url.includes(':update')) {
    server.names.set(uid, body.displayName);
    return answer(200, {});
  }
  if (!url.includes(':signUp')) return answer(200, {});
  if (!body.email) return answer(200, tokens(`person${++server.accounts}`));
  if (server.people.has(body.email)) return refuse('EMAIL_EXISTS');
  server.people.set(body.email, { uid, password: body.password });
  return answer(200, tokens(uid));
}

function store(url: string, { method, body }: Call): Response {
  const path = decodeURIComponent(url.split('/documents/')[1].split('?')[0]);
  const { documents } = server;
  if (method === 'PATCH') documents.set(path, JSON.parse(body).fields);
  if (method === 'DELETE') documents.delete(path);
  if (method !== 'GET') return answer(200, {});
  if (documents.has(path)) return answer(200, { name: `x/${path}`, fields: documents.get(path) });
  if (path.split('/').length % 2 === 0) return refuse('NOT_FOUND', 404);
  // Two to a page, to see that the next ones are asked for as well. As at Firestore, a page starts after a name.
  const after = /pageToken=([^&]+)/.exec(url)?.[1] ?? '';
  const names = [...documents.keys()].filter(name => name.startsWith(`${path}/`)).sort();
  const rest = names.filter(name => name.split('/')[3] > after);
  return answer(200, {
    documents: rest.slice(0, 2).map(name => ({ name: `x/${name}`, fields: documents.get(name) })),
    nextPageToken: rest.length > 2 ? rest[1].split('/')[3] : undefined,
  });
}

async function respond(url: string, init: RequestInit = {}): Promise<Response> {
  const call = { method: init.method ?? 'GET', url, body: String(init.body ?? '') };
  server.calls.push(call);
  if (server.isDown) throw new TypeError('Network request failed');
  const early = await server.before?.(call);
  if (early) return early as Response;
  if (url.includes('identitytoolkit')) return identify(url, call);
  if (!url.includes('securetoken')) return store(url, call);
  const uid = /refresh-(\w+)/.exec(call.body)![1];
  return answer(200, { id_token: `token-${uid}-new`, refresh_token: `refresh-${uid}`, expires_in: '3600' });
}

type Account = typeof import('../src/state/account');
type Library = typeof import('../src/data/library');
type Database = typeof import('../src/data/db');
type Phone = Account & { library: Library; db: Database };

/** Modules that are loaded afresh have a database and a session of their own. */
function newPhone(): Phone {
  jest.resetModules();
  const db: Database = require('../src/data/db');
  return { ...require('../src/state/account'), library: require('../src/data/library'), db };
}

const book = (itemId: string) => ({ itemId, title: `T ${itemId}`, creator: null, mediaType: 'texts', coverArt: 'c' });
const loved = (phone: Phone) =>
  phone.library
    .keptItems('loved')
    .map(item => item.itemId)
    .sort();
const session = (phone: Phone) => phone.useAccount.getState().session;
const outbox = (phone: Phone) => phone.db.getValue<{ itemId: string }[]>('outbox', []).map(change => change.itemId);
const onServer = (phone: Phone, list = 'loved') =>
  [...server.documents.keys()]
    .filter(path => path.startsWith(`readers/${session(phone)!.uid}/${list}/`))
    .map(path => path.split('/')[3])
    .sort();
const writes = () => server.calls.filter(({ method }) => method === 'PATCH' || method === 'DELETE');
const pause = (ms = 3) => new Promise<void>(done => setTimeout(done, ms));

beforeEach(() => {
  Object.assign(server, { calls: [], accounts: 0, isDown: false, before: null });
  server.documents.clear();
  server.people.clear();
  server.names.clear();
  Object.assign(mockConfig, { firebase: { apiKey: 'key', projectId: 'demo' }, openAiKey: 'secret' });
  globalThis.fetch = jest.fn(respond as typeof fetch);
});

describe('the queue', () => {
  test('the first sync signs in without a name and sends what is there', async () => {
    const phone = newPhone();
    phone.setLoved(book('emma'), true);
    expect(server.calls).toEqual([]);
    await phone.sync();
    expect(session(phone)).toMatchObject({ uid: 'person1', email: null });
    expect(onServer(phone)).toEqual(['emma']);
    expect(server.documents.get('readers/person1/loved/emma')).toEqual({
      itemId: { stringValue: 'emma' },
      title: { stringValue: 'T emma' },
      creator: { nullValue: null },
      mediaType: { stringValue: 'texts' },
      coverArt: { stringValue: 'c' },
      createdAt: { integerValue: String(phone.library.keptItems('loved')[0].createdAt) },
    });
  });

  test('changes made without a connection wait, and only the last one to a book counts', async () => {
    const phone = newPhone();
    await phone.sync();
    server.isDown = true;
    phone.setLoved(book('a'), true);
    phone.setLoved(book('b'), true);
    phone.setLoved(book('a'), false);
    await expect(phone.sync()).rejects.toThrow('Network');
    expect(outbox(phone)).toEqual(['b', 'a']);
    expect(loved(phone)).toEqual(['b']);
    server.isDown = false;
    server.calls = [];
    await phone.sync();
    expect(writes().map(({ method, url }) => `${method} ${url.split('/').pop()}`)).toEqual(['PATCH b', 'DELETE a']);
    expect(outbox(phone)).toEqual([]);
  });

  test('one change is sent at a time, and those made meanwhile are kept', async () => {
    const phone = newPhone();
    await phone.sync();
    let underWay = 0;
    let most = 0;
    server.before = async ({ method }) => {
      if (method === 'GET') return;
      most = Math.max(most, ++underWay);
      // The book that's being sent is taken off again before the server has it.
      if (method === 'PATCH' && underWay === 1 && loved(phone).includes('a')) phone.setLoved(book('a'), false);
      await pause();
      underWay--;
    };
    phone.setLoved(book('a'), true);
    phone.setLoved(book('b'), true);
    await phone.sync();
    expect(most).toBe(1);
    expect(onServer(phone)).toEqual(['b']);
    expect(loved(phone)).toEqual(['b']);
  });

  test('a change the server refuses for good does not hold up the others', async () => {
    const phone = newPhone();
    await phone.sync();
    server.before = ({ url }) => (url.endsWith('/bad') ? refuse('x INVALID_ARGUMENT') : undefined);
    phone.setLoved(book('bad'), true);
    phone.setLoved(book('good'), true);
    await phone.sync().catch(() => {});
    expect(onServer(phone)).toContain('good');
  });
});

describe('sync', () => {
  /** Two devices of one person, who has loved three books. */
  async function twoDevices() {
    const phone = newPhone();
    for (const id of ['a', 'b', 'c']) phone.setLoved(book(id), true);
    await phone.signUp('me@example.com', 'correct horse', 'Me');
    const tablet = newPhone();
    tablet.setLoved(book('mine'), true);
    await tablet.logIn('me@example.com', 'correct horse');
    return { phone, tablet };
  }

  test('signing up keeps the account, and logging in elsewhere brings its books together', async () => {
    const { phone, tablet } = await twoDevices();
    expect(session(phone)).toMatchObject({ uid: 'person1', email: 'me@example.com', name: 'Me' });
    expect(session(tablet)).toMatchObject({ uid: 'person1', email: 'me@example.com', name: 'Me' });
    expect(loved(tablet)).toEqual(['a', 'b', 'c', 'mine']);
    await phone.sync();
    expect(loved(phone)).toEqual(['a', 'b', 'c', 'mine']);
  });

  test('a removal reaches the other device, and what that one added stays', async () => {
    const { phone, tablet } = await twoDevices();
    await phone.sync();
    await pause();
    tablet.setLoved(book('a'), false);
    await tablet.sync();
    phone.setLoved(book('new'), true);
    await phone.sync();
    expect(loved(phone)).toEqual(['b', 'c', 'mine', 'new']);
    expect(onServer(phone)).toEqual(['b', 'c', 'mine', 'new']);
  });

  test('a book removed while the list is on its way does not come back', async () => {
    const { phone } = await twoDevices();
    let isRemoved = false;
    server.before = async call => {
      if (call.method !== 'GET' || !call.url.includes('/loved?') || isRemoved) return;
      isRemoved = true;
      const before = store(call.url, call);
      expect(await before.text()).toContain('/loved/a"');
      phone.setLoved(book('a'), false);
      await pause();
      return before;
    };
    await phone.sync();
    expect(isRemoved).toBe(true);
    expect(loved(phone)).not.toContain('a');
    expect(onServer(phone)).not.toContain('a');
  });

  test('a clock that is ahead does not bring a removed book back', async () => {
    const { phone, tablet } = await twoDevices();
    const later = Date.now() + 3_600_000;
    tablet.library.restoreKept('loved', { ...book('ahead'), createdAt: later });
    await tablet.sync();
    await phone.sync();
    expect(loved(phone)).toContain('ahead');
    server.documents.delete('readers/person1/loved/ahead');
    await pause();
    await phone.sync();
    expect(loved(phone)).not.toContain('ahead');
  });

  test('a session is renewed a minute before it runs out, once', async () => {
    const phone = newPhone();
    await phone.sync();
    phone.useAccount.setState({ session: { ...session(phone)!, expiresAt: Date.now() + 30_000 } });
    server.calls = [];
    await Promise.all([phone.firestore('a/b').catch(() => {}), phone.firestore('a/c').catch(() => {})]);
    expect(server.calls.filter(({ url }) => url.includes('securetoken'))).toHaveLength(1);
    expect(session(phone)!.idToken).toBe('token-person1-new');
    expect(phone.db.getValue<{ idToken: string } | null>('session', null)?.idToken).toBe('token-person1-new');
  });

  test('an account that is gone is let go, and the phone keeps its books', async () => {
    const phone = newPhone();
    phone.setLoved(book('emma'), true);
    await phone.sync();
    phone.useAccount.setState({ session: { ...session(phone)!, expiresAt: 0 } });
    server.before = ({ url }) => (url.includes('securetoken') ? refuse('USER_NOT_FOUND') : undefined);
    await expect(phone.sync()).rejects.toThrow();
    expect(session(phone)).toBeNull();
    await phone.sync();
    expect(session(phone)!.uid).toBe('person2');
    expect(onServer(phone)).toEqual(['emma']);
  });

  test('logging out waits for what has not been sent, then starts afresh', async () => {
    const { phone } = await twoDevices();
    server.isDown = true;
    phone.setLoved(book('late'), true);
    await expect(phone.logOut()).rejects.toThrow();
    expect(loved(phone)).toContain('late');
    expect(session(phone)!.email).toBe('me@example.com');
    server.isDown = false;
    await phone.logOut();
    expect(server.documents.has('readers/person1/loved/late')).toBe(true);
    expect(loved(phone)).toEqual([]);
    expect(session(phone)).toMatchObject({ email: null });
    expect(session(phone)!.uid).not.toBe('person1');
  });

  test('logging in while the account without a name is on its way wins', async () => {
    await twoDevices();
    const phone = newPhone();
    server.before = ({ url, body }) => (url.includes(':signUp') && !body.includes('email') ? pause(20) : undefined);
    const first = phone.sync();
    await phone.logIn('me@example.com', 'correct horse');
    await first;
    expect(session(phone)).toMatchObject({ uid: 'person1', name: 'Me' });
    expect(loved(phone)).toEqual(['a', 'b', 'c', 'mine']);
  });

  test('what was taken off the list before logging in stays in the account', async () => {
    await twoDevices();
    const phone = newPhone();
    await phone.sync();
    phone.setLoved(book('a'), true);
    await phone.sync();
    server.before = ({ method }) => (method === 'DELETE' ? refuse('later', 503) : undefined);
    phone.setLoved(book('a'), false);
    await phone.logIn('me@example.com', 'correct horse');
    expect(loved(phone)).toContain('a');
    expect(onServer(phone)).toContain('a');
    expect(outbox(phone)).toEqual([]);
  });

  test('logging out sends books that a failed first sync left behind', async () => {
    await twoDevices();
    const phone = newPhone();
    phone.setLoved(book('early'), true);
    server.before = ({ url }) => (url.includes('/documents/') ? refuse('later', 503) : undefined);
    await expect(phone.logIn('me@example.com', 'correct horse')).rejects.toThrow('503');
    await expect(phone.logOut()).rejects.toThrow('503');
    expect(loved(phone)).toEqual(['early']);
    server.before = null;
    await phone.logOut();
    expect(server.documents.has('readers/person1/loved/early')).toBe(true);
    expect(loved(phone)).toEqual([]);
  });

  test('without a project nothing runs and nothing fails', async () => {
    mockConfig.firebase = null;
    const phone = newPhone();
    phone.setLoved(book('a'), true);
    phone.markOpened(book('a'));
    phone.forgetAllOpened();
    await phone.sync();
    await phone.logOut();
    expect(phone.accountsEnabled).toBe(false);
    expect(loved(phone)).toEqual(['a']);
    expect(server.calls).toEqual([]);
  });

  test('mistakes are explained', async () => {
    const { phone, tablet } = await twoDevices();
    const say = (work: Promise<unknown>) => work.then(() => 'fine', phone.describeAuthError);
    // Each phone has its own copy of the class that errors are made of, so each explains its own.
    expect(await say(phone.logIn('me@example.com', 'wrong'))).toMatch('wrong');
    expect(await say(phone.signUp('me@example.com', 'correct horse', ''))).toMatch('already an account');
    server.isDown = true;
    expect(await say(phone.logIn('me@example.com', 'correct horse'))).toMatch('connection');
    expect(session(tablet)).not.toBeNull();
  });
});

test('a notice is shown until it has been seen, even if the other document is missing', async () => {
  const phone = newPhone();
  const notices: typeof import('../src/state/notices') = require('../src/state/notices');
  const { encodeFields }: typeof import('../src/data/firestoreValue') = require('../src/data/firestoreValue');
  server.documents.set('notices/message', encodeFields({ showing: true, id: 'hello', heading: 'Hello' }));
  await notices.checkNotices();
  expect(notices.useNotices.getState()).toMatchObject({ update: 'none', notice: { id: 'hello', heading: 'Hello' } });
  notices.noticeSeen('hello');
  expect(notices.useNotices.getState().notice).toBeNull();
  server.documents.set('notices/version', encodeFields({ oldest: 1_000_000 }));
  await notices.checkNotices();
  expect(notices.useNotices.getState()).toEqual({ update: 'needed', notice: null });
  expect(session(phone)).toBeNull();
});

describe('summaries', () => {
  const detail = {
    itemId: 'emma',
    title: 'Emma',
    description: '',
    creator: 'Jane Austen',
    creators: ['Jane Austen'],
    language: 'eng',
    mediaType: 'texts',
    coverArt: '',
    collection: [],
    mainFile: null,
    subjects: [],
    rating: null,
    lent: false,
  };

  /** Hands over an answer a piece at a time, as React Native does. */
  class FakeRequest {
    static pieces: string[] = [];
    static finalStatus = 200;
    static sent: { model: string; stream: boolean }[] = [];
    status = 0;
    responseText = '';
    onprogress = () => {};
    onload = () => {};
    onerror = () => {};
    onabort = () => {};
    private isStopped = false;
    open() {}
    setRequestHeader() {}
    abort() {
      this.isStopped = true;
      this.onabort();
    }
    async send(body: string) {
      FakeRequest.sent.push(JSON.parse(body));
      this.status = FakeRequest.finalStatus;
      for (const piece of FakeRequest.pieces) {
        await pause(0);
        if (this.isStopped) return;
        this.responseText += piece;
        this.onprogress();
      }
      this.onload();
    }
  }

  const words = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
  const whole = `${words('Emma ')}${words('is ')}${words('clever.')}data: [DONE]\n\n`;

  /** The module, and what it said along the way. */
  function newReader() {
    const phone = newPhone();
    const { loadSummary }: typeof import('../src/data/summary') = require('../src/data/summary');
    const said: string[] = [];
    const { signal } = new AbortController();
    return { phone, said, load: (stop: AbortSignal = signal) => loadSummary(detail, text => said.push(text), stop) };
  }

  beforeEach(() => {
    Object.assign(FakeRequest, {
      pieces: [whole.slice(0, 70), whole.slice(70, 111), whole.slice(111)],
      finalStatus: 200,
    });
    FakeRequest.sent = [];
    (globalThis as { XMLHttpRequest: unknown }).XMLHttpRequest = FakeRequest;
  });

  test('one is written as it streams in, then kept and shared', async () => {
    const { said, load } = newReader();
    await load();
    expect(said[said.length - 1]).toBe('Emma is clever.');
    expect(said.every((text, i) => i === 0 || text.startsWith(said[i - 1]))).toBe(true);
    expect(FakeRequest.sent).toEqual([expect.objectContaining({ stream: true, model: expect.any(String) })]);
    await pause();
    expect(server.documents.get('summaries/emma')).toEqual({ text: { stringValue: 'Emma is clever.' } });
    server.calls = [];
    await load();
    expect(said[said.length - 1]).toBe('Emma is clever.');
    expect(server.calls).toEqual([]);
    expect(FakeRequest.sent).toHaveLength(1);
  });

  test('one that somebody shared is used first', async () => {
    server.documents.set('summaries/emma', { text: { stringValue: 'Shared.' } });
    const { said, load } = newReader();
    await load();
    expect(said).toEqual(['Shared.']);
    expect(FakeRequest.sent).toEqual([]);
  });

  test('one that was cut short, refused or stopped is not kept', async () => {
    const { phone, load } = newReader();
    const nothingKept = () => expect(phone.db.getValue('summary:emma', null)).toBeNull();
    FakeRequest.pieces = [words('Emma ')];
    await expect(load()).rejects.toThrow('cut short');
    FakeRequest.finalStatus = 401;
    await expect(load()).rejects.toThrow('key');
    nothingKept();
    Object.assign(FakeRequest, { pieces: [words('Emma '), whole], finalStatus: 200 });
    const controller = new AbortController();
    const stopped = load(controller.signal);
    await pause(1);
    controller.abort();
    await expect(stopped).rejects.toThrow('stopped');
    nothingKept();
  });

  test('without a key it says so', async () => {
    mockConfig.openAiKey = null;
    const { load } = newReader();
    await expect(load()).rejects.toThrow('key');
    expect(FakeRequest.sent).toEqual([]);
  });
});
