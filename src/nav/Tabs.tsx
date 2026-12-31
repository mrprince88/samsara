import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AllScreen } from '../screens/All';
import { ArticlesScreen } from '../screens/Articles';
import { FilesScreen } from '../screens/Files';
import { ItemDetailScreen } from '../screens/ItemDetail';
import { ListenScreen } from '../screens/Listen';
import { MineScreen } from '../screens/Mine';
import { ReadScreen } from '../screens/Read';
import { SearchScreen } from '../screens/Search';
import { SubjectScreen } from '../screens/Subject';
import { SummaryScreen } from '../screens/Summary';
import { useArrivals } from '../state/arrivals';
import { useOpenBook } from '../state/book';
import { turnSearch, useSearch } from '../state/search';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { Txt } from '../ui/base';
import { DOCK_GAP, DRAWER, RAIL, TAB_BAR, useDockHeight, useKeyboardLift } from '../ui/dock';
import { Icon } from '../ui/icon';
import type { IconName } from '../ui/icons';
import { MiniPlayer } from '../ui/MiniPlayer';
import { ArticleActions, useBarsAway } from '../ui/ArticleActions';
import { Appear, Burst, glideTo, isStill, springTo, Touch } from '../ui/motion';
import { PageActions } from '../ui/PageActions';
import { usePaper } from '../ui/reading';
import { SearchField } from '../ui/SearchField';
import { useScreenReader } from '../ui/voice';
import type { Item, SearchSide } from '../data/types';
import type { TabParams, TabStackParams } from './types';

const Stack = createNativeStackNavigator<TabStackParams>();
const Tab = createBottomTabNavigator<TabParams>();

const byItem = ({ params }: { params: { itemId: string } }) => params.itemId;
const byId = ({ params }: { params: { id: string } }) => params.id;

/** Every tab can open a book on top of its own first screen. */
function tabStack(first: 'Read' | 'Listen' | 'Articles' | 'Search') {
  return function TabStack() {
    return (
      <Stack.Navigator
        initialRouteName={first}
        screenOptions={{
          headerShown: false,
          // Covers do the moving; pages only fade in behind them.
          animation: 'fade',
          animationDuration: 220,
        }}
      >
        {first === 'Read' ? <Stack.Screen name="Read" component={ReadScreen} /> : null}
        {first === 'Listen' ? <Stack.Screen name="Listen" component={ListenScreen} /> : null}
        {first === 'Articles' ? <Stack.Screen name="Articles" component={ArticlesScreen} /> : null}
        {first === 'Search' ? <Stack.Screen name="Search" component={SearchScreen} /> : null}
        {first === 'Search' || first === 'Articles' ? null : <Stack.Screen name="Mine" component={MineScreen} />}
        <Stack.Screen name="All" component={AllScreen} />
        <Stack.Screen name="Subject" component={SubjectScreen} />
        {/* It brings a browser along, so it's only loaded for whoever opens an article. */}
        <Stack.Screen name="Article" getComponent={() => require('../screens/Article').ArticleScreen} getId={byId} />
        <Stack.Screen name="ItemDetail" component={ItemDetailScreen} getId={byItem} />
        <Stack.Screen name="Files" component={FilesScreen} getId={byItem} />
        <Stack.Screen name="Summary" component={SummaryScreen} getId={byItem} />
      </Stack.Navigator>
    );
  };
}

const ReadTab = tabStack('Read');
const ListenTab = tabStack('Listen');
const ArticlesTab = tabStack('Articles');
const SearchTab = tabStack('Search');

const TABS: Record<keyof TabParams, { title: string; icon: IconName }> = {
  ReadTab: { title: 'Read', icon: 'book' },
  ListenTab: { title: 'Listen', icon: 'audio' },
  ArticlesTab: { title: 'Articles', icon: 'article' },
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

const renderBar = (props: BottomTabBarProps) => <ColoredTabBar {...props} />;

export function TabsScreen() {
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <View style={styles.flex}>
        <Tab.Navigator
          backBehavior="history"
          screenOptions={{ headerShown: false, tabBarPosition: wide ? 'left' : 'bottom' }}
          tabBar={renderBar}
        >
          <Tab.Screen name="ReadTab" component={ReadTab} />
          <Tab.Screen name="ListenTab" component={ListenTab} />
          <Tab.Screen name="ArticlesTab" component={ArticlesTab} />
          <Tab.Screen name="SearchTab" component={SearchTab} />
        </Tab.Navigator>
      </View>
      {wide ? (
        <View style={{ paddingBottom: Math.max(insets.bottom, DOCK_GAP), paddingTop: DOCK_GAP }}>
          <MiniPlayer />
        </View>
      ) : null}
    </View>
  );
}

