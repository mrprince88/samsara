import { create } from 'zustand';
import { APP_VERSION_CODE } from '../config';
import { getValue, setValue } from '../data/db';
import { decodeFields, type FirestoreDocument } from '../data/firestoreValue';
import { accountsEnabled, firestore } from './account';

export interface Notice {
  id: string;
  heading: string;
  body: string;
  /** Where "yes" leads, or nothing. */
  link: string;
  yes: string;
  no: string;
  /** Whether it stops people until they answer, or only passes by. */
  asks: boolean;
}

export type Update = 'none' | 'offered' | 'needed';

export const useNotices = create<{ update: Update; notice: Notice | null }>(() => ({ update: 'none', notice: null }));

/** These documents are typed by hand, so nothing about them is certain. */
const listOf = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
const textOf = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim());

export function updateNeeded(rules: Record<string, unknown>, version: number): Update {
  // A rule that isn't there becomes NaN, which nothing is less than.
  if (version < Number(rules.oldest) || listOf(rules.broken).includes(String(version))) return 'needed';
  return version < Number(rules.newest) ? 'offered' : 'none';
}

export function toNotice(data: Record<string, unknown>): Notice | null {
  if (data.showing !== true) return null;
  const heading = textOf(data.heading);
  const body = textOf(data.body);
  return {
    // It has to be told apart from the next one somehow, or that one would count as seen.
    id: textOf(data.id) || `${heading}\n${body}`,
    heading,
    body,
    link: textOf(data.link),
    yes: textOf(data.yes),
    no: textOf(data.no),
    asks: data.asks === true,
  };
}

const seen = () => getValue<string[]>('noticesSeen', []);

async function read(name: string): Promise<Record<string, unknown>> {
  return decodeFields((JSON.parse(await firestore(`notices/${name}`)) as FirestoreDocument).fields);
}

async function checkVersion() {
  useNotices.setState({ update: updateNeeded(await read('version'), APP_VERSION_CODE) });
}

async function checkMessage() {
  const notice = toNotice(await read('message'));
  useNotices.setState({ notice: notice && !seen().includes(notice.id) ? notice : null });
}

/** Most projects never publish either document, so one that can't be read is nothing to speak of. */
export async function checkNotices() {
  if (!accountsEnabled) return;
  await Promise.all([checkVersion().catch(() => {}), checkMessage().catch(() => {})]);
}

export function noticeSeen(id: string) {
  if (!seen().includes(id)) setValue('noticesSeen', [...seen(), id]);
  useNotices.setState(({ notice }) => (notice?.id === id ? { notice: null } : {}));
}
