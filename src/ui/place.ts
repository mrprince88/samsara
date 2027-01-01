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

/** Something made for `large`, at `small` while `way` is 0. */
export function fromTo(way: Animated.Value, small: Place, large: Place) {
  const middle = ({ x, y, width, height }: Place) => ({ x: x + width / 2, y: y + height / 2 });
  const from = middle(small);
  const to = middle(large);
  return [
    { translateX: between(way, from.x - to.x, 0) },
    { translateY: between(way, from.y - to.y, 0) },
    { scaleX: between(way, small.width / large.width, 1) },
    { scaleY: between(way, small.height / large.height, 1) },
  ];
}

/** Something made for `small`, at `large` once `way` is 1. */
export function onTo(way: Animated.Value, small: Place, large: Place) {
  return [
    { translateX: between(way, 0, large.x + large.width / 2 - small.x - small.width / 2) },
    { translateY: between(way, 0, large.y + large.height / 2 - small.y - small.height / 2) },
    { scaleX: between(way, 1, large.width / small.width) },
    { scaleY: between(way, 1, large.height / small.height) },
  ];
}

export const placed = ({ x, y, width, height }: Place) => ({ left: x, top: y, width, height });

/** As large as it has to be to fill `place` with something of another shape, and in the middle of it. */
export function filling({ x, y, width, height }: Place, shape: number): Place {
  const across = Math.max(width, height / shape);
  const high = across * shape;
  return { x: x + (width - across) / 2, y: y + (height - high) / 2, width: across, height: high };
}

/** How a page comes that has nothing to come out of. Android moves its own pages in the same way, in res/anim. */
export const comesBy = (way: Animated.Value) => ({
  opacity: during(way, 0, 0.7, 0, 1),
  transform: [{ scale: between(way, 0.95, 1) }],
});