const EDGE = 5;

/** What a tab holds, and what a search that starts from it looks for. */
const HOLDS: Partial<Record<string, SearchSide>> = { ReadTab: 'read', ListenTab: 'listen', ArticlesTab: 'articles' };

function TabBar({ state, navigation }: BottomTabBarProps) {
  const { width, wide, expanded } = useLayout();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const height = useDockHeight();
  const aside = useScreenReader();
  const arrivals = useArrivals();

  // The three places share a bar, and search stands beside it. Their edges are those of the player above.
  const whole = Math.min(width - space.m * 2, 440);
  const here = state.routes[state.index];
  const searching = here.name === 'SearchTab';
  // On the search page itself, the bar gives most of its room to the field.
  const typing = searching && !wide && (getFocusedRouteNameFromRoute(here) ?? 'Search') === 'Search';
  // On the page of a book or an article it holds what can be done with it.
  const top = wide ? undefined : topOf(here);
  const book = bookOn(top);
  const article = top?.name === 'Article' ? (top.params as TabStackParams['Article']).id : null;
  const lift = useKeyboardLift(typing);
  const [away, gone] = useBarsAway(Boolean(article));
  const paper = usePaper();

  const press = (route: (typeof state.routes)[number], selected: boolean) => {
    // Pressing the tab you're on takes its stack back to the start.
    const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    const search = route.name === 'SearchTab';
    if (!selected && !event.defaultPrevented) navigation.navigate(route.name, search ? undefined : route.params);
    const side = HOLDS[here.name];
    if (search && side) turnSearch(side);
  };
  const tabs = state.routes.map((route, i): OneTab => {
    const side = HOLDS[route.name];
    return {
      key: route.key,
      ...TABS[route.name as keyof TabParams],
      selected: state.index === i,
      hops: side ? arrivals[side] : 0,
      onPress: () => press(route, state.index === i),
    };
  });

  if (wide) {
    return (
      <View
        accessibilityRole="tablist"
        style={[
          expanded ? styles.drawer : styles.rail,
          {
            paddingTop: insets.top + space.l,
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
                tab.selected && { backgroundColor: colors.primary },
              ]}
            >
              <TabIcon icon={tab.icon} color={color} selected={tab.selected} hops={tab.hops} />
              <Txt
                kind={expanded ? 'item' : 'small'}
                maxFontSizeMultiplier={expanded ? undefined : 1.3}
                style={[{ color }, tab.selected && styles.selected]}
              >
                {tab.title}
              </Txt>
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
      <MiniPlayer />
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
        {typing || book || article ? null : (
          <View accessibilityRole="tablist" style={styles.bar}>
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
          </View>
        )}
        {typing ? <SearchBar whole={whole} /> : null}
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

/**
 * Read, Listen and Articles. The one that's open has room for its name, and the others are only their icons, so that
 * nothing is squeezed on a narrow phone.
 */
function Places({ tabs, width }: { tabs: readonly OneTab[]; width: number }) {
  const colors = useColors();
  const [names, setNames] = useState<Record<string, number>>({});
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
        const holds = i === open ? ICON + space.s + name : ICON;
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
                shown={tab.selected}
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

const GLIDE = 340;

/** Moves to its new place in the bar from wherever it was. `from` is where what it's in starts. */
function Gliding({ to, from, children }: { to: number; from: number; children: React.ReactNode }) {
  const x = useRef(new Animated.Value(to)).current;
  useEffect(() => glideTo(x, to, GLIDE), [to, x]);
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
  useEffect(() => glideTo(lit, shown ? 1 : 0, shown ? GLIDE : 120), [lit, shown]);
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
    glideTo(lit, at === null ? 0 : 1, 200);
    if (at !== null) glideTo(x, at, GLIDE);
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

/** The book whose page it is. */
function bookOn(top: TopPage | undefined): Item | null {
  if (top?.name !== 'ItemDetail') return null;
  const { itemId, known } = top.params as TabStackParams['ItemDetail'];
  return known ?? { itemId, title: '', creator: null, mediaType: null, coverArt: '' };
}

const SIDES: readonly { side: SearchSide; title: string; icon: IconName }[] = [
  { side: 'read', title: 'Books', icon: 'book' },
  { side: 'listen', title: 'Audiobooks', icon: 'audio' },
  { side: 'articles', title: 'Articles', icon: 'article' },
];

const SIDE_BUTTON = 48;
/** The mark is a circle, and wider than a button. It reaches a little over the next one, short of its icon. */
const ROUND = TAB_BAR - (EDGE + StyleSheet.hairlineWidth) * 2;

/** What the bar turns into for a search: what to look for draws together, and the round button opens into a field. */
function SearchBar({ whole }: { whole: number }) {
  const colors = useColors();
  const side = useSearch(s => s.side);
  const index = SIDES.findIndex(one => one.side === side);
  const compact = SIDE_BUTTON * (SIDES.length - 1) + TAB_BAR;
  const field = whole - compact - DOCK_GAP;
  const open = useRef(new Animated.Value(isStill() ? 1 : 0)).current;
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => glideTo(open, 1, GLIDE), [open]);
  useEffect(() => glideTo(at, index, GLIDE), [at, index]);
  const grows = (from: number) => open.interpolate({ inputRange: [0, 1], outputRange: [from, 1] });
  return (
    <View style={styles.bar}>
      <Animated.View
        accessibilityLabel="What to search"
        accessibilityRole="tablist"
        style={[
          styles.sides,
          styles.compact,
          {
            width: compact,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            transformOrigin: 'left',
            transform: [{ translateX: open.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.mark,
            {
              width: ROUND,
              backgroundColor: colors.primary,
              transform: [{ translateX: Animated.multiply(at, SIDE_BUTTON) }],
            },
          ]}
        />
        {SIDES.map(one => (
          <Touch
            key={one.side}
            accessibilityLabel={one.title}
            accessibilityRole="tab"
            accessibilityState={{ selected: side === one.side }}
            onPress={() => turnSearch(one.side)}
            style={styles.sideButton}
            testID={`search_${one.side}`}
          >
            <Icon name={one.icon} color={side === one.side ? colors.onPrimary : colors.text} />
          </Touch>
        ))}
      </Animated.View>
      <Animated.View
        style={{ width: field, transformOrigin: 'right', transform: [{ scaleX: grows(TAB_BAR / field) }] }}
      >
        <SearchField tight={field < 180} />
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
    // The heart or the download has its own moment first.
    const timer = setTimeout(() => {
      setCaught(hops);
      if (isStill()) return;
      leap.setValue(1);
      springTo(leap, 0, 18, 9);
    }, 260);
    return () => clearTimeout(timer);
  }, [caught, hops, leap]);
  const raised = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!selected) return;
    raised.setValue(1);
    springTo(raised, 0, 16, 10);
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
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: DOCK_GAP },
  below: { gap: DOCK_GAP, paddingTop: DOCK_GAP },
  // Rounding would otherwise leave a line of the page showing at the very bottom.
  shade: { position: 'absolute', left: 0, right: 0, bottom: -2 },
  bar: { flexDirection: 'row', alignSelf: 'center', gap: DOCK_GAP },
  sides: {
    height: TAB_BAR,
    padding: EDGE,
    flexDirection: 'row',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // The first and the last icon are in the middle of the circle that marks them.
  compact: { paddingHorizontal: EDGE + (ROUND - SIDE_BUTTON) / 2 },
  search: {
    width: TAB_BAR,
    height: TAB_BAR,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { position: 'absolute', left: EDGE, top: EDGE, bottom: EDGE, borderRadius: radius.pill },
  place: { position: 'absolute', top: 0, bottom: 0 },
  // Wide enough for any name to be measured in one piece.
  gliding: { position: 'absolute', top: 0, bottom: 0, width: 260, justifyContent: 'center' },
  placeName: { position: 'absolute', left: ICON + space.s },
  sideButton: { width: SIDE_BUTTON, height: '100%', alignItems: 'center', justifyContent: 'center' },
  selected: { fontWeight: '700' },
  rail: { width: RAIL, gap: space.s, paddingHorizontal: 6, borderRightWidth: StyleSheet.hairlineWidth },
  railTab: {
    minHeight: 68,
    borderRadius: radius.l,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  drawer: { width: DRAWER, gap: space.xs, borderRightWidth: StyleSheet.hairlineWidth },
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
