import { useNavigation } from '@react-navigation/native';
import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { usePlayer, type Track } from '../state/player';
import { barPlace, endPullDown, pullDown, rise, risen, settle } from '../state/rising';
import { radius, space, useColors, useLayout, WithColors } from '../theme';
import { Icon } from './icon';
import { cover, uncover, useLeaving } from './leaving';
import { BarNames, BAR } from './MiniPlayer';
import { between, during, type Box, type Place } from './place';
import { SystemBars } from './SystemBars';

/** Where the player's parts set out from: their places in the bar. */
interface Start {
  /** The bar itself. Null if there was none in sight. */
  bar: Place | null;
  /** The page they're going to. */
  page: Box;
  /** Goes up when they're about to go back, as something may have moved. */
  round: number;
  /** Where one of them ends, for what the bar has beside it to go along. */
  onEnd: (part: Part, end: Spot) => void;
}

const StartContext = createContext<Start>({ bar: null, page: { current: null }, round: 0, onEnd: () => {} });
export const useBar = () => useContext(StartContext).bar;

const KEY = 'player';

/** The bar at the bottom, grown into a page. `behind` is what the page has behind everything on it. */
export function Rising({
  track,
  behind,
  top,
  children,
}: {
  track: Track | undefined;
  behind: ReactNode;
  /** Whether what's on the page is at its top, and a pull goes to the page. */
  top: { current: boolean };
  children: ReactNode;
}) {
  const navigation = useNavigation();
  const colors = useColors();
  const { wide } = useLayout();
  const { width, height } = useWindowDimensions();
  const page = useRef<ViewInstance>(null);
  const [from, setFrom] = useState(() => (wide ? null : barPlace()));
  const [round, setRound] = useState(0);
  // The clock is over the page from about halfway.
  const [high, setHigh] = useState(false);
  const sunk = useRef(false);
  const [ends, setEnds] = useState<Partial<Record<Part, Spot>>>({});
  const [onEnd] = useState(() => (part: Part, end: Spot) => setEnds(old => ({ ...old, [part]: end })));
  // What's on the page is there a moment before the page itself is, which its parts measure their places by.
  useLayoutEffect(() => setRound(1), []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const frame = requestAnimationFrame(() => {
      rise(open => {
        if (open) return cover(KEY);
        sunk.current = true;
        navigation.goBack();
      });
      timer = setTimeout(() => setHigh(true), 200);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      uncover(KEY);
      risen.setValue(0);
    };
  }, [navigation]);

  useLeaving(then => {
    if (sunk.current) return then();
    uncover(KEY);
    if (!wide) setFrom(old => barPlace() ?? old);
    setRound(n => n + 1);
    setTimeout(() => setHigh(false), 180);
    requestAnimationFrame(() => settle(false, then));
  });

  const reach = useRef(height);
  useEffect(() => {
    reach.current = from?.at.y ?? height;
  }, [from, height]);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => top.current && g.dy > 10 && g.dy > Math.abs(g.dx) * 1.5,
      onPanResponderGrant: () => uncover(KEY),
      onPanResponderMove: (_, g) => pullDown(g.dy / reach.current),
      onPanResponderRelease: (_, g) => {
        endPullDown();
        if (g.dy > reach.current * 0.25 || g.vy > 0.4) navigation.goBack();
        else settle(true, () => cover(KEY));
      },
      onPanResponderTerminate: () => {
        endPullDown();
        settle(true, () => cover(KEY));
      },
    }),
  ).current;

  const bar = from?.at ?? { x: 0, y: height, width, height: 0 };
  const across = between(risen, bar.width / width, 1);
  const size = { width, height };
  const round_ = between(risen, radius.l, 0);
  const shownAtFirst = (end: number) => during(risen, 0, end, 1, 0);
  /** Takes what the bar has along with a part of the page: in its middle, or at its side. */
  const along = (part: Part, atSide?: boolean) => {
    const start = startOf(part, bar);
    const end = ends[part] ?? start;
    return {
      transform: [
        { translateX: between(risen, 0, end.x - start.x + (atSide ? (end.across - start.across) / 2 : 0)) },
        { translateY: between(risen, 0, end.y - start.y) },
      ],
    };
  };
  // Two windows, one inside the other: the first ends the page above, and the second below.
  return (
    <View style={styles.flex}>
      {high ? <SystemBars light /> : null}
      <Animated.View style={[styles.dim, { opacity: between(risen, 0, 0.5) }]} />
      <Animated.View
        style={[
          styles.window,
          size,
          { borderRadius: round_, transform: [{ translateY: between(risen, bar.y, 0) }, { scaleX: across }] },
        ]}
      >
        <Animated.View
          style={[
            styles.window,
            size,
            { borderRadius: round_, transform: [{ translateY: between(risen, bar.height - height, 0) }] },
          ]}
        >
          <Animated.View
            {...pan.panHandlers}
            style={[
              styles.window,
              size,
              { backgroundColor: colors.background },
              {
                transform: [
                  { translateY: between(risen, height - bar.y - bar.height, 0) },
                  { scaleX: Animated.divide(1, across) },
                ],
              },
            ]}
          >
            {behind}
            {from ? (
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: from.colors.surface, opacity: shownAtFirst(0.3) }]}
              />
            ) : null}
            {/* One that moves loses its mark for a moment each time it's drawn, and its parts go by this. */}
            <View ref={page} collapsable={false} style={styles.flex}>
              <StartContext value={{ bar: from?.at ?? null, page, round, onEnd }}>{children}</StartContext>
            </View>
            {from && track ? (
              <WithColors value={from.colors}>
                <Animated.View
                  importantForAccessibility="no-hide-descendants"
                  pointerEvents="none"
                  style={[
                    styles.face,
                    { left: bar.x, top: bar.y, width: bar.width, height: bar.height, opacity: shownAtFirst(0.24) },
                  ]}
                >
                  <Animated.View style={[styles.names, along('cover', true)]}>
                    <BarNames track={track} />
                  </Animated.View>
                  <Animated.View style={along('play')}>
                    <BarSign />
                  </Animated.View>
                </Animated.View>
              </WithColors>
            ) : null}
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

