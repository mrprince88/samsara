import { create } from 'zustand';
import { firebase } from '../config';
import { getValue, setValue } from '../data/db';
import { decodeFields, encodeFields, type FirestoreDocument } from '../data/firestoreValue';
import { HttpError, request } from '../data/http';
import {
  addLoved,
  addOpened,
  clearLoved,
  clearOpened,
  keptItems,
  removeLoved,
  removeOpened,
  restoreKept,
  type KeptItem,
} from '../data/library';
import { sideOf } from '../data/mappers';
import type { Item } from '../data/types';
import { arrived } from './arrivals';

/**
 * Accounts are there if whoever builds the app gives it a Firebase project. Books are always kept on the phone first,
 * and everything here only passes them on.
 */
interface Session {
  uid: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
  /** Both null for someone who hasn't made an account. */
  email: string | null;
  name: string | null;
}

export const accountsEnabled = Boolean(firebase);

export const useAccount = create<{ session: Session | null }>(() => ({
  session: accountsEnabled ? getValue<Session | null>('session', null) : null,
}));

export const useSignedIn = () => useAccount(state => Boolean(state.session?.email));

const currentSession = () => useAccount.getState().session;

function keepSession(session: Session | null) {
  useAccount.setState({ session });
  setValue('session', session);
}

/** Whoever asks while it's running gets the run that's under way. */
function shared<T>(work: () => Promise<T>): () => Promise<T> {
  let running: Promise<T> | null = null;
  return () => {
    running ??= work().finally(() => {
      running = null;
    });
    return running;
  };
}

/* ---- Signing in ---- */

const AUTH_URL = firebase?.authBaseUrl ?? 'https://identitytoolkit.googleapis.com/v1';
const TOKEN_URL = firebase?.tokenBaseUrl ?? 'https://securetoken.googleapis.com/v1';
const FIRESTORE_URL = firebase?.firestoreBaseUrl ?? 'https://firestore.googleapis.com/v1';
const MINUTE = 60_000;

interface SignedIn {
  localId: string;
  idToken: string;
  refreshToken: string;
  /** In seconds, as text. */
  expiresIn: string;
  email?: string;
}

const expiry = (seconds: string) => Date.now() + Number(seconds) * 1000;

