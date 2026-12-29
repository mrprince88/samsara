import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AllScreen } from '../screens/All';
import { FilesScreen } from '../screens/Files';
import { ItemDetailScreen } from '../screens/ItemDetail';
import { ListenScreen } from '../screens/Listen';
import { MineScreen } from '../screens/Mine';
import { ReadScreen } from '../screens/Read';
import { SearchScreen } from '../screens/Search';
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
import { Appear, Burst, glideTo, isStill, springTo, Touch } from '../ui/motion';
import { PageActions } from '../ui/PageActions';
import { SearchField } from '../ui/SearchField';
import { useScreenReader } from '../ui/voice';
import type { Item } from '../data/types';
import type { TabParams, TabStackParams } from './types';

const Stack = createNativeStackNavigator<TabStackParams>();
const Tab = createBottomTabNavigator<TabParams>();

const byItem = ({ params }: { params: { itemId: string } }) => params.itemId;

/** Every tab can open a book on top of its own first screen. */
function tabStack(first: 'Read' | 'Listen' | 'Search') {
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
        {first === 'Search' ? <Stack.Screen name="Search" component={SearchScreen} /> : null}
        {first === 'Search' ? null : <Stack.Screen name="Mine" component={MineScreen} />}
        <Stack.Screen name="All" component={AllScreen} />
        <Stack.Screen name="ItemDetail" component={ItemDetailScreen} getId={byItem} />
        <Stack.Screen name="Files" component={FilesScreen} getId={byItem} />
        <Stack.Screen name="Summary" component={SummaryScreen} getId={byItem} />
      </Stack.Navigator>
    );
  };
}

const ReadTab = tabStack('Read');
const ListenTab = tabStack('Listen');
const SearchTab = tabStack('Search');

