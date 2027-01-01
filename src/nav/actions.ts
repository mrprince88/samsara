import { CommonActions, createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Entry } from '../data/lists';
import type { Item, LookupField, SearchSide } from '../data/types';
import type { HomePart, RootParams, TabParams } from './types';

export const navigationRef = createNavigationContainerRef<RootParams>();

/** Goes back to the tabs, closing whatever covers them, and on to a place inside one. */
const toTab = (params: NavigatorScreenParams<TabParams>) => {
  if (navigationRef.isReady()) navigationRef.dispatch(CommonActions.navigate('Tabs', params, { pop: true }));
};

function currentTab(): keyof TabParams {
  const tabs = navigationRef.getRootState()?.routes.find(route => route.name === 'Tabs')?.state;
  return (tabs?.routes[tabs.index ?? 0]?.name as keyof TabParams | undefined) ?? 'TodayTab';
}

/** Opens a book in whichever tab is showing. What's already known of it shows while the rest loads. */
export const openItem = (itemId: string, known?: Item) =>
  toTab({ screen: currentTab(), params: { screen: 'ItemDetail', params: { itemId, known } } });

const PLACE: Record<HomePart, 'Read' | 'Listen' | 'Watch'> = {
  Books: 'Read',
  Comics: 'Read',
  Articles: 'Read',
  Audiobooks: 'Listen',
  Radio: 'Listen',
  Podcasts: 'Listen',
  Films: 'Watch',
  Shows: 'Watch',
  Documentaries: 'Watch',
  Talks: 'Watch',
};

/** Goes to one part of a home, as if its name had been pressed there. `curated`: to what's on the lists of it. */
export function openPart(part: HomePart, curated = false) {
  const screen = PLACE[part];
  const params = { screen, params: { part, curated, at: Date.now() }, pop: true };
  toTab({ screen: `${screen}Tab`, params } as NavigatorScreenParams<TabParams>);
}

/** Opens something from a curated list. Essays are read like any other article. */
export const openEntry = ({ id, kind }: Pick<Entry, 'id' | 'kind'>) =>
  toTab({
    screen: currentTab(),
    params: kind === 'essay' ? { screen: 'Article', params: { id } } : { screen: 'Entry', params: { id } },
  });

export const openList = (list: string, section?: string) =>
  toTab({ screen: currentTab(), params: { screen: 'List', params: { list, section } } });

/** Searches always run in the search tab. `at` makes a repeated search count as new. */
export const openSearch = (words?: string, by?: LookupField, side?: SearchSide) =>
  toTab({
    screen: 'SearchTab',
    params: {
      screen: 'Search',
      params: { for: words, by, side, at: Date.now(), away: currentTab() !== 'SearchTab' },
      pop: true,
    },
  });

/** The files of a book, over its page. */
export const openFiles = (itemId: string) =>
  navigationRef.isReady() && navigationRef.dispatch(CommonActions.navigate('Files', { itemId }));
