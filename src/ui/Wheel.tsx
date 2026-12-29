import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { formatLength } from '../data/text';
import type { Item } from '../data/types';
import GlideView from '../native/GlideNativeComponent';
import { radius, space, useColors, useLayout } from '../theme';
import { bookLabel } from './book';
import { Cover } from './Cover';
import { usePane } from './dock';
import { openBook } from './flight';
import { FrontWords } from './FrontWords';
import { useFront } from './Lights';
import { Touch } from './motion';

export const wheelStep = (width: number) => Math.round(Math.min(width * 0.515, 260));

/** It gets no wider than this, however wide the screen. */
export const WHEEL_ROOM = 620;

const Glide = Animated.createAnimatedComponent(GlideView);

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
  const { width } = useLayout();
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
    x.setValue(0);
    onFront(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set]);

  return (
    <View style={[styles.middle, { width: room }]}>
      <Glide
        key={set}
        onGlide={Animated.event([{ nativeEvent: { x } }], { useNativeDriver: true })}
        step={side}
        style={{ height: side + 40, width: room }}
      >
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
        <ScrollView
          ref={pager}
          contentContainerStyle={{ width: (items.length - 1) * side + room, paddingLeft: (room - side) / 2 }}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={StyleSheet.absoluteFill}
        >
          {items.map((item, i) => (
            <Touch
              key={item.itemId}
              accessibilityLabel={bookLabel(item)}
              accessibilityRole="button"
              onPress={() => {
                if (i === front.current) openBook(item, covers.current[i]);
                else pager.current?.scrollTo({ x: i * side, animated: false });
              }}
              style={{ width: side }}
              testID="wheel_cover"
            />
          ))}
        </ScrollView>
      </Glide>
      <FrontWords
        items={items}
        lines={2}
        note={item => [item.creator, item.seconds ? formatLength(item.seconds) : null].filter(Boolean).join('  ·  ')}
        step={side}
        style={styles.words}
        title={styles.title}
        x={x}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  middle: { alignSelf: 'center' },
  cut: { overflow: 'hidden' },
  rim: { position: 'absolute', borderWidth: 1.5 },
  spoke: { position: 'absolute', top: 8 },
  // The play button stands to the right of the words.
  words: { marginLeft: space.l, marginRight: 108 },
  title: { fontSize: 23, lineHeight: 28 },
});
