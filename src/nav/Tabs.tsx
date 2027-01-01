import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute, StackActions } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AllScreen } from '../screens/All';
import { DescriptionScreen } from '../screens/Description';
import { EntryScreen } from '../screens/Entry';
import { FilesScreen } from '../screens/Files';
import { HighlightsScreen } from '../screens/Highlights';
import { ItemDetailScreen } from '../screens/ItemDetail';
import { CuratedBooksScreen, CuratedComicsScreen, ListScreen } from '../screens/List';
import { ListenScreen } from '../screens/Listen';
import { MineScreen } from '../screens/Mine';
import { ReadScreen } from '../screens/Read';
import { SearchScreen } from '../screens/Search';
import { SubjectScreen } from '../screens/Subject';
import { SummaryScreen } from '../screens/Summary';
import { TodayScreen } from '../screens/Today';
import { BookmarkedScreen, CompletedScreen } from '../screens/Bookmarked';
import { WatchScreen } from '../screens/Watch';
import { YoursScreen } from '../screens/Yours';
import { useArrivals } from '../state/arrivals';
import { useOpenBook } from '../state/book';
import { useFlight } from '../state/flight';
import { useLists } from '../state/lists';
import { setFrom } from '../state/search';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { Txt } from '../ui/base';
import { DOCK_GAP, TAB_BAR, useDockHeight, useKeyboardLift, useSide } from '../ui/dock';
import { FlightHost } from '../ui/flight';
import { Icon } from '../ui/icon';
import type { IconName } from '../ui/icons';
import { useIsCovered } from '../ui/leaving';
import { MiniPlayer } from '../ui/MiniPlayer';
import { ArticleActions, useBarsAway } from '../ui/ArticleActions';
import { EntryActions } from '../ui/EntryActions';
import { Appear, Burst, glideTo, isStill, LIGHTS, MOVES, Touch, useStill } from '../ui/motion';
import { PageActions } from '../ui/PageActions';
import { between, during } from '../ui/place';
import { usePaper } from '../ui/reading';
import { SearchField } from '../ui/SearchField';
import { useScreenReader } from '../ui/voice';
import type { Item, SearchSide } from '../data/types';
import type { TabParams, TabStackParams } from './types';

const Stack = createNativeStackNavigator<TabStackParams>();
const Tab = createBottomTabNavigator<TabParams>();

const byItem = ({ params }: { params: { itemId: string } }) => params.itemId;
const byList = ({ params }: { params: { list: string; section?: string } }) => `${params.list}/${params.section ?? ''}`;
const byId = ({ params }: { params: { id: string } }) => params.id;

const CLEAR = { backgroundColor: 'transparent' };

/** Every tab can open a book on top of its own first screen. */
function tabStack(first: 'Today' | 'Read' | 'Listen' | 'Watch' | 'Search') {
  return function TabStack() {
    return (
      <Stack.Navigator
        initialRouteName={first}
        screenOptions={{
          headerShown: false,
          animation: useStill() ? 'none' : 'fade_from_bottom',
          // Every page has a ground of its own. One that goes back into what was pressed takes that along.
          contentStyle: CLEAR,
        }}
      >
        {first === 'Today' ? <Stack.Screen name="Today" component={TodayScreen} /> : null}
        {first === 'Read' ? <Stack.Screen name="Read" component={ReadScreen} /> : null}
        {first === 'Listen' ? <Stack.Screen name="Listen" component={ListenScreen} /> : null}
        {first === 'Watch' ? <Stack.Screen name="Watch" component={WatchScreen} /> : null}
        {first === 'Search' ? <Stack.Screen name="Search" component={SearchScreen} /> : null}
        <Stack.Screen name="Yours" component={YoursScreen} />
        <Stack.Screen name="Bookmarked" component={BookmarkedScreen} />
        <Stack.Screen name="Completed" component={CompletedScreen} />
        <Stack.Screen name="Mine" component={MineScreen} />
        <Stack.Screen name="Highlights" component={HighlightsScreen} />
        <Stack.Screen name="CuratedBooks" component={CuratedBooksScreen} />
        <Stack.Screen name="CuratedComics" component={CuratedComicsScreen} />
        <Stack.Screen name="List" component={ListScreen} getId={byList} />
        <Stack.Screen name="Entry" component={EntryScreen} getId={byId} />
        <Stack.Screen name="All" component={AllScreen} />
        <Stack.Screen name="Subject" component={SubjectScreen} />
        {/* It brings a browser along, so it's only loaded for whoever opens an article. */}
        <Stack.Screen name="Article" getComponent={() => require('../screens/Article').ArticleScreen} getId={byId} />
        <Stack.Screen name="ItemDetail" component={ItemDetailScreen} getId={byItem} />
        <Stack.Screen name="Description" component={DescriptionScreen} getId={byItem} />
        <Stack.Screen name="Files" component={FilesScreen} getId={byItem} />
        <Stack.Screen name="Summary" component={SummaryScreen} getId={byItem} />
      </Stack.Navigator>
    );
  };
}