function BarSign() {
  const playing = usePlayer(s => s.playing);
  return (
    <View style={styles.sign}>
      <Icon name={playing ? 'pause' : 'play'} size={BAR.sign} />
    </View>
  );
}

type Part = 'cover' | 'play' | 'line';

/** The middle of a part, and its width. */
interface Spot {
  x: number;
  y: number;
  across: number;
}

/** Where it is in the bar. */
function startOf(part: Part, bar: Place): Spot {
  const middle = bar.y + bar.height / 2;
  if (part === 'cover') return { x: bar.x + BAR.edge + BAR.cover / 2, y: middle, across: BAR.cover };
  if (part === 'play') return { x: bar.x + bar.width - BAR.end - BAR.button / 2, y: middle, across: BAR.sign };
  return { x: bar.x + bar.width / 2, y: bar.y + bar.height - BAR.line / 2, across: bar.width - space.l * 2 };
}

/** Something the bar has too. It sets out from its place there. */
export function Travels({
  part,
  across,
  children,
  style,
}: {
  part: Part;
  /** How wide the same thing is here. Left out, as wide as the room it's given. */
  across?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { bar, page, round, onEnd } = useContext(StartContext);
  const box = useRef<ViewInstance>(null);
  const [to, setTo] = useState<Spot | null>(null);
  const { width: whole } = useWindowDimensions();
  useLayoutEffect(() => {
    if (!page.current || round === 0) return;
    box.current?.measureLayout(page.current, (x, y, width, height) => {
      // The cover stands between two others that are out of sight, and it isn't known yet how far along they are.
      const middle = part === 'cover' ? whole / 2 : x + width / 2;
      const end = { x: middle, y: y + height / 2, across: across ?? width };
      setTo(end);
      onEnd(part, end);
    });
  }, [across, onEnd, page, part, round, whole]);
  const from = bar && startOf(part, bar);
  const scale = from && to ? between(risen, from.across / to.across, 1) : 1;
  return (
    <Animated.View
      ref={box}
      style={[
        style,
        part === 'cover' && from ? null : { opacity: during(risen, 0.02, 0.22, 0, 1) },
        from && to
          ? {
              transform: [
                { translateX: between(risen, from.x - to.x, 0) },
                { translateY: between(risen, from.y - to.y, 0) },
                part === 'line' ? { scaleX: scale } : { scale },
              ],
            }
          : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** What only the page has. It's there once the page has room for it. */
export function Joins({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Animated.View
      style={[
        style,
        { opacity: during(risen, 0.68, 1, 0, 1), transform: [{ translateY: during(risen, 0.6, 1, 20, 0) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  window: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  face: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: BAR.edge + BAR.cover + space.m,
    paddingRight: BAR.end,
  },
  names: { flex: 1, flexDirection: 'row' },
  sign: { width: BAR.button, alignItems: 'center' },
});
