import { useIsFocused, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, useColors } from '../theme';
import { IconButton, Txt } from './base';
import { Glow } from './Glow';
import { glideTo } from './motion';
import { SystemBars } from './SystemBars';
import { useReadFirst } from './voice';

/** What a page begins with: the way back, with more buttons across from it, and under them its name. */
export function PageTop({
  title,
  note,
  right,
  close,
}: {
  title?: string;
  note?: string;
  right?: ReactNode;
  /** A cross in place of the arrow, for screens that cover the tabs. */
  close?: boolean;
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const first = useReadFirst(title);
  return (
    <View style={{ paddingTop: insets.top }}>
      <View style={styles.bar}>
        <IconButton
          name={close ? 'close' : 'back'}
          label={close ? 'Close' : 'Back'}
          filled
          onPress={() => navigation.goBack()}
          testID="top_back"
        />
        <View style={styles.flex} />
        {right}
      </View>
      {title ? (
        <View style={styles.names}>
          <Txt
            ref={first}
            accessibilityRole="header"
            kind="display"
            maxFontSizeMultiplier={1.5}
            numberOfLines={4}
            style={styles.name}
          >
            {title}
          </Txt>
          {note ? <Txt kind="label">{note}</Txt> : null}
        </View>
      ) : null}
    </View>
  );
}

/** Stands over something to read, or floats over a page that has its name further down. */
export function TopBar({
  title,
  note,
  right,
  close,
  floating,
  scroll,
}: {
  title?: string;
  /** Stands under the title, which makes room for it. */
  note?: string;
  right?: ReactNode;
  close?: boolean;
  /** Lies over the page. From 0 to 1, how much of its title and background shows. */
  floating?: Animated.AnimatedInterpolation<number>;
  /** How far the page under it has gone, which keeps the clock readable over it. */
  scroll?: Animated.Value;
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const colors = useColors();
  // Over a page, the title is only there once the page has scrolled away from its own.
  const first = useReadFirst(floating ? undefined : title);
  // First the page's own title goes out of sight, and then it's here. At no time are there two.
  const closing = floating?.interpolate({ inputRange: [0, 0.5], outputRange: [0, 1], extrapolate: 'clamp' });
  const named = floating?.interpolate({ inputRange: [0.5, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  return (
    <View pointerEvents="box-none" style={[{ paddingTop: insets.top }, floating && styles.floating]}>
      {scroll ? (
        <ClockShade
          opacity={scroll.interpolate({ inputRange: [4, 40], outputRange: [0, 1], extrapolate: 'clamp' })}
          behindBar
        />
      ) : null}
      {floating ? (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, opacity: closing }]}
        />
      ) : null}
      <View pointerEvents="box-none" style={[styles.bar, !floating && styles.quiet]}>
        <IconButton
          name={close ? 'close' : 'back'}
          label={close ? 'Close' : 'Back'}
          filled={floating !== undefined}
          onPress={() => navigation.goBack()}
          testID="top_back"
        />
        <Animated.View
          importantForAccessibility={floating ? 'no-hide-descendants' : 'auto'}
          style={[styles.flex, floating && { opacity: named }]}
        >
          <Txt
            ref={first}
            accessibilityRole="header"
            kind={note === undefined ? 'title' : 'heading'}
            maxFontSizeMultiplier={note === undefined ? 1.5 : 1.4}
            numberOfLines={1}
            style={styles.title}
          >
            {title ?? ''}
          </Txt>
          {note === undefined ? null : (
            <Txt
              kind="small"
              maxFontSizeMultiplier={1.4}
              numberOfLines={1}
              style={styles.title}
              tone="muted"
              testID="top_note"
            >
              {note}
            </Txt>
          )}
        </Animated.View>
        {right}
      </View>
    </View>
  );
}

/** The name at the top of a tab. */
export function Heading({ title, left, right }: { title: string; left?: ReactNode; right?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.heading, { paddingTop: insets.top + space.m }]}>
      {left}
      <Txt accessibilityRole="header" kind="display" style={styles.flex}>
        {title}
      </Txt>
      {right}
    </View>
  );
}