const TodayTab = tabStack('Today');
const ReadTab = tabStack('Read');
const ListenTab = tabStack('Listen');
const WatchTab = tabStack('Watch');
const SearchTab = tabStack('Search');

const TABS: Record<keyof TabParams, { title: string; icon: IconName }> = {
  TodayTab: { title: 'Today', icon: 'sun' },
  ReadTab: { title: 'Read', icon: 'book' },
  ListenTab: { title: 'Listen', icon: 'audio' },
  WatchTab: { title: 'Watch', icon: 'watch' },
  SearchTab: { title: 'Search', icon: 'search' },
};

/** The tabs take the colours of the book whose page is open above them. */
function ColoredTabBar(props: BottomTabBarProps) {
  const open = useOpenBook();
  return (
    <CoverTheme itemId={open?.key} cover={open?.picture}>
      <TabBar {...props} />
    </CoverTheme>
  );
}

/** What flies from page to page is over the pages and under the bar. */
const renderBar = (props: BottomTabBarProps) => (
  <>
    <FlightHost />
    <ColoredTabBar {...props} />
  </>
);

/** One tab turns into another as the parts of a page do. */
const CHANGES = { animation: 'timing', config: { duration: LIGHTS, easing: Easing.linear } } as const;
const AT_ONCE = { animation: 'timing', config: { duration: 0 } } as const;

export function TabsScreen() {
  const { wide } = useLayout();
  const still = useStill();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  // Its place is kept while they're on their way, so the bar doesn't change under anyone's thumb.
  const hasWatch = useLists(s => s.where !== 'none');
  const isHidden = useFlight(s => s.flight?.what.kind === 'page' && s.flight.what.isTab === true);
  return (
    <Seen style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={styles.flex}>
        <Tab.Navigator
          backBehavior="history"
          screenOptions={{
            headerShown: false,
            tabBarPosition: wide ? 'left' : 'bottom',
            // What grows over a tab hides the change to another one. It's the same animation for all of them, as a page that
            // loses its own stays as it was in the middle of it.
            animation: 'fade',
            transitionSpec: still || isHidden ? AT_ONCE : CHANGES,
          }}
          tabBar={renderBar}
        >
          <Tab.Screen name="TodayTab" component={TodayTab} />
          <Tab.Screen name="ReadTab" component={ReadTab} />
          <Tab.Screen name="ListenTab" component={ListenTab} />
          {hasWatch ? <Tab.Screen name="WatchTab" component={WatchTab} /> : null}
          <Tab.Screen name="SearchTab" component={SearchTab} />
        </Tab.Navigator>
      </View>
      {wide ? (
        <View style={{ paddingBottom: Math.max(insets.bottom, DOCK_GAP), paddingTop: DOCK_GAP }}>
          <MiniPlayer />
        </View>
      ) : null}
    </Seen>
  );
}

