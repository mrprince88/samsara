import { CommonActions, createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Item, LookupField, SearchSide } from '../data/types';
import type { RootParams, TabParams } from './types';

export const navigationRef = createNavigationContainerRef<RootParams>();

/** Goes back to the tabs, closing whatever covers them, and on to a place inside one. */
const toTab = (params: NavigatorScreenParams<TabParams>) => {
  if (navigationRef.isReady()) navigationRef.dispatch(CommonActions.navigate('Tabs', params, { pop: true }));
};

function currentTab(): keyof TabParams {
  const tabs = navigationRef.getRootState()?.routes.find(route => route.name === 'Tabs')?.state;
  return (tabs?.routes[tabs.index ?? 0]?.name as keyof TabParams | undefined) ?? 'ReadTab';
}

/** Opens a book in whichever tab is showing. What's already known of it shows while the rest loads. */
export const openItem = (itemId: string, known?: Item) =>
  toTab({ screen: currentTab(), params: { screen: 'ItemDetail', params: { itemId, known } } });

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
