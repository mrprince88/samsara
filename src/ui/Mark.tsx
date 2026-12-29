import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useColors } from '../theme';
import { Icon } from './icon';
import { isStill, Press, useBreath } from './motion';

/**
 * Samsara: a butterfly whose wings are an open book. `beat` goes from 0, spread flat, to 1, nearly shut.
 * Only ever decoration, so screen readers pass over it.
 */
export function Mark({ size, beat }: { size: number; beat: Animated.Value }) {
  const colors = useColors();
  const wing = (right: boolean) => (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          transform: [
            { perspective: size * 5 },
            { rotateY: beat.interpolate({ inputRange: [0, 1], outputRange: ['0deg', right ? '-68deg' : '68deg'] }) },
            { scaleX: right ? 1 : -1 },
          ],
        },
      ]}
    >
      <Icon name="mark_page" size={size} color={colors.primary} />
      <View style={StyleSheet.absoluteFill}>
        <Icon name="mark_tail" size={size} color={colors.accent} />
      </View>
    </Animated.View>
  );
  return (
    <View importantForAccessibility="no-hide-descendants" style={{ width: size, height: size }}>
      <Icon name="mark_feelers" size={size} color={colors.muted} />
      {wing(false)}
      {wing(true)}
    </View>
  );
}

/** Beats its wings for as long as it's there. */
export function Fluttering({ size = 60 }: { size?: number }) {
  return <Mark size={size} beat={useBreath(true, 420)} />;
}

/** Beats its wings a few times when it first appears, and again whenever it's touched. */
export function Resting({ size = 34 }: { size?: number }) {
  const beat = useRef(new Animated.Value(0)).current;
  const fly = useRef(() => {
    if (isStill()) return;
    const to = (toValue: number, duration: number) =>
      Animated.timing(beat, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    Animated.sequence([to(1, 210), to(0.15, 190), to(1, 190), to(0.15, 200), to(0.8, 220), to(0, 520)]).start();
  }).current;
  useEffect(() => {
    // Once the first books are on screen, so it never competes with them.
    const timer = setTimeout(fly, 900);
    return () => clearTimeout(timer);
  }, [fly]);
  return (
    <Press accessible={false} focusable={false} hitSlop={8} onPress={fly} shrink={0.9} testID="mark">
      <Mark size={size} beat={beat} />
    </Press>
  );
}