/** Isn't drawn while a page lies over all of it. */
function Seen({ style, children }: { style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return <View style={[style, useIsCovered() && styles.covered]}>{children}</View>;
}

const EDGE = 5;

/** What a tab is called in a search that starts from it, which has its things first and leads back to it. */
const HOME: Partial<Record<string, SearchSide>> = {
  TodayTab: 'today',
  ReadTab: 'read',
  ListenTab: 'listen',
  WatchTab: 'watch',
};

/** Pages that belong to the person, and not to the tab they were opened from. */
const OWN: ReadonlySet<string> = new Set(['Yours', 'Bookmarked', 'Completed', 'Highlights', 'Mine']);

/** Closes them in a tab, with whatever was opened from there, so that the tab is itself again. */
function closeOwn(navigation: BottomTabBarProps['navigation'], tab: string) {
  const stack = navigation.getState().routes.find(({ key }) => key === tab)?.state;
  const first = stack?.routes.findIndex(({ name }) => OWN.has(name)) ?? -1;
  if (!stack?.key || first < 1) return;
  navigation.dispatch({ ...StackActions.pop(stack.routes.length - first), target: stack.key });
}

function TabBar({ state, navigation }: BottomTabBarProps) {
  const { width, wide, lying, expanded } = useLayout();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const height = useDockHeight();
  const sideWidth = useSide();
  const aside = useScreenReader();
  const arrivals = useArrivals();

  // The places share a bar, and search stands beside it. Their edges are those of the player above.
  const whole = Math.min(width - space.m * 2, 440);
  const here = state.routes[state.index];
  const searching = here.name === 'SearchTab';
  // On the search page itself, the bar gives most of its room to the field.
  const typing = searching && !wide && (getFocusedRouteNameFromRoute(here) ?? 'Search') === 'Search';
  // On the page of a book or an article it holds what can be done with it.
  const top = wide ? undefined : topOf(here);
  const book = bookOn(top);
  const article = top?.name === 'Article' ? (top.params as TabStackParams['Article']).id : null;
  const entry = top?.name === 'Entry' ? (top.params as TabStackParams['Entry']).id : null;
  const [lift, isLifted] = useKeyboardLift(typing);
  const [away, gone] = useBarsAway(Boolean(article));
  const paper = usePaper();

  const press = (route: (typeof state.routes)[number], selected: boolean) => {
    // Pressing the tab you're on takes its stack back to the start.
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    const search = route.name === 'SearchTab';
    if (!selected && !event.defaultPrevented) {
      closeOwn(navigation, route.key);
      navigation.navigate(route.name, search ? undefined : route.params);
      // Once it's out of sight, unless they're back already.
      setTimeout(() => {
        const { routes, index } = navigation.getState();
        if (routes[index].key !== here.key) closeOwn(navigation, here.key);
      }, LIGHTS * 2);
    }
    const home = HOME[here.name];
    if (search && home) setFrom(home);
  };
  const tabs = state.routes.map((route, i): OneTab => {
    const home = HOME[route.name];
    const hops = home ? arrivals[home] : 0;
    return {
      key: route.key,
      ...TABS[route.name as keyof TabParams],
      selected: state.index === i,
      hops,
      onPress: () => press(route, state.index === i),
    };
  });

  // What stands there instead of the tabs. They come back as softly as it came.
  const isOther = Boolean(book || article || entry);
  const [wasOther, setWasOther] = useState(false);
  if (isOther && !wasOther) setWasOther(true);
  const { open, isThere } = useField(typing, isOther);

  if (wide) {
    return (
      <View
        accessibilityRole="tablist"
        style={[
          styles.side,
          {
            width: sideWidth,
            gap: lying ? 0 : expanded ? space.xs : space.s,
            paddingTop: insets.top + (lying ? 0 : space.l),
            paddingLeft: insets.left,
            backgroundColor: colors.background,
            borderColor: colors.border,
          },
        ]}
      >
        {tabs.map(tab => {
          const color = tab.selected ? colors.onPrimary : colors.text;
          return (
            <Touch
              key={tab.key}
              {...spoken(tab)}
              onPress={tab.onPress}
              style={[
                expanded ? styles.drawerTab : styles.railTab,
                lying && styles.lowTab,
                tab.selected && { backgroundColor: colors.primary },
              ]}
            >
              <TabIcon icon={tab.icon} color={color} selected={tab.selected} hops={tab.hops} />
              {lying && !expanded ? null : (
                <Txt
                  kind={expanded ? 'item' : 'small'}
                  maxFontSizeMultiplier={expanded ? undefined : 1.3}
                  style={[{ color }, tab.selected && styles.selected]}
                >
                  {tab.title}
                </Txt>
              )}
            </Touch>
          );
        })}
      </View>
    );
  }
  const search = tabs[tabs.length - 1];
  // The bars step aside for whoever reads an article, and lie on its paper. What moves them has to stay in charge when the
  // article closes: with a plain number in its place they'd be left the way they were at that moment, out of sight.
  const down = away.interpolate({ inputRange: [0, 1], outputRange: [0, 40] });
  const under = article ? paper.color : colors.background;
  return (
    <Animated.View
      importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'}
      pointerEvents={gone ? 'none' : 'box-none'}
      style={[
        aside ? [styles.below, { backgroundColor: colors.background }] : styles.dock,
        {
          paddingBottom: Math.max(insets.bottom, DOCK_GAP),
          opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ translateY: Animated.add(lift, down) }],
        },
      ]}
    >
      {/* The page fades out under the bars instead of being cut off by them. */}
      {aside ? null : (
        <View
          pointerEvents="none"
          style={[
            styles.shade,
            {
              height: height + 28,
              backgroundImage: `linear-gradient(180deg, ${under}00 0%, ${under}E6 45%, ${under} 100%)`,
            },
          ]}
        />
      )}
      {/* Over a keyboard there's little room, and what's being typed needs all of it. */}
      {isLifted ? null : <MiniPlayer />}
      <View style={{ height: TAB_BAR }}>
        {book ? (
          <Appear key={book.itemId} style={[styles.bar, { width: whole }]}>
            <PageActions item={book} style={styles.flex} />
          </Appear>
        ) : null}
        {article ? (
          <Appear key={article} style={[styles.bar, { width: whole }]}>
            <ArticleActions id={article} style={styles.flex} />
          </Appear>
        ) : null}
        {entry ? (
          <Appear key={entry} style={[styles.bar, { width: whole }]}>
            <EntryActions id={entry} style={styles.flex} />
          </Appear>
        ) : null}
        {isOther ? null : (
          <Appear atOnce={!wasOther} style={styles.bar}>
            <Animated.View
              accessibilityRole="tablist"
              importantForAccessibility={typing ? 'no-hide-descendants' : 'auto'}
              pointerEvents={typing ? 'none' : 'auto'}
              // The field lies over them, and its round ends would let them show.
              style={[styles.row, { opacity: during(open, 0.9, 1, 1, 0) }]}
            >
              <Places tabs={tabs.slice(0, -1)} width={whole - TAB_BAR - DOCK_GAP} />
              <Touch
                {...spoken(search)}
                onPress={search.onPress}
                style={[
                  styles.search,
                  {
                    borderColor: colors.border,
                    backgroundColor: search.selected ? colors.primary : colors.surface,
                  },
                ]}
              >
                <TabIcon
                  icon={search.icon}
                  color={search.selected ? colors.onPrimary : colors.text}
                  selected={search.selected}
                  hops={0}
                />
              </Touch>
            </Animated.View>
            {isThere ? <SearchBar open={open} leaving={!typing} whole={whole} /> : null}
          </Appear>
        )}
      </View>
    </Animated.View>
  );
}

