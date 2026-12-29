import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { Item } from '../data/types';
import { CoverTheme } from '../theme';
import { Glow } from './Glow';

export const TOP_LIGHT = 640;

/** From 0 for the books on either side to 1 for the one in front. */
export const nearness = (x: Animated.Value, index: number, step: number) =>
  x.interpolate({
    inputRange: [(index - 1) * step, index * step, (index + 1) * step],
    outputRange: [0, 1, 0],
    extrapolate: 'clamp',
  });

/**
 * Which book is in front. The next one is as soon as it's the nearer of the two, so that buttons change colour along
 * with the light and not after it.
 */
export function useFront(x: Animated.Value, step: number, count: number, onFront: (index: number) => void) {
  const front = useRef(0);
  const tell = useRef(onFront);
  useEffect(() => {
    tell.current = onFront;
  });
  useEffect(() => {
    const id = x.addListener(({ value }) => {
      const nearest = Math.max(0, Math.min(count - 1, Math.round(value / step)));
      if (nearest === front.current) return;
      front.current = nearest;
      tell.current(nearest);
    });
    return () => x.removeListener(id);
  }, [count, step, x]);
  return front;
}

/** Every book's light, one over the other. Moving along turns one down as it turns the next one up. */
export function Lights({ items, x, step }: { items: readonly Item[]; x: Animated.Value; step: number }) {
  if (items.length === 0) return <Glow height={TOP_LIGHT} />;
  return (
    <View pointerEvents="none" style={styles.lights}>
      {items.map((item, i) => (
        <CoverTheme key={item.itemId} itemId={item.itemId} cover={item.coverArt}>
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: nearness(x, i, step) }]}>
            <Glow />
          </Animated.View>
        </CoverTheme>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lights: { position: 'absolute', left: 0, right: 0, top: 0, height: TOP_LIGHT },
});
