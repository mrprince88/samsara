import type { NavigationProp, NavigatorScreenParams, RouteProp } from '@react-navigation/native';
import type { Collection } from '../data/ours';
import type { Item, LookupField, SearchSide } from '../data/types';
import type { HeardAt } from '../state/together';
import type { Subject } from '../theme/subjects';

/** The parts of each home, by the names at its top. */
export type ReadPart = 'Books' | 'Comics' | 'Articles';
export type ListenPart = 'Audiobooks' | 'Radio' | 'Podcasts';
export type WatchPart = 'Films' | 'Shows' | 'Documentaries' | 'Talks';
/** Those with something that can be begun, and kept on the phone. */
export type OwnPart = 'Books' | 'Comics' | 'Audiobooks' | 'Radio';
export type HomePart = ReadPart | ListenPart | WatchPart;

export type TabStackParams = {
  Today: undefined;
  /** `at` has a part that's asked for from elsewhere count as new. */
  Read: { part?: ReadPart; at?: number; curated?: boolean } | undefined;
  Listen: { part?: ListenPart; at?: number } | undefined;
  Watch: { part?: WatchPart; at?: number } | undefined;
  /** All the curated lists of books together. */
  CuratedBooks: undefined;
  /** All the curated comics, at first only one of their categories. */
  CuratedComics: { section?: string } | undefined;
  /** One of the curated lists, at first only a section of it. */
  List: { list: string; section?: string };
  /** One thing on a curated list. */
  Entry: { id: string };
  /** What's bookmarked, what's begun, and the curated lists. */
  Yours: undefined;
  /** All that's bookmarked, or at first only what belongs to one part of a home. */
  Bookmarked: { part?: HomePart } | undefined;
  /** All that's completed. */
  Completed: undefined;
  /** Everything that was highlighted, book by book. */
  Highlights: undefined;
  Subject: { subject: Subject };
  Article: { id: string };
  /** Everything of yours in one part of the app. */
  Mine: { part: OwnPart };
  /** Everything on one of the shelves the app put together itself. `sides`: all that's in Hindi, to read or to hear. */
  All: { shelf: Collection; sides?: true };
  /**
   * Words to look for, and where: anywhere, unless `by` says. `away`: asked from another tab, where back leads. `runs`:
   * it's being looked for already.
   */
  Search:
    | { for?: string; by?: LookupField; side?: SearchSide; at?: number; away?: boolean; runs?: boolean }
    | undefined;
  ItemDetail: { itemId: string; known?: Item };
  /** All that's known of a book. */
  Description: { itemId: string; known?: Item };
  Files: { itemId: string };
  Summary: { itemId: string };
};

export type TabParams = {
  TodayTab: NavigatorScreenParams<TabStackParams> | undefined;
  ReadTab: NavigatorScreenParams<TabStackParams> | undefined;
  ListenTab: NavigatorScreenParams<TabStackParams> | undefined;
  /** Only there for whoever has curated lists. */
  WatchTab: NavigatorScreenParams<TabStackParams> | undefined;
  SearchTab: NavigatorScreenParams<TabStackParams> | undefined;
};

/** A place to look at, without losing one's own. `at` tells one time from the next. */
export interface LookAt {
  block: number;
  /** How many letters come before it there. */
  from: number;
  at: number;
}

export type RootParams = {
  Tabs: NavigatorScreenParams<TabParams> | undefined;
  Player: undefined;
  /** With `itemId`, it opens straight from the archive when the device has no copy. */
  Reader: { fileId: string; itemId?: string; heard?: HeardAt; follow?: number; look?: LookAt };
  OnlineReader: { itemId: string; fileId: string };
  Web: { url: string; title?: string };
  Profile: undefined;
  Login: undefined;
};

export type AllParams = RootParams & TabStackParams;
export type Nav = NavigationProp<AllParams>;
export type Route<T extends keyof AllParams> = RouteProp<AllParams, T>;