interface OneTab {
  key: string;
  title: string;
  icon: IconName;
  selected: boolean;
  /** Goes up each time something is put behind it. */
  hops: number;
  onPress: () => void;
}

const spoken = ({ title, selected }: OneTab) =>
  ({
    accessibilityLabel: title,
    accessibilityRole: 'tab',
    accessibilityState: { selected },
    testID: `tab_${title}`,
  } as const);

/** How much wider the open tab is than the others, and what an icon and the gap beside it take. */
const GROWN = 2.4;
const ICON = 24;
const NARROWEST = 48;

/** How wide their names were. The bar comes back from every page, and its icons shouldn't look for their places anew. */
let measured: { fontScale: number; names: Record<string, number> } = { fontScale: 0, names: {} };

/**
 * The places to go. The one that's open has room for its name, and the others are only their icons, so that
 * nothing is squeezed on a narrow phone.
 */
function Places({ tabs, width }: { tabs: readonly OneTab[]; width: number }) {
  const colors = useColors();
  const { fontScale } = useLayout();
  const [names, setNames] = useState(() => (measured.fontScale === fontScale ? measured.names : {}));
  useEffect(() => {
    measured = { fontScale, names };
  }, [fontScale, names]);
  const open = tabs.findIndex(tab => tab.selected);
  const inner = width - EDGE * 2;
  const closed = open < 0 ? inner / tabs.length : Math.max(NARROWEST, inner / (tabs.length - 1 + GROWN));
  const opened = inner - closed * (tabs.length - 1);
  // The mark is as wide as an open tab, also while there's none.
  const mark = open < 0 ? inner - Math.max(NARROWEST, inner / (tabs.length - 1 + GROWN)) * (tabs.length - 1) : opened;
  const startOf = (i: number) => i * closed + (open >= 0 && i > open ? opened - closed : 0);
  return (
    <View style={[styles.sides, { width, backgroundColor: colors.surface, borderColor: colors.border }]}>
      <PlaceMark at={open < 0 ? null : startOf(open)} width={mark} />
      {tabs.map((tab, i) => {
        const across = i === open ? opened : closed;
        const name = names[tab.title] ?? tab.title.length * 8;
        // On a very narrow phone, or with very large letters, the icon stands alone.
        const fits = ICON + space.s + name <= opened - 8;
        const holds = i === open && fits ? ICON + space.s + name : ICON;
        return (
          <Touch
            key={tab.key}
            {...spoken(tab)}
            onPress={tab.onPress}
            style={[styles.place, { left: EDGE + startOf(i), width: across }]}
          >
            <Gliding to={startOf(i) + (across - holds) / 2} from={startOf(i)}>
              <TabIcon
                icon={tab.icon}
                color={tab.selected ? colors.onPrimary : colors.text}
                selected={tab.selected}
                hops={tab.hops}
              />
              <PlaceName
                shown={tab.selected && fits}
                title={tab.title}
                onWidth={across_ =>
                  setNames(known => (known[tab.title] === across_ ? known : { ...known, [tab.title]: across_ }))
                }
              />
            </Gliding>
          </Touch>
        );
      })}
    </View>
  );
}

