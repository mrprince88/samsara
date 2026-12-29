import { withoutExtension } from './mappers';

/** Pages count from 1 here and from 0 in archive.org's addresses. */
export function onlineReaderUrl(itemId: string, fileName: string | null, page: number): string {
  const parts = [itemId, ...(fileName ? [withoutExtension(fileName)] : [])].map(encodeURIComponent);
  // Without a page the reader chooses where to begin, and that's seldom the first one.
  parts.push('page', `n${Math.max(page, 1) - 1}`);
  return `https://archive.org/details/${parts.join('/')}/mode/1up?view=theater`;
}

/** The page an archive.org reader address points at, or null if it isn't on one. */
export function onlinePageOf(url: string): number | null {
  const leaf = /^https?:\/\/(?:www\.)?archive\.org\/(?:details|stream)\/.+?[/#]page\/n(\d+)(?![^/?#])/.exec(url)?.[1];
  return leaf ? Number(leaf) + 1 : null;
}