const TABS: Record<keyof TabParams, { title: string; icon: IconName }> = {
  ReadTab: { title: 'Read', icon: 'book' },
  ListenTab: { title: 'Listen', icon: 'audio' },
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

function TabBar({ state, navigation }: BottomTabBarProps) {
  const { width, wide, expanded } = useLayout();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const height = useDockHeight();
  const aside = useScreenReader();
  const arrivals = useArrivals();

  // The two sides share a switch, and search stands beside it.
  const whole = Math.min(width - space.gutter * 2, 440);
  const across = whole - TAB_BAR - DOCK_GAP;
  const each = (across - EDGE * 2) / 2;
  const searching = state.index === 2;
  // On the search page itself, the bar gives most of its room to the field.
  const typing = searching && !wide && (getFocusedRouteNameFromRoute(state.routes[2]) ?? 'Search') === 'Search';
  // On a book's page it holds what can be done with the book.
  const book = wide ? null : bookOf(state.routes[state.index]);
  const lift = useKeyboardLift(typing);

  const tabs = state.routes.map((route, i) => {
    const { title, icon } = TABS[route.name as keyof TabParams];
    const selected = state.index === i;
    const color = selected ? colors.onPrimary : colors.text;
    const search = route.name === 'SearchTab';
    return (
      <Touch
        key={route.key}
        accessibilityLabel={title}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => {
          // Pressing the tab you're on takes its stack back to the start.
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!selected && !event.defaultPrevented) navigation.navigate(route.name, search ? undefined : route.params);
          if (search && !selected && state.index < 2) turnSearch(state.index === 0 ? 'read' : 'listen');
        }}
        style={[
          expanded ? styles.drawerTab : wide ? styles.railTab : search ? styles.search : styles.tab,
          !wide && search && { borderColor: colors.border },
          ((wide && selected) || (!wide && search)) && {
            backgroundColor: selected ? colors.primary : colors.surface,
          },
        ]}
        testID={`tab_${title}`}
      >
        <TabIcon
          icon={icon}
          color={color}
          selected={selected}
          hops={search ? 0 : arrivals[route.name === 'ReadTab' ? 'read' : 'listen']}
        />
        {!wide && search ? null : (
          <Txt
            kind={wide && !expanded ? 'small' : 'item'}
            maxFontSizeMultiplier={expanded ? undefined : 1.3}
            style={[{ color }, selected && styles.selected]}
          >
            {title}
          </Txt>
        )}
      </Touch>
    );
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
        {tabs}
      </View>
    );
  }
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        aside ? [styles.below, { backgroundColor: colors.background }] : styles.dock,
        { paddingBottom: Math.max(insets.bottom, DOCK_GAP), transform: [{ translateY: lift }] },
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
              backgroundImage: `linear-gradient(180deg, ${colors.background}00 0%, ${colors.background}E6 45%, ${colors.background} 100%)`,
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
        {typing || book ? null : (
          <View accessibilityRole="tablist" style={styles.bar}>
            <View
              style={[styles.sides, { width: across, backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <SideMark index={state.index} width={each} />
              {tabs.slice(0, 2)}
            </View>
            {tabs[2]}
          </View>
        )}
        {typing ? <SearchBar whole={whole} /> : null}
      </View>
    </Animated.View>
  );
}

/**
 * What marks the side you're on. It comes and goes with the switch, so it always starts where it belongs: a value kept
 * outside would stay halfway if a book's page took the switch away in the middle of a move.
 */
function SideMark({ index, width }: { index: number; width: number }) {
  const colors = useColors();
  const searching = index === 2;
  const at = useRef(new Animated.Value(searching ? 0 : index)).current;
  const lit = useRef(new Animated.Value(searching ? 0 : 1)).current;
  useEffect(() => {
    glideTo(lit, searching ? 0 : 1, 200);
    if (!searching) springTo(at, index, 7, 14);
  }, [at, lit, searching, index]);
  return (
    <Animated.View
      style={[
        styles.mark,
        {
          width,
          opacity: lit,
          backgroundColor: colors.primary,
          transform: [{ translateX: Animated.multiply(at, width) }],
        },
      ]}
    />
  );
}

/** The book whose page is on top of a tab. */
function bookOf(tab: { state?: unknown }): Item | null {
  const stack = tab.state as { index?: number; routes: { name: string; params?: object }[] } | undefined;
  const top = stack?.routes[stack.index ?? stack.routes.length - 1];
  if (top?.name !== 'ItemDetail') return null;
  const { itemId, known } = top.params as TabStackParams['ItemDetail'];
  return known ?? { itemId, title: '', creator: null, mediaType: null, coverArt: '' };
}

const SIDE_BUTTON = TAB_BAR - EDGE * 2;

/** What the bar turns into for a search: the two sides draw together, and the round button opens into a field. */
function SearchBar({ whole }: { whole: number }) {
  const colors = useColors();
  const side = useSearch(s => s.side);
  const compact = SIDE_BUTTON * 2 + EDGE * 2;
  const field = whole - compact - DOCK_GAP;
  const open = useRef(new Animated.Value(isStill() ? 1 : 0)).current;
  const at = useRef(new Animated.Value(side === 'read' ? 0 : 1)).current;
  useEffect(() => springTo(open, 1, 3, 14), [open]);
  useEffect(() => springTo(at, side === 'read' ? 0 : 1, 7, 14), [at, side]);
  const grows = (from: number) => open.interpolate({ inputRange: [0, 1], outputRange: [from, 1] });
  return (
    <View style={styles.bar}>
      <Animated.View
        accessibilityLabel="What to search"
        accessibilityRole="tablist"
        style={[
          styles.sides,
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
              width: SIDE_BUTTON,
              backgroundColor: colors.primary,
              transform: [{ translateX: Animated.multiply(at, SIDE_BUTTON) }],
            },
          ]}
        />
        {(['read', 'listen'] as const).map(name => (
          <Touch
            key={name}
            accessibilityLabel={name === 'read' ? 'Books' : 'Audiobooks'}
            accessibilityRole="tab"
            accessibilityState={{ selected: side === name }}
            onPress={() => turnSearch(name)}
            style={styles.sideButton}
            testID={`search_${name}`}
          >
            <Icon name={name === 'read' ? 'book' : 'audio'} color={side === name ? colors.onPrimary : colors.text} />
          </Touch>
        ))}
      </Animated.View>
      <Animated.View
        style={{ width: field, transformOrigin: 'right', transform: [{ scaleX: grows(TAB_BAR / field) }] }}
      >
        <SearchField />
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
  search: {
    width: TAB_BAR,
    height: TAB_BAR,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { position: 'absolute', left: EDGE, top: EDGE, bottom: EDGE, borderRadius: radius.pill },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  sideButton: { width: SIDE_BUTTON, alignItems: 'center', justifyContent: 'center' },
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