/** Moves to its new place in the bar from wherever it was. `from` is where what it's in starts. */
function Gliding({ to, from, children }: { to: number; from: number; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(to)).current;
  useEffect(() => glideTo(x, to), [to, x]);
  return (
    <Animated.View pointerEvents="none" style={[styles.gliding, { left: -from, transform: [{ translateX: x }] }]}>
      {children}
    </Animated.View>
  );
}

/** A tab's name fades in beside its icon. It's always there to be measured. */
function PlaceName({ shown, title, onWidth }: { shown: boolean; title: string; onWidth: (width: number) => void }) {
  const { onPrimary } = useColors();
  const lit = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => glideTo(lit, shown ? 1 : 0, shown ? MOVES : 120), [lit, shown]);
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      onLayout={e => onWidth(Math.ceil(e.nativeEvent.layout.width))}
      style={[styles.placeName, { opacity: lit }]}
    >
      <Txt kind="item" maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.selected, { color: onPrimary }]}>
        {title}
      </Txt>
    </Animated.View>
  );
}

/**
 * What marks the open tab. It comes and goes with the bar, so it always starts where it belongs: a value kept outside
 * would stay halfway if a book's page took the bar away in the middle of a move.
 */
function PlaceMark({ at, width }: { at: number | null; width: number }) {
  const colors = useColors();
  const x = useRef(new Animated.Value(at ?? 0)).current;
  const lit = useRef(new Animated.Value(at === null ? 0 : 1)).current;
  useEffect(() => {
    glideTo(lit, at === null ? 0 : 1, LIGHTS);
    if (at !== null) glideTo(x, at);
  }, [at, lit, x]);
  return (
    <Animated.View
      style={[styles.mark, { width, opacity: lit, backgroundColor: colors.primary, transform: [{ translateX: x }] }]}
    />
  );
}

interface TopPage {
  name: string;
  params?: object;
}

/** The page on top of a tab. */
function topOf(tab: { state?: unknown }): TopPage | undefined {
  const stack = tab.state as { index?: number; routes: TopPage[] } | undefined;
  return stack?.routes[stack.index ?? stack.routes.length - 1];
}

/** The book whose page it is. What's told of it belongs to that. */
function bookOn(top: TopPage | undefined): Item | null {
  if (top?.name !== 'ItemDetail' && top?.name !== 'Description') return null;
  const { itemId, known } = top.params as TabStackParams['ItemDetail'];
  return known ?? { itemId, title: '', creator: null, mediaType: null, coverArt: '' };
}

/** From 0, the round button beside the tabs, to 1, a field as wide as the bar. It's there until it's a button again. */
function useField(typing: boolean, isOther: boolean) {
  const open = useRef(new Animated.Value(typing ? 1 : 0)).current;
  const [isThere, setIsThere] = useState(typing);
  if (typing && !isThere) setIsThere(true);
  const wasOther = useRef(isOther);
  useEffect(() => {
    // After a page with a bar of its own, there's no button that it could come out of.
    const atOnce = isOther || wasOther.current;
    wasOther.current = isOther;
    glideTo(open, typing ? 1 : 0, atOnce ? 0 : MOVES, () => typing || setIsThere(false));
  }, [isOther, open, typing]);
  return { open, isThere };
}

