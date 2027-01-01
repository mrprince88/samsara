import type { RefObject } from 'react';
import { Animated, Dimensions, type ViewInstance } from 'react-native';

/** Where something is on the screen. */
export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Null if there's nothing of it on the screen. */
export function placeOf(box: ViewInstance | null | undefined): Place | null {
  const at = box?.getBoundingClientRect();
  if (!at || at.width <= 0 || at.height <= 0) return null;
  const { width, height } = Dimensions.get('window');
  const middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  const isInSight = middle.x > 0 && middle.x < width && middle.y > 0 && middle.y < height;
  return isInSight ? { x: at.x, y: at.y, width: at.width, height: at.height } : null;
}

export type Box = RefObject<ViewInstance | null>;

/** From `a` when `way` is 0 to `b` when it's 1. */
export const between = (way: Animated.Value, a: number, b: number) =>
  way.interpolate({ inputRange: [0, 1], outputRange: [a, b] });

/** From `a` to `b` while `way` goes from `start` to `end`. */
export const during = (way: Animated.Value, start: number, end: number, a: number, b: number) =>
  way.interpolate({ inputRange: [start, end], outputRange: [a, b], extrapolate: 'clamp' });

/** How a page comes that has nothing to come out of. Android moves its own pages in the same way, in res/anim. */
export const comesBy = (way: Animated.Value) => ({
  opacity: during(way, 0, 0.7, 0, 1),
  transform: [{ scale: between(way, 0.95, 1) }],
});
