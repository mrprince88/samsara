import { useMemo, useSyncExternalStore } from 'react';
import { open, type DB, type Scalar, type SQLBatchTuple } from '@op-engineering/op-sqlite';

/** 'books' holds what a list shows of each book, and 'cover_look' what covers look like. */
export type Table = 'books' | 'cover_look' | (string & {});

/**
 * Each entry takes the file from one layout to the next, and `user_version` counts how many it has had. An entry
 * that has been released is never changed: a new layout is a new entry.
 */
const LAYOUTS = [
  [
    // Nearly everything is asked for by its id, so the rows are kept in that order and found in one step.
    `CREATE TABLE books (itemId TEXT PRIMARY KEY, title TEXT NOT NULL, creator TEXT, mediaType TEXT, seconds INTEGER,
      year TEXT, pages INTEGER, downloads INTEGER NOT NULL, rating REAL, adult INTEGER NOT NULL, language TEXT,
      plain TEXT NOT NULL, people TEXT NOT NULL) WITHOUT ROWID`,
    'CREATE INDEX books_plain ON books (plain, mediaType)',
    // Names are looked for in the middle of the text, which means reading all of them, but only them.
    'CREATE INDEX books_people ON books (people)',
    'CREATE INDEX books_length ON books (mediaType, seconds)',
    'CREATE TABLE details (itemId TEXT PRIMARY KEY, title TEXT NOT NULL, coverArt TEXT NOT NULL, work TEXT, json TEXT NOT NULL)',
    'CREATE TABLE works (work TEXT PRIMARY KEY, about TEXT NOT NULL)',
    `CREATE TABLE files (fileId TEXT PRIMARY KEY, itemId TEXT NOT NULL, place INTEGER NOT NULL, name TEXT NOT NULL,
      title TEXT NOT NULL, extension TEXT NOT NULL, format TEXT NOT NULL, creator TEXT, size INTEGER NOT NULL,
      seconds INTEGER NOT NULL, url TEXT NOT NULL) WITHOUT ROWID`,
    'CREATE INDEX files_item ON files (itemId, place)',
    ...['loved', 'opened'].map(
      name => `CREATE TABLE ${name} (itemId TEXT PRIMARY KEY, title TEXT NOT NULL, creator TEXT, mediaType TEXT,
        coverArt TEXT NOT NULL, createdAt INTEGER NOT NULL)`,
    ),
    'CREATE TABLE places (fileId TEXT PRIMARY KEY, page INTEGER NOT NULL, pages INTEGER NOT NULL) WITHOUT ROWID',
    'CREATE TABLE past_searches (words TEXT PRIMARY KEY, term TEXT NOT NULL, filters TEXT NOT NULL, kinds TEXT NOT NULL)',
    'CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    'CREATE TABLE cover_look (picture TEXT PRIMARY KEY, look TEXT NOT NULL) WITHOUT ROWID',
  ],
  [
    // `plain` is what a search looks through.
    `CREATE TABLE articles (id TEXT PRIMARY KEY, title TEXT NOT NULL, about TEXT NOT NULL, link TEXT NOT NULL,
      subject TEXT, source TEXT NOT NULL, at INTEGER NOT NULL, picture TEXT, plain TEXT NOT NULL) WITHOUT ROWID`,
    'CREATE INDEX articles_subject ON articles (subject, at)',
    // What someone did with an article: when they saved it, and how much of it they've read, from 0 to 1.
    'CREATE TABLE article_marks (id TEXT PRIMARY KEY, savedAt INTEGER, part REAL NOT NULL DEFAULT 0) WITHOUT ROWID',
    'CREATE TABLE article_texts (id TEXT PRIMARY KEY, json TEXT NOT NULL, at INTEGER NOT NULL)',
  ],
  [
    // 1 if it's known to be somebody reading, or a play. A search used to bring music and podcasts along.
    'ALTER TABLE books ADD COLUMN aloud INTEGER',
    `UPDATE books SET aloud = 1 WHERE mediaType = 'audio'
      AND (itemId LIKE '%librivox%' OR title LIKE '%audiobook%' OR title LIKE '%audio book%')`,
  ],
  [
    // What someone marked in a book. The id is when they did, and `quote` finds the words again if they have moved.
    `CREATE TABLE marks (id INTEGER PRIMARY KEY, fileId TEXT NOT NULL, itemId TEXT NOT NULL, block INTEGER NOT NULL,
      starts INTEGER NOT NULL, ends INTEGER NOT NULL, quote TEXT NOT NULL, note TEXT NOT NULL, color INTEGER NOT NULL,
      chapter TEXT NOT NULL)`,
    'CREATE INDEX marks_file ON marks (fileId, block, starts)',
  ],
  [
    // They're called highlights, and may end in another paragraph than they begin in.
    'ALTER TABLE marks RENAME TO highlights',
    'ALTER TABLE highlights ADD COLUMN lastBlock INTEGER NOT NULL DEFAULT 0',
    'UPDATE highlights SET lastBlock = block',
  ],
  [
    // The curated lists of what to read, hear and watch. `place` is the order they were written down in.
    `CREATE TABLE entries (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, creator TEXT, cover TEXT,
      colour TEXT, score REAL, year INTEGER, pages INTEGER, episodes INTEGER, actors TEXT, links TEXT NOT NULL,
      plain TEXT NOT NULL) WITHOUT ROWID`,
    `CREATE TABLE entry_places (list TEXT NOT NULL, section TEXT NOT NULL, place INTEGER NOT NULL, id TEXT NOT NULL,
      kind TEXT NOT NULL, PRIMARY KEY (list, place)) WITHOUT ROWID`,
    'CREATE INDEX entry_places_id ON entry_places (id)',
    // What's bookmarked has the mark 'next'. It stays when the entry goes, as it may come back.
    'CREATE TABLE entry_marks (id TEXT PRIMARY KEY, mark TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID',
    // The archive's free copies of a book, to read and to hear. Null for what was looked for and isn't there.
    `CREATE TABLE entry_copies (id TEXT PRIMARY KEY, read TEXT, listen TEXT, at INTEGER NOT NULL) WITHOUT ROWID`,
  ],
  [
    // Texts used to be kept without their links, and code as if it were a paragraph. They're fetched again when opened.
    "DELETE FROM article_texts WHERE json <> 'null'",
  ],
  [
    // What someone is done with. `item` is what's known of a book or a recording of the archive's, and null for what
    // the phone knows by its id: an entry of the curated lists, or an article.
    'CREATE TABLE completed (id TEXT PRIMARY KEY, item TEXT, at INTEGER NOT NULL) WITHOUT ROWID',
  ],
];

