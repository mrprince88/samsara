import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

/** What the archive says of one item, and all its files. With a folder, it's asked only once. */
export async function filesOf(id, cache) {
  const kept = cache && join(cache, `${id}.json`);
  if (kept) {
    const text = await readFile(kept, 'utf8').catch(() => null);
    if (text) return JSON.parse(text);
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const answer = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`, {
        signal: AbortSignal.timeout(60_000),
      });
      const item = await answer.json();
      if (!item.metadata) throw new Error(`The archive has no ${id}`);
      if (kept) await writeFile(kept, JSON.stringify(item));
      return item;
    } catch (error) {
      if (attempt === 4) throw error;
      await pause(attempt * 2000);
    }
  }
}
