import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type GestureResponderEvent,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { create } from 'zustand';
import { Icon } from './icon';
import type { IconName } from './icons';

/** Everything that moves lives on the native side, so a busy screen can't make it stutter. */
const native = { useNativeDriver: true } as const;

/** True when the device is set to remove animations. Things then change without moving. */
const useStillness = create(() => ({ still: false }));
AccessibilityInfo.isReduceMotionEnabled().then(still => useStillness.setState({ still }));
AccessibilityInfo.addEventListener('reduceMotionChanged', still => useStillness.setState({ still }));
export const useStill = () => useStillness(s => s.still);
export const isStill = () => useStillness.getState().still;

/** Moves a value with a little give, or puts it there at once. */
export function springTo(value: Animated.Value, toValue: number, bounciness = 6, speed = 16) {
  if (isStill()) return value.setValue(toValue);
  Animated.spring(value, { toValue, bounciness, speed, ...native }).start();
}

export function glideTo(value: Animated.Value, toValue: number, duration = 260, then?: () => void) {
  if (isStill()) {
    value.setValue(toValue);
    then?.();
    return;
  }
  Animated.timing(value, { toValue, duration, easing: Easing.out(Easing.cubic), ...native }).start(
    ({ finished }) => finished && then?.(),
  );
}

/** How far a finger may stray from where it came down before it has changed its mind. */
const STRAY = 56;
/** How long a finger rests on something before it's held, in milliseconds. */
export const HELD = 380;
const ANYWHERE = 100_000;

/**
 * Pressable, for things that may have been moved. It asks the layout whether a finger is still on the button, and the
 * layout forgets where a finished movement left something once anything on it is drawn again: over the keyboard, the
 * search bar was taken to be at the bottom of the screen, and only a finger that kept perfectly still could press what's
 * on it. So this goes by how far the finger went instead.
 */
export function Touch({ onPress, onPressIn, onPressOut, onPressMove, ...rest }: PressableProps) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const strayed = useRef(false);
  const move = (event: GestureResponderEvent) => {
    onPressMove?.(event);
    if (!start.current) return;
    const { pageX, pageY } = event.nativeEvent;
    const gone = Math.hypot(pageX - start.current.x, pageY - start.current.y) > STRAY;
    if (gone === strayed.current) return;
    strayed.current = gone;
    (gone ? onPressOut : onPressIn)?.(event);
  };
  return (
    <Pressable
      {...rest}
      onPress={event => {
        // A screen reader presses without a finger, and what the last finger did is nothing to it.
        const gone = strayed.current && event.nativeEvent.touches !== undefined;
        strayed.current = false;
        if (!gone) onPress?.(event);
      }}
      onPressIn={event => {
        start.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        strayed.current = false;
        onPressIn?.(event);
      }}
      onPressMove={move}
      onPressOut={event => {
        start.current = null;
        onPressOut?.(event);
      }}
      pressRetentionOffset={ANYWHERE}
    />
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Touch);

/** Something to press that gives way under the finger. */
export function Press({
  style,
  shrink = 0.96,
  children,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  /** How small it gets. Large things need less. */
  shrink?: number;
  children?: ReactNode;
}) {
  const down = useRef(new Animated.Value(0)).current;
  const still = useStill();
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={event => {
        springTo(down, 1, 0, 50);
        rest.onPressIn?.(event);
      }}
      onPressOut={event => {
        springTo(down, 0, 10, 20);
        rest.onPressOut?.(event);
      }}
      style={[
        style,
        still
          ? { opacity: down.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }) }
          : { transform: [{ scale: down.interpolate({ inputRange: [0, 1], outputRange: [1, shrink] }) }] },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}

/** Rises into place the first time it's shown. */
export function Appear({
  delay = 0,
  rise = 18,
  style,
  children,
}: {
  delay?: number;
  rise?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const shown = useRef(new Animated.Value(isStill() ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.timing(shown, {
      toValue: 1,
      delay,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      ...native,
    });
    if (!isStill()) animation.start();
    return () => animation.stop();
  }, [shown, delay]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: shown,
          transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Keeps the place of what isn't here yet, and fades it in once it is. */
export function Arrive({
  here,
  style,
  children,
}: {
  here: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const shown = useRef(new Animated.Value(here ? 1 : 0)).current;
  useEffect(() => {
    if (here) glideTo(shown, 1, 380);
    else shown.setValue(0);
  }, [here, shown]);
  return (
    <Animated.View
      importantForAccessibility={here ? 'auto' : 'no-hide-descendants'}
      pointerEvents={here ? 'auto' : 'none'}
      style={[style, { opacity: shown }]}
    >
      {children}
    </Animated.View>
  );
}

/** Goes from 0 to 1 and back for as long as `on`. */
export function useBreath(on: boolean, duration = 900) {
  const breath = useRef(new Animated.Value(0)).current;
  const still = useStill();
  useEffect(() => {
    if (!on || still) {
      breath.setValue(0);
      return;
    }
    const to = (toValue: number) =>
      Animated.timing(breath, { toValue, duration, easing: Easing.inOut(Easing.sin), ...native });
    const loop = Animated.loop(Animated.sequence([to(1), to(0)]));
    loop.start();
    return () => loop.stop();
  }, [breath, on, still, duration]);
  return breath;
}

/** An icon that pops when it turns into another one: play into pause, an empty heart into a full one. */
export function SwapIcon({ name, size, color }: { name: IconName; size?: number; color?: string }) {
  const grown = useRef(new Animated.Value(1)).current;
  const before = useRef(name);
  useEffect(() => {
    if (before.current === name) return;
    before.current = name;
    if (isStill()) return;
    grown.setValue(0.55);
    springTo(grown, 1, 14, 18);
  }, [grown, name]);
  return (
    <Animated.View style={{ transform: [{ scale: grown }] }}>
      <Icon name={name} size={size} color={color} />
    </Animated.View>
  );
}

const SPARKS = 10;

/** Sparks that fly out from the middle of whatever they're put in, when `on` turns true in front of you. */
export function Burst({ on, colors, reach = 34 }: { on: boolean; colors: readonly string[]; reach?: number }) {
  const out = useRef(new Animated.Value(0)).current;
  const before = useRef(on);
  const [flying, setFlying] = useState(false);
  useEffect(() => {
    const begins = on && !before.current;
    before.current = on;
    if (!begins || isStill()) return;
    out.setValue(0);
    setFlying(true);
    const animation = Animated.timing(out, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      ...native,
    });
    animation.start(() => setFlying(false));
    return () => animation.stop();
  }, [on, out]);
  if (!flying) return null;
  return (
    <View pointerEvents="none" style={styles.burst}>
      {Array.from({ length: SPARKS }, (_, i) => {
        const near = i % 2 === 0;
        return (
          <Animated.View
            key={i}
            style={[
              styles.spark,
              {
                backgroundColor: colors[i % colors.length],
                opacity: out.interpolate({ inputRange: [0, 0.55, 1], outputRange: [1, 1, 0] }),
                transform: [
                  { rotate: `${(360 / SPARKS) * i}deg` },
                  {
                    translateY: out.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-8, near ? -reach : -reach * 0.7],
                    }),
                  },
                  { scale: out.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.3, near ? 1 : 0.7, 0.2] }) },
                ],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  burst: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', width: 7, height: 7, borderRadius: 4 },
});