/**
 * The field of a search. It grows to the left out of the round button, over the tabs, and goes back into that. Its right end
 * stays where the button's was.
 */
function SearchBar({ open, leaving, whole }: { open: Animated.Value; leaving: boolean; whole: number }) {
  const colors = useColors();
  useEffect(() => {
    if (leaving) Keyboard.dismiss();
  }, [leaving]);
  return (
    <View pointerEvents={leaving ? 'none' : 'auto'} style={[styles.searchBar, { width: whole }]}>
      <Animated.View
        style={[
          styles.fieldBack,
          {
            backgroundColor: colors.raised,
            borderColor: colors.border,
            transform: [{ translateX: between(open, whole - TAB_BAR, 0) }],
          },
        ]}
      >
        <Icon name="search" size={22} color={colors.text} />
      </Animated.View>
      <Animated.View style={[styles.flex, { opacity: during(open, 0.85, 1, 0, 1) }]}>
        <SearchField bare style={styles.field} />
      </Animated.View>
    </View>
  );
}

/** Grows into place when its tab is chosen, and leaps to catch whatever is put behind it. */
function TabIcon({
  icon,
  color,
  selected,
  hops,
}: {
  icon: IconName;
  color: string;
  selected: boolean;
  /** Leaps each time this goes up. */
  hops: number;
}) {
  const { primary, accent } = useColors();
  const leap = useRef(new Animated.Value(0)).current;
  const [caught, setCaught] = useState(hops);
  useEffect(() => {
    if (hops === caught) return;
    // The bookmark or the download has its own moment first.
    const timer = setTimeout(() => {
      setCaught(hops);
      if (isStill()) return;
      leap.setValue(1);
      glideTo(leap, 0);
    }, 260);
    return () => clearTimeout(timer);
  }, [caught, hops, leap]);
  const raised = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!selected) return;
    raised.setValue(1);
    glideTo(raised, 0);
  }, [raised, selected]);
  return (
    <Animated.View
      style={{
        transform: [
          { translateY: leap.interpolate({ inputRange: [0, 1], outputRange: [0, -13] }) },
          { scale: raised.interpolate({ inputRange: [0, 1], outputRange: [1, 0.72] }) },
        ],
      }}
    >
      <Burst key={caught} on={caught > 0 && caught === hops} colors={[primary, accent]} reach={24} />
      <Icon name={icon} color={color} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  covered: { opacity: 0 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: DOCK_GAP },
  below: { gap: DOCK_GAP, paddingTop: DOCK_GAP },
  // Rounding would otherwise leave a line of the page showing at the very bottom.
  shade: { position: 'absolute', left: 0, right: 0, bottom: -2 },
  bar: { flexDirection: 'row', alignSelf: 'center', gap: DOCK_GAP },
  row: { flexDirection: 'row', gap: DOCK_GAP },
  sides: {
    height: TAB_BAR,
    padding: EDGE,
    flexDirection: 'row',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  search: {
    width: TAB_BAR,
    height: TAB_BAR,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { position: 'absolute', left: EDGE, top: EDGE, bottom: EDGE, borderRadius: radius.pill },
  // What's over its right end isn't seen, so that it doesn't run out of the screen.
  searchBar: { ...StyleSheet.absoluteFill, borderRadius: radius.pill, overflow: 'hidden' },
  fieldBack: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    // In the middle of the button.
    paddingLeft: (TAB_BAR - 22) / 2 - StyleSheet.hairlineWidth,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  field: { backgroundColor: 'transparent', borderColor: 'transparent' },
  place: { position: 'absolute', top: 0, bottom: 0 },
  // Wide enough for any name to be measured in one piece.
  gliding: { position: 'absolute', top: 0, bottom: 0, width: 260, justifyContent: 'center' },
  placeName: { position: 'absolute', left: ICON + space.s },
  selected: { fontWeight: '700' },
  side: { borderRightWidth: StyleSheet.hairlineWidth },
  railTab: {
    minHeight: 68,
    marginHorizontal: 6,
    borderRadius: radius.l,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  lowTab: { minHeight: 48 },
  drawerTab: {
    minHeight: 54,
    marginHorizontal: space.m,
    paddingHorizontal: space.gutter,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
  },
});