function bringUpToDate(db: DB) {
  const version = Number(db.executeSync('PRAGMA user_version').rows[0].user_version);
  if (version >= LAYOUTS.length) return;
  db.executeSync('BEGIN');
  try {
    for (const statement of LAYOUTS.slice(version).flat()) db.executeSync(statement);
    db.executeSync(`PRAGMA user_version = ${LAYOUTS.length}`);
    db.executeSync('COMMIT');
  } catch (error) {
    db.executeSync('ROLLBACK');
    throw error;
  }
}

let opened: DB | null = null;

function database(): DB {
  if (opened) return opened;
  const db = open({ name: 'library.db' });
  db.executeSync('PRAGMA journal_mode = WAL');
  db.executeSync('PRAGMA synchronous = NORMAL');
  bringUpToDate(db);
  opened = db;
  return db;
}

/* ---- Reading and writing ---- */

export const placeholders = (count: number) => Array(count).fill('?').join(',');

export function all<T>(sql: string, params: Scalar[] = []): T[] {
  return database().executeSync(sql, params).rows as T[];
}

export function first<T>(sql: string, params: Scalar[] = []): T | null {
  return all<T>(sql, params)[0] ?? null;
}

export function write(table: Table, sql: string, params: Scalar[] = []) {
  database().executeSync(sql, params);
  announce([table]);
}

/** Bulk writes run off the JS thread and announce themselves once, at the end. */
export async function writeBatch(tables: readonly Table[], commands: SQLBatchTuple[]) {
  if (commands.length === 0) return;
  await database().executeBatch(commands);
  announce(tables);
}

export function getValue<T>(key: string, fallback: T): T {
  const kept = first<{ value: string }>('SELECT value FROM kv WHERE key = ?', [key]);
  if (!kept) return fallback;
  try {
    return JSON.parse(kept.value) as T;
  } catch {
    return fallback;
  }
}

export function setValue(key: string, value: unknown) {
  write('kv', 'INSERT OR REPLACE INTO kv VALUES (?,?)', [key, JSON.stringify(value ?? null)]);
}

/* ---- Results that stay up to date ---- */

/** How often each table has been written since the app started. */
const writes = new Map<Table, number>();
const watchers = new Set<{ tables: readonly Table[]; tell: () => void }>();

function announce(tables: readonly Table[]) {
  for (const table of tables) writes.set(table, (writes.get(table) ?? 0) + 1);
  for (const { tables: watched, tell } of [...watchers]) if (watched.some(table => tables.includes(table))) tell();
}

/** Whether two results say the same. A list that nothing happened to needn't be drawn again. */
function alike(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (a instanceof Map && b instanceof Map) {
    return a.size === b.size && [...a].every(([key, value]) => b.has(key) && alike(value, b.get(key)));
  }
  const [one, other] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(one);
  return keys.length === Object.keys(other).length && keys.every(key => alike(one[key], other[key]));
}

function liveResult<T>(tables: readonly Table[], read: () => T) {
  const countWrites = () => tables.reduce((sum, table) => sum + (writes.get(table) ?? 0), 0);
  let last: { result: T; at: number } | null = null;
  return {
    subscribe: (tell: () => void) => {
      const watcher = { tables, tell };
      watchers.add(watcher);
      return () => {
        watchers.delete(watcher);
      };
    },
    current: (): T => {
      const at = countWrites();
      if (last?.at === at) return last.result;
      const result = read();
      last = { result: last && alike(last.result, result) ? last.result : result, at };
      return last.result;
    },
  };
}

/** Runs a synchronous read and repeats it whenever one of its tables changes. */
export function useLive<T>(tables: readonly Table[], read: () => T, deps: readonly unknown[]): T {
  'use no memo';
  // What `read` depends on is for the caller to say.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const live = useMemo(() => liveResult(tables, read), deps);
  return useSyncExternalStore(live.subscribe, live.current);
}