async function identity<T>(action: string, body: object): Promise<T> {
  const answer = await request(`${AUTH_URL}/accounts:${action}?key=${firebase?.apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return JSON.parse(answer) as T;
}

function enter(answer: SignedIn, email: string | null, name: string | null): Session {
  const { localId: uid, idToken, refreshToken, expiresIn } = answer;
  const session = { uid, idToken, refreshToken, expiresAt: expiry(expiresIn), email, name };
  keepSession(session);
  return session;
}

const startAnonymously = shared(async () => {
  const answer = await identity<SignedIn>('signUp', { returnSecureToken: true });
  // Someone may have logged in while this was on its way.
  return currentSession() ?? enter(answer, null, null);
});

const anySession = async () => currentSession() ?? startAnonymously();

/** What Firebase says of an account that's gone, or whose password was changed elsewhere. */
const OVER = ['TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'USER_DISABLED', 'USER_NOT_FOUND'];

const renew = shared(async () => {
  const { uid, refreshToken } = currentSession()!;
  const isStillHere = () => currentSession()?.uid === uid;
  try {
    const answer = await request(`${TOKEN_URL}/token?key=${firebase?.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`,
    });
    const { id_token, refresh_token, expires_in } = JSON.parse(answer) as Record<string, string>;
    const tokens = { idToken: id_token, refreshToken: refresh_token, expiresAt: expiry(expires_in) };
    if (isStillHere()) keepSession({ ...currentSession()!, ...tokens });
  } catch (error) {
    // Kept, it would fail for ever. Without it the next sync starts again, and nothing on the phone is lost.
    if (OVER.includes(codeOf(error)) && isStillHere()) keepSession(null);
    throw error;
  }
});

async function freshToken(): Promise<string | null> {
  const session = currentSession();
  if (session && session.expiresAt - MINUTE <= Date.now()) await renew();
  return currentSession()?.idToken ?? null;
}

export async function logIn(email: string, password: string) {
  if (!accountsEnabled) return;
  const answer = await identity<SignedIn>('signInWithPassword', { email, password, returnSecureToken: true });
  const { users } = await identity<{ users?: { displayName?: string }[] }>('lookup', { idToken: answer.idToken });
  const before = currentSession();
  // The sync below takes over the books of the account without a name. Nobody can get back to it.
  if (before && !before.email) keepOutbox(outbox.filter(change => change.uid !== before.uid));
  enter(answer, answer.email ?? email, users?.[0]?.displayName || null);
  await sync();
}

/** Turns the anonymous account into a named one, so whatever it already synced is kept. */
export async function signUp(email: string, password: string, name: string) {
  if (!accountsEnabled) return;
  await anySession();
  const idToken = await freshToken();
  // The name goes first: if that fails nothing has happened yet, and trying again works.
  if (name) await identity('update', { idToken, displayName: name });
  const answer = await identity<SignedIn>('signUp', { idToken, email, password, returnSecureToken: true });
  enter(answer, answer.email ?? email, name || null);
  // The account is there whether or not this works, and the next start tries it again.
  await sync().catch(() => {});
}

export const resetPassword = async (email: string): Promise<unknown> =>
  accountsEnabled ? identity('sendOobCode', { requestType: 'PASSWORD_RESET', email }) : null;

/** Leaves nothing of this person's for the next one. Fails rather than drop changes that haven't been sent. */
export async function logOut() {
  const session = currentSession();
  if (!session) return;
  // Books from before they logged in were never in the queue, if the sync that should have sent them failed.
  const allSent = LISTS.every(list => getValue(syncedAs(session.uid, list), 0) > 0);
  await (allSent ? sendWaiting() : sync());
  keepSession(null);
  clearLoved();
  clearOpened();
  // Without a connection, the next sync does this.
  await anySession().catch(() => {});
}

/* ---- What went wrong ---- */

/** "WEAK_PASSWORD : Password should be at least 6 characters" is WEAK_PASSWORD. */
function codeOf(error: unknown): string {
  return (error instanceof HttpError && /"message":\s*"([A-Z_]+)/.exec(error.body)?.[1]) || '';
}

const WRONG = 'That email or password is wrong. Check both, or tap "Forgot password?" to choose a new one.';
const SIGNED_OUT = 'Your last sign-in has run out. Please log in again.';
const CLOSED = "Accounts of this kind aren't switched on for this app.";
const PROBLEMS: Record<string, string> = {
  EMAIL_EXISTS: 'There is already an account with this email. Log in instead.',
  EMAIL_NOT_FOUND: 'No account has this email. Check the spelling, or create an account.',
  INVALID_LOGIN_CREDENTIALS: WRONG,
  INVALID_PASSWORD: WRONG,
  INVALID_EMAIL: "That email address doesn't look right. Check the spelling.",
  MISSING_EMAIL: 'Enter your email first.',
  MISSING_PASSWORD: 'Enter your password first.',
  WEAK_PASSWORD: 'That password is too easy to guess. Use at least six characters.',
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'That password is too simple. Make it longer, with numbers and capitals.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'That was a lot of tries. Wait a few minutes, then try again.',
  RESET_PASSWORD_EXCEED_LIMIT: 'Several reset links have been sent already. Look in your inbox, or try again later.',
  USER_DISABLED: 'This account has been switched off. Ask whoever runs the app about it.',
  USER_NOT_FOUND: SIGNED_OUT,
  TOKEN_EXPIRED: SIGNED_OUT,
  INVALID_ID_TOKEN: SIGNED_OUT,
  INVALID_REFRESH_TOKEN: SIGNED_OUT,
  CREDENTIAL_TOO_OLD_LOGIN_AGAIN: SIGNED_OUT,
  OPERATION_NOT_ALLOWED: CLOSED,
  PASSWORD_LOGIN_DISABLED: CLOSED,
  ADMIN_ONLY_OPERATION: CLOSED,
};

export function describeAuthError(error: unknown): string {
  // An answer that isn't JSON comes from something in between, such as a hotel's own log-in page.
  if (!(error instanceof HttpError)) return "Can't connect right now. Check your connection, then try again.";
  if (error.status >= 500) return 'The service for accounts is having trouble. Try again in a few minutes.';
  return PROBLEMS[codeOf(error)] ?? "That didn't work. Try again in a moment.";
}

/* ---- Firestore ---- */

/** `path` is what follows "documents/". Reads and writes as whoever is signed in, or as nobody. */
export async function firestore(path: string, init: RequestInit = {}): Promise<string> {
  if (!firebase) throw new Error('This app was built without accounts.');
  const token = await freshToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const documents = `${FIRESTORE_URL}/projects/${firebase.projectId}/databases/(default)/documents`;
  return request(`${documents}/${path}`, { ...init, headers });
}

/* ---- What is waiting to be sent ---- */

type List = 'loved' | 'opened';
const LISTS: readonly List[] = ['loved', 'opened'];

interface Change {
  /** Whose it is, as nobody else's account should get it. */
  uid: string;
  list: List;
  itemId: string;
  /** Null for a book that was taken off the list. */
  item: KeptItem | null;
}

const isChange = (value: Partial<Change> | null) =>
  Boolean(value?.uid && value.itemId && LISTS.includes(value.list!) && value.item !== undefined);

let outbox: Change[] = accountsEnabled ? getValue<Change[]>('outbox', []).filter(isChange) : [];
/** Every book that was changed since the app opened, in order. */
const touched: string[] = [];

const nameOf = ({ uid, list, itemId }: Omit<Change, 'item'>) => `${uid}/${list}/${itemId}`;

function keepOutbox(changes: Change[]) {
  outbox = changes;
  setValue('outbox', changes);
}

function queue(changes: Change[]) {
  if (changes.length === 0) return;
  const names = changes.map(nameOf);
  const replaced = new Set(names);
  keepOutbox([...outbox.filter(change => !replaced.has(nameOf(change))), ...changes]);
  touched.push(...names);
}

const nextChange = () => outbox.find(({ uid }) => uid === currentSession()?.uid);

const sendNext = shared(async () => {
  const change = nextChange();
  if (!change) return;
  await send(change);
  // If the same book was changed again meanwhile, that change is another one, and stays.
  keepOutbox(outbox.filter(other => other !== change));
});

/** However many ask for this, there's one change on its way at a time, and they go in order. */
async function sendWaiting() {
  while (nextChange()) await sendNext();
}

async function send({ uid, list, itemId, item }: Change) {
  // Asked for here so that a sign-in that fails isn't taken for a change that is refused.
  await freshToken();
  const path = `readers/${uid}/${list}/${encodeURIComponent(itemId)}`;
  try {
    if (item) await firestore(path, { method: 'PATCH', body: JSON.stringify({ fields: toFields(item) }) });
    else await firestore(path, { method: 'DELETE' });
  } catch (error) {
    // What the server can't make sense of today it won't tomorrow, and it would hold up everything behind it.
    const isRefused = error instanceof HttpError && error.status === 400 && error.body.includes('INVALID_ARGUMENT');
    if (!isRefused) throw error;
  }
}

const toFields = ({ itemId, title, creator, mediaType, coverArt, createdAt }: KeptItem) =>
  encodeFields({ itemId, title, creator, mediaType, coverArt, createdAt });

function fromDocument({ name, fields }: FirestoreDocument): KeptItem {
  const { title, creator, mediaType, coverArt, createdAt } = decodeFields(fields);
  return {
    itemId: name.slice(name.lastIndexOf('/') + 1),
    title: String(title ?? ''),
    creator: creator ? String(creator) : null,
    mediaType: mediaType ? String(mediaType) : null,
    coverArt: String(coverArt ?? ''),
    createdAt: Number(createdAt) || 0,
  };
}

/** Without a session there's nothing to do yet: the first sync sends everything the phone has. */
function passOn(list: List, books: Pick<Change, 'itemId' | 'item'>[]) {
  const session = currentSession();
  if (!session) return;
  queue(books.map(({ itemId, item }) => ({ uid: session.uid, list, itemId, item })));
  // What can't be sent now goes with the next change, or at the next start.
  sendWaiting().catch(() => {});
}

/* ---- Keeping devices the same ---- */

const syncedAs = (uid: string, list: List) => `synced:${uid}:${list}`;

/** Sends what is waiting, then takes what other devices have added or removed. */
export async function sync() {
  if (!accountsEnabled) return;
  const { uid } = await anySession();
  await sendWaiting();
  for (const list of LISTS) await syncList(uid, list);
}

async function syncList(uid: string, list: List) {
  const lastSync = getValue(syncedAs(uid, list), 0);
  const started = Date.now();
  const alreadyTouched = touched.length;
  const there = await fetchList(uid, list);
  if (currentSession()?.uid !== uid) return;

  // What someone changed while the list was on its way is newer than the list, and is in the queue.
  const justTouched = new Set(touched.slice(alreadyTouched));
  const isSettled = ({ itemId }: KeptItem) => !justTouched.has(nameOf({ uid, list, itemId }));
  const here = new Map(keptItems(list).map(item => [item.itemId, item]));
  for (const item of [...there.values()].filter(isSettled)) {
    // Another phone's clock may be ahead. Left like that, the book would look as if it had been added after this sync.
    const createdAt = Math.min(item.createdAt, started);
    if (createdAt > (here.get(item.itemId)?.createdAt ?? -1)) restoreKept(list, { ...item, createdAt });
  }
  const onlyHere = [...here.values()].filter(item => !there.has(item.itemId) && isSettled(item));
  const remove = list === 'loved' ? removeLoved : removeOpened;
  for (const { itemId } of onlyHere.filter(item => item.createdAt <= lastSync)) remove(itemId);
  const added = onlyHere.filter(item => item.createdAt > lastSync);
  queue(added.map(item => ({ uid, list, itemId: item.itemId, item })));
  await sendWaiting();
  setValue(syncedAs(uid, list), started);
}

async function fetchList(uid: string, list: List): Promise<Map<string, KeptItem>> {
  const items = new Map<string, KeptItem>();
  let next = '';
  do {
    const query = next ? `pageSize=300&pageToken=${encodeURIComponent(next)}` : 'pageSize=300';
    const answer = JSON.parse(await firestore(`readers/${uid}/${list}?${query}`)) as {
      documents?: FirestoreDocument[];
      nextPageToken?: string;
    };
    for (const document of answer.documents ?? []) {
      const item = fromDocument(document);
      items.set(item.itemId, item);
    }
    next = answer.nextPageToken ?? '';
  } while (next);
  return items;
}

/* ---- Books ---- */

/** As the phone has it, with the time it was added. */
const kept = (list: List, item: Item): KeptItem =>
  keptItems(list).find(({ itemId }) => itemId === item.itemId) ?? { ...item, createdAt: Date.now() };

export function setLoved(item: Item, on: boolean) {
  const { itemId } = item;
  if (on) {
    addLoved(item);
    arrived(sideOf(item.mediaType));
  } else {
    removeLoved(itemId);
  }
  passOn('loved', [{ itemId, item: on ? kept('loved', item) : null }]);
}

export function markOpened(item: Item) {
  addOpened(item);
  passOn('opened', [{ itemId: item.itemId, item: kept('opened', item) }]);
}

export const forgetOpened = (itemId: string) => forgetAllOpened([{ itemId }]);

/** Forgets the books given, or every one that was opened. */
export function forgetAllOpened(items?: readonly { itemId: string }[]) {
  const forgotten = items ?? keptItems('opened');
  if (items) items.forEach(({ itemId }) => removeOpened(itemId));
  else clearOpened();
  passOn(
    'opened',
    forgotten.map(({ itemId }) => ({ itemId, item: null })),
  );
}
