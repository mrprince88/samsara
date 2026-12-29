import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { formatLength } from '../data/text';
import type { Item } from '../data/types';
import { radius, space, useColors, useLayout } from '../theme';
import { Txt } from './base';
import { bookLabel } from './book';
import { Cover } from './Cover';
import { usePane } from './dock';
import { openBook } from './flight';
import { useFront } from './Lights';

export const wheelStep = (width: number) => Math.round(Math.min(width * 0.515, 260));

/** It gets no wider than this, however wide the screen. */
export const WHEEL_ROOM = 620;

/** Between one cover and the next, seen from the hub. */
const ANGLE = 28;

/** Recordings on the rim of a wheel that turns under the finger. The one at the top is the one that plays. */
export function Wheel({
  items,
  x,
  onFront,
}: {
  items: readonly Item[];
  x: Animated.Value;
  onFront: (index: number) => void;
}) {
  const { width, fontScale } = useLayout();
  const colors = useColors();
  const side = wheelStep(width);
  const hub = side * 2.35;
  const room = Math.min(usePane(), WHEEL_ROOM);
  const pager = useRef<ScrollViewInstance>(null);
  const front = useFront(x, side, items.length, onFront);
  const covers = useRef<{ current: ViewInstance | null }[]>([]);
  const rim = hub - side / 2;

  // Another set of recordings starts from its first.
  const set = items.map(item => item.itemId).join();
  useEffect(() => {
    front.current = 0;
    pager.current?.scrollTo({ x: 0, animated: false });
    x.setValue(0);
    onFront(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set]);

  return (
    <View style={[styles.middle, { width: room }]}>
      <View style={{ height: side + 40, width: room }}>
        <View style={[StyleSheet.absoluteFill, styles.cut]}>
          <View
            style={[
              styles.rim,
              {
                left: room / 2 - rim,
                top: 8 + side / 2,
                width: rim * 2,
                height: rim * 2,
                borderRadius: rim,
                borderColor: colors.dark ? '#FFFFFF1C' : '#0000001C',
              },
            ]}
          />
        </View>
        {items.map((item, i) => {
          covers.current[i] ??= { current: null };
          const turn = x.interpolate({
            inputRange: [(i - 3) * side, (i + 3) * side],
            outputRange: [`${ANGLE * 3}deg`, `${-ANGLE * 3}deg`],
            extrapolate: 'clamp',
          });
          const near = (middle: number, beside: number, gone: number) =>
            x.interpolate({
              inputRange: [-2, -1, 0, 1, 2].map(d => (i + d) * side),
              outputRange: [gone, beside, middle, beside, gone],
              extrapolate: 'clamp',
            });
          return (
            <Animated.View
              key={item.itemId}
              pointerEvents="none"
              style={[
                styles.spoke,
                {
                  left: (room - side) / 2,
                  transformOrigin: [side / 2, hub, 0],
                  opacity: near(1, 0.62, 0),
                  transform: [{ rotate: turn }],
                },
              ]}
            >
              <Animated.View style={{ transform: [{ scale: near(1, 0.82, 0.7) }] }}>
                <Cover
                  box={covers.current[i]}
                  uri={item.coverArt}
                  width={side}
                  height={side}
                  mediaType={item.mediaType}
                  title={item.title}
                  creator={item.creator}
                  round={radius.xl}
                  shadow
                />
              </Animated.View>
            </Animated.View>
          );
        })}
        <Animated.ScrollView
          ref={pager}
          contentContainerStyle={{ width: (items.length - 1) * side + room, paddingLeft: (room - side) / 2 }}
          decelerationRate="fast"
          horizontal
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          snapToInterval={side}
          style={StyleSheet.absoluteFill}
        >
          {items.map((item, i) => (
            <Pressable
              key={item.itemId}
              accessibilityLabel={bookLabel(item)}
              accessibilityRole="button"
              onPress={() => {
                if (i === front.current) openBook(item, covers.current[i]);
                else pager.current?.scrollTo({ x: i * side });
              }}
              style={{ width: side }}
              testID="wheel_cover"
            />
          ))}
        </Animated.ScrollView>
      </View>
      <View
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={{ height: 74 * Math.max(1, fontScale) }}
      >
        {items.map((item, i) => (
          <Animated.View
            key={item.itemId}
            style={[
              styles.names,
              {
                opacity: x.interpolate({
                  inputRange: [(i - 0.5) * side, i * side, (i + 0.5) * side],
                  outputRange: [0, 1, 0],
                  extrapolate: 'clamp',
                }),
              },
            ]}
          >
            <Txt kind="display" adjustsFontSizeToFit minimumFontScale={0.62} numberOfLines={1} style={styles.title}>
              {item.title}
            </Txt>
            <Txt kind="label" tone="muted" numberOfLines={1}>
              {[item.creator, item.seconds ? formatLength(item.seconds) : null].filter(Boolean).join('  ·  ')}
            </Txt>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { alignSelf: 'center' },
  cut: { overflow: 'hidden' },
  rim: { position: 'absolute', borderWidth: 1.5 },
  spoke: { position: 'absolute', top: 8 },
  // The play button stands to the right of the words.
  names: { position: 'absolute', left: space.l, right: 108, top: 0, gap: 4 },
  title: { fontSize: 28, lineHeight: 35 },
});
