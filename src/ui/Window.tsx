import React, { type ReactNode } from 'react';
import { Animated, StyleSheet, useWindowDimensions } from 'react-native';
import { between, type Place } from './place';

/** How round the corners at its top and at its foot are, when `way` is 0 and when it's 1. */
interface Corners {
  top: readonly [number, number];
  foot: readonly [number, number];
}

const halfOf = ({ width, height }: Place) => Math.min(width, height) / 2;

/**
 * Shows what lies behind it, and grows from one place to another. In here everything stands where it does on the screen,
 * whatever the window does. Nothing is stretched, as it's four windows, one inside the other, that only move: each has one
 * of the corners, and ends well beyond the other three.
 */
export function Window({
  way,
  from,
  to,
  corners: { top, foot },
  children,
}: {
  way: Animated.Value;
  from: Place;
  to: Place;
  corners: Corners;
  children: ReactNode;
}) {
  const screen = useWindowDimensions();
  const width = Math.max(screen.width, from.width, to.width);
  const height = Math.max(screen.height, from.height, to.height);
  const size = { width, height };
  // A corner can't be rounder than half of what it's at, or it would be a bow there, and not an arc.
  const rounds = ([first, last]: readonly [number, number]) =>
    between(way, Math.min(first, halfOf(from)), Math.min(last, halfOf(to)));
  const up = rounds(top);
  const down = rounds(foot);
  const move = (x: (place: Place) => number, y: (place: Place) => number) => [
    { translateX: between(way, x(from), x(to)) },
    { translateY: between(way, y(from), y(to)) },
  ];
  return (
    <Animated.View
      style={[
        styles.window,
        size,
        {
          borderTopLeftRadius: up,
          transform: move(
            at => at.x,
            at => at.y,
          ),
        },
      ]}
    >
      <Animated.View
        style={[
          styles.window,
          size,
          {
            borderBottomRightRadius: down,
            transform: move(
              at => at.width - width,
              at => at.height - height,
            ),
          },
        ]}
      >
        <Animated.View
          style={[
            styles.window,
            size,
            {
              borderTopRightRadius: up,
              transform: move(
                () => 0,
                at => height - at.height,
              ),
            },
          ]}
        >
          <Animated.View
            style={[
              styles.window,
              size,
              {
                borderBottomLeftRadius: down,
                transform: move(
                  at => width - at.width,
                  at => at.height - height,
                ),
              },
            ]}
          >
            <Animated.View
              style={[
                styles.inside,
                size,
                {
                  transform: move(
                    at => -at.x,
                    at => height - at.y - at.height,
                  ),
                },
              ]}
            >
              {children}
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', left: 0, top: 0, overflow: 'hidden' },
  inside: { position: 'absolute', left: 0, top: 0 },
});