/** Between the clock and the page that goes by under it. */
function ClockShade({
  opacity,
  behindBar,
}: {
  opacity: Animated.Value | Animated.AnimatedInterpolation<number>;
  /** It goes on behind the buttons under the clock, which have to be seen over a white cover too. */
  behindBar?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { background } = useColors();
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.floating,
        behindBar && styles.behind,
        {
          height: insets.top + (behindBar ? 88 : 12),
          opacity,
          backgroundImage: `linear-gradient(180deg, ${background}D9 0%, ${background}99 60%, ${background}00 100%)`,
        },
      ]}
    />
  );
}

/**
 * Keeps the clock readable over a page that scrolls under it. At the top of the page there's only the cover's light
 * behind the clock, and nothing comes between them. Another `list` starts at its top again.
 */
export function useClockShade(list?: string) {
  const shown = useRef(new Animated.Value(0)).current;
  const scrolled = useRef(false);
  const turn = useCallback(
    (on: boolean) => {
      if (on === scrolled.current) return;
      scrolled.current = on;
      glideTo(shown, on ? 1 : 0, 180);
    },
    [shown],
  );
  useEffect(() => turn(false), [turn, list]);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => turn(event.nativeEvent.contentOffset.y > 8),
    [turn],
  );
  return { shade: <ClockShade opacity={shown} />, onScroll };
}

export function Screen({
  glow,
  children,
}: {
  /** How far down the cover's light reaches. Left out, there's none. */
  glow?: number;
  children: ReactNode;
}) {
  const colors = useColors();
  const focused = useIsFocused();
  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      {focused ? <SystemBars light={colors.dark} /> : null}
      {glow ? <Glow height={glow} /> : null}
      {children}
    </View>
  );
}

/** One of the pages that lie on top of each other. Those under the one that's shown keep their place. */
export function Layer({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <View
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      pointerEvents={shown ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, !shown && styles.under]}
    >
      {children}
    </View>
  );
}

/** The open part of a home, which another page or the bar below may ask for. */
export function useParts<T extends string>(first: T, asked: { part?: T; at?: number } | undefined) {
  const [part, setPart] = useState<T>(asked?.part ?? first);
  const [answered, setAnswered] = useState(asked?.at);
  if (asked?.at !== answered) {
    setAnswered(asked?.at);
    if (asked?.part) setPart(asked.part);
  }
  return [part, setPart] as const;
}

/** One part of a home. It's built when it's first opened, and keeps its place from then on. */
export function Parted<T extends string>({ part, open, children }: { part: T; open: T; children: ReactNode }) {
  const shown = part === open;
  const [begun, setBegun] = useState(shown);
  if (shown && !begun) setBegun(true);
  return begun ? <Layer shown={shown}>{children}</Layer> : null;
}

/** The same, but it comes and goes little by little. `atOnce` is for when something else takes its place. */
export function SoftLayer({ shown, atOnce, children }: { shown: boolean; atOnce: boolean; children: ReactNode }) {
  const [opacity] = useState(() => new Animated.Value(shown && atOnce ? 1 : 0));
  useLayoutEffect(() => {
    if (atOnce) opacity.setValue(shown ? 1 : 0);
    else glideTo(opacity, shown ? 1 : 0, 180);
  }, [atOnce, opacity, shown]);
  return (
    <Animated.View
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      pointerEvents={shown ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { opacity }]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  under: { opacity: 0 },
  flex: { flex: 1 },
  floating: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  behind: { zIndex: 0 },
  bar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    gap: space.s,
  },
  quiet: { paddingHorizontal: space.xs, paddingVertical: 0, gap: space.xs },
  title: { paddingHorizontal: space.xs },
  names: { gap: 4, paddingHorizontal: space.l, paddingTop: space.s, paddingBottom: 18 },
  name: { fontSize: 36, lineHeight: 41, letterSpacing: -0.9, fontWeight: '800' },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.gutter,
    paddingRight: space.xs,
    paddingBottom: space.m,
    minHeight: 56,
    gap: space.s,
  },
});
