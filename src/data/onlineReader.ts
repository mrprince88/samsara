import { withoutExtension } from './mappers';

/** Pages count from 1 here and from 0 in archive.org's addresses. */
export function onlineReaderUrl(itemId: string, fileName: string | null, page: number): string {
  const parts = [itemId, ...(fileName ? [withoutExtension(fileName)] : [])].map(encodeURIComponent);
  // Without a page the reader chooses where to begin, and that's seldom the first one.
  parts.push('page', `n${Math.max(page, 1) - 1}`);
  return `https://archive.org/details/${parts.join('/')}/mode/1up?view=theater`;
}

/** The archive's own addresses, and nobody else's that only look like them. */
export const isArchive = (url: string) => /^https:\/\/(?:[\w-]+\.)*archive\.org(?:[/?#]|$)/i.test(url);

/** Where somebody is in the archive's reader. Pages count from 1. */
export interface OnlinePlace {
  page: number;
  /** The last of those on the screen. */
  last: number;
  pages: number;
}

/**
 * Has the archive's reader say which pages it shows, each time others come. Its address can't be used for that: it gives
 * the number printed on a page, if there's one. Nor can the catalogue, which also counts pages that were left out.
 */
export const watchPages = `(function () {
  if (window.top !== window || window.samsaraPages) return;
  window.samsaraPages = true;
  var said = '';
  setInterval(function () {
    try {
      var reader = window.br, book = reader && reader.book;
      if (!book || !window.ReactNativeWebView) return;
      var pages = book.getNumLeafs(), at = reader.currentIndex();
      var shown = (reader.displayedIndices || []).concat(at);
      var whole = true;
      for (var i = 0; whole && i < pages; i++) whole = book.getPage(i).isViewable !== false;
      var now = JSON.stringify({ page: at + 1, last: Math.max.apply(null, shown) + 1, pages: pages, whole: whole });
      if (now !== said) window.ReactNativeWebView.postMessage((said = now));
    } catch (error) {}
  }, 700);
})();
true;`;

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

/**
 * Null if it makes no sense, or comes from another website. So is a book that has yet to be borrowed: of that only a few
 * pages can be seen, and the next one after them is its back cover.
 */
export function onlinePlaceOf(data: string, from: string): OnlinePlace | null {
  if (!isArchive(from)) return null;
  try {
    const { page, last, pages, whole } = JSON.parse(data) as Partial<OnlinePlace & { whole: boolean }>;
    if (whole !== true || !isCount(page) || !isCount(last) || !isCount(pages)) return null;
    return page <= last && last <= pages ? { page, last, pages } : null;
  } catch {
    return null;
  }
}
