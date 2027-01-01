import { getJson } from './http';

/** The copy that the Internet Archive keeps of a page whose website doesn't have it any more. */
export interface PageCopy {
  link: string;
  /** When it was made. */
  at: number;
}

interface Kept {
  archived_snapshots?: { closest?: { available?: boolean; status?: string; timestamp?: string } };
}

/** The newest one. Null if there's none, and an error if the archive can't be asked either. */
export async function copyOfPage(link: string, signal?: AbortSignal): Promise<PageCopy | null> {
  const answer = await getJson<Kept>(`https://archive.org/wayback/available?url=${encodeURIComponent(link)}`, signal);
  const { available, status, timestamp = '' } = answer.archived_snapshots?.closest ?? {};
  const [, year, month, day] = /^(\d{4})(\d\d)(\d\d)\d{6}$/.exec(timestamp) ?? [];
  if (!available || status !== '200' || !year) return null;
  return {
    // Without this sign the page comes with the archive's own bar on top.
    link: `https://web.archive.org/web/${timestamp}if_/${link}`,
    at: new Date(Number(year), Number(month) - 1, Number(day)).getTime(),
  };
}

/** It's the archive's own copy already. */
export const isCopy = (link: string) => /^https?:\/\/web\.archive\.org\//i.test(link);

/** Android only opens what comes over a safe connection, and nearly every website has one by now. */
export const safeLink = (link: string) => link.replace(/^http:\/\//i, 'https://');

/** What the browser shows and a page for reading can't. */
export const isPdf = (link: string) => /\.pdf(?:[?#]|$)|^https?:\/\/arxiv\.org\/pdf\//i.test(link);

/**
 * What a website answers when it doesn't have the page, or is broken. Any other refusal is its own business, and so is
 * 503, which some say to whoever they turn away.
 */
export const isGone = (status: number) => status === 404 || status === 410 || (status >= 500 && status !== 503);

/**
 * What the browser says when there's no such website any more, or none that can be trusted. One that only stays silent or
 * hangs up isn't meant: it may be turning its visitor away.
 */
export const isNowhere = (error: string) =>
  /ERR_(?:NAME_NOT_RESOLVED|CONNECTION_REFUSED|SSL_|CERT_)|^SSL error/.test(error);
