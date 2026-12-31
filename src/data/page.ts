/** What the page of an article's website tells the app. The other half is in scripts/page/page.js. */
export type PageMessage =
  /** It can be read from now on. */
  | { type: 'ready' }
  | { type: 'text'; html: string; words: number; author: string }
  /** The website asks its reader to sign in or subscribe. */
  | { type: 'notice'; why: string }
  /** There's no article on it that the reader could show. */
  | { type: 'nothing'; why: string }
  /** It has been watched long enough: the text is what everyone gets. */
  | { type: 'settled' };

const scripts: { page: string; reader: string } = require('./pageScripts.json');

/** Gets the page to say when it can be read. It does nothing the second time. */
export const startPage = scripts.page;
/** Asks the page for its text. */
export const readPage = `${scripts.reader}window.samsaraPage&&window.samsaraPage.read();true;`;

export function messageOf(data: string): PageMessage | null {
  try {
    const message = JSON.parse(data) as PageMessage;
    return typeof message?.type === 'string' ? message : null;
  } catch {
    return null;
  }
}

/** Where a page may go. Any other address is for another app, and a page nobody sees has no business opening one. */
export const mayGoTo = (url: string) => /^(?:https?:|about:)/i.test(url);

/**
 * Who sells ads and follows readers around. Nobody here has to do with subscribing or signing in, and neither do any of
 * the services that websites do that with: a website's own notices always come through. Pages are only read here, so leaving
 * these out makes them arrive sooner and tells nobody who reads what.
 */
export const AD_HOSTS: readonly string[] = [
  '2mdn.net',
  '3lift.com',
  'adform.net',
  'adnxs.com',
  'ads-twitter.com',
  'adsafeprotected.com',
  'adsrvr.org',
  'agkn.com',
  'amazon-adsystem.com',
  'bat.bing.com',
  'bidswitch.net',
  'bluekai.com',
  'casalemedia.com',
  'chartbeat.com',
  'chartbeat.net',
  'connatix.com',
  'contextweb.com',
  'criteo.com',
  'criteo.net',
  'crwdcntrl.net',
  'demdex.net',
  'doubleclick.net',
  'doubleverify.com',
  'everesttech.net',
  'fullstory.com',
  'google-analytics.com',
  'googleadservices.com',
  'googlesyndication.com',
  'gumgum.com',
  'hotjar.com',
  'id5-sync.com',
  'indexww.com',
  'krxd.net',
  'lijit.com',
  'media.net',
  'moatads.com',
  'mookie1.com',
  'omtrdc.net',
  'openx.net',
  'outbrain.com',
  'permutive.app',
  'permutive.com',
  'primis.tech',
  'pubmatic.com',
  'quantcount.com',
  'quantserve.com',
  'rlcdn.com',
  'rubiconproject.com',
  'scorecardresearch.com',
  'sharethrough.com',
  'smartadserver.com',
  'sovrn.com',
  'taboola.com',
  'teads.tv',
  'yieldmo.com',
];
