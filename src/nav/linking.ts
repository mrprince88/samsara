import { getStateFromPath, type LinkingOptions } from '@react-navigation/native';
import type { RootParams } from './types';

/** What a search understands. Anything else in a link is left out, so that an odd one can't break the page. */
const SEARCH_WORD = /^(?:for=.|by=(?:title|author|subject)$|side=(?:read|listen)$)/;

/** The page runs one search for each time it's given. */
function searchPath(query: string): string {
  const given = query.split('&').filter(pair => SEARCH_WORD.test(pair));
  const once = new Map(given.map(pair => [pair.slice(0, pair.indexOf('=')), pair]));
  return `search?${[...once.values(), `at=${Date.now()}`].join('&')}`;
}

/** A link as the screens below know it, or null if it leads nowhere here. */
function pathOf(link: string): string | null {
  const [, place = '', rest = ''] = /^\/*(\w+)([^#]*)/.exec(link) ?? [];
  switch (place) {
    case 'item':
    case 'details': {
      // The archive's own links often go on, to a page or a file of the book.
      const itemId = /^\/([\w.-]+)/.exec(rest)?.[1];
      return itemId ? `item/${itemId}` : null;
    }
    case 'search':
      return searchPath(rest.replace(/^\/?\??/, ''));
    case 'listen':
    case 'player':
      return place;
    default:
      return null;
  }
}

/** samsara://item/{id}, samsara://search?for=…&by=author, samsara://listen, samsara://player, and archive.org book pages. */
export const linking: LinkingOptions<RootParams> = {
  prefixes: ['samsara://', 'https://archive.org/', 'https://www.archive.org/'],
  config: {
    initialRouteName: 'Tabs',
    screens: {
      Tabs: {
        screens: {
          TodayTab: { initialRouteName: 'Today', screens: { ItemDetail: 'item/:itemId' } },
          ListenTab: { screens: { Listen: 'listen' } },
          SearchTab: { screens: { Search: { path: 'search', parse: { at: Number } } } },
        },
      },
      Player: 'player',
    },
  },
  getStateFromPath(link, options) {
    const path = pathOf(link);
    return path === null ? undefined : getStateFromPath(path, options);
  },
};
