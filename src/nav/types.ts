import type { NavigationProp, NavigatorScreenParams, RouteProp } from '@react-navigation/native';
import type { Collection } from '../data/ours';
import type { Item, LookupField, SearchSide, Side } from '../data/types';
import type { HeardAt } from '../state/together';
import type { Subject } from '../theme/subjects';

export type TabStackParams = {
  Read: undefined;
  Listen: undefined;
  Articles: undefined;
  Subject: { subject: Subject };
  Article: { id: string };
  /** Everything of yours on one side. */
  Mine: { side: Side };
  /** Everything on one of the shelves the app put together itself. `sides`: all that's in Hindi, to read or to hear. */
  All: { shelf: Collection; sides?: true };
  /** Words to look for, and where: anywhere, unless `by` says. `away`: asked from another tab, where back leads. */
  Search: { for?: string; by?: LookupField; side?: SearchSide; at?: number; away?: boolean } | undefined;
  ItemDetail: { itemId: string; known?: Item };
  Files: { itemId: string };
  Summary: { itemId: string };
};

export type TabParams = {
  ReadTab: NavigatorScreenParams<TabStackParams> | undefined;
  ListenTab: NavigatorScreenParams<TabStackParams> | undefined;
  ArticlesTab: NavigatorScreenParams<TabStackParams> | undefined;
  SearchTab: NavigatorScreenParams<TabStackParams> | undefined;
};

export type RootParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Player: undefined;
  /** With `itemId`, it opens straight from the archive when the device has no copy. */
  Reader: { fileId: string; itemId?: string; heard?: HeardAt; follow?: number };
  OnlineReader: { itemId: string; fileId: string };
  Web: { url: string; title?: string };
  Description: { itemId: string };
  Profile: undefined;
  Login: undefined;
};

export type AllParams = RootParams & TabStackParams;
export type Nav = NavigationProp<AllParams>;
export type Route<T extends keyof AllParams> = RouteProp<AllParams, T>;
