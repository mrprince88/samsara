import { CommonActions, createNavigationContainerRef, type NavigatorScreenParams } from '@react-navigation/native';
import type { Entry } from '../data/lists';
import type { Item, LookupField, SearchSide } from '../data/types';
import type { HomePart, RootParams, TabParams } from './types';

export const navigationRef = createNavigationContainerRef<RootParams>();

/** Goes back to the tabs, closing whatever covers them, and on to a place inside one. */
const toTab = (params: NavigatorScreenParams<TabParams>) => {
  if (navigationRef.isReady()) navigationRef.dispatch(CommonActions.navigate('Tabs', params, { pop: true }));
};

export function currentTab(): keyof TabParams {
  const tabs = navigationRef.getRootState()?.routes.find(route => route.name === 'Tabs')?.state;
  return (tabs?.routes[tabs.index ?? 0]?.name as keyof TabParams | undefined) ?? 'TodayTab';
}

/** The page on top, and the tab before this one. It's another place as soon as either is. */
export function whereNow(): string {
  const tabs = navigationRef.getRootState()?.routes.find(route => route.name === 'Tabs')?.state;
  const before = tabs && 'history' in tabs ? (tabs.history as { key?: string }[] | undefined)?.at(-2)?.key : '';
  return `${navigationRef.getCurrentRoute()?.key}/${before}`;
}

export const goBack = () => navigationRef.canGoBack() && navigationRef.goBack();

/** Opens a book in whichever tab is showing. What's already known of it shows while the rest loads. */
export const openItem = (itemId: string, known?: Item) =>
  toTab({ screen: currentTab(), params: { screen: 'ItemDetail', params: { itemId, known } } });

export const HOME_OF: Record<HomePart, 'Read' | 'Listen' | 'Watch'> = {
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
export const openPart = (part: HomePart, curated = false) => toTab(placeOfPart(part, curated));

function placeOfPart(part: HomePart, curated: boolean) {
  const screen = HOME_OF[part];
  const params = { screen, params: { part, curated, at: Date.now() }, pop: true };
  return { screen: `${screen}Tab`, params } as NavigatorScreenParams<TabParams>;
}

/** Has another tab built before it's gone to, so that it's there at once. */
function warm({ screen, params }: { screen?: string; params?: object }) {
  const { key } = navigationRef.getRootState()?.routes.find(route => route.name === 'Tabs')?.state ?? {};
  if (key && screen) navigationRef.dispatch({ ...CommonActions.preload(screen, params), target: key });
}
export const warmPart = (part: HomePart, curated: boolean) => warm(placeOfPart(part, curated));
export const warmSearch = () => warm({ screen: 'SearchTab' });

/** Opens something from a curated list. Essays are read like any other article. */
export const openEntry = ({ id, kind }: Pick<Entry, 'id' | 'kind'>) =>
  toTab({
    screen: currentTab(),
    params: kind === 'essay' ? { screen: 'Article', params: { id } } : { screen: 'Entry', params: { id } },
  });

/** An article is read in whichever tab is showing, too. */
export const openArticle = (id: string) => openEntry({ id, kind: 'essay' });

export const openList = (list: string, section?: string) =>
  toTab({ screen: currentTab(), params: { screen: 'List', params: { list, section } } });

/** Searches always run in the search tab. `at` makes a repeated search count as new, and `runs` says that it has begun. */
export const openSearch = (words?: string, by?: LookupField, side?: SearchSide, runs?: boolean) =>
  toTab({
    screen: 'SearchTab',
    params: {
      screen: 'Search',
      params: { for: words, by, side, runs, at: Date.now(), away: currentTab() !== 'SearchTab' },
      pop: true,
    },
  });

/** Pages that belong to a book's page, over that. */
export const openOver = (page: 'Files' | 'Summary' | 'Description', params: { itemId: string; known?: Item }) => {
  if (navigationRef.isReady()) navigationRef.dispatch(CommonActions.navigate(page, params));
};
