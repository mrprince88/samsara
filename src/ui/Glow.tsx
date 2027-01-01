import React, { useEffect, useState } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '../theme';
import { glideTo } from './motion';

/** Strongest at the top, and gone by the bottom without an edge to see. */
const light = (color: string) => ({
  backgroundImage: `linear-gradient(180deg, ${color} 0%, ${color}D9 28%, ${color}80 55%, ${color}2E 80%, ${color}00 100%)`,
});

/** Halfway, both are a bit over half as strong, or the page would get darker and lighter again. */
const COMING = { inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 0.38, 0.71, 0.92, 1] };
const GOING = { inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 0.92, 0.71, 0.38, 0] };

/** The light a cover throws on the page behind it. When the cover changes, one light turns into the other. */
export function Glow({ color, height, style }: { color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const { glow } = useColors();
  const wanted = color ?? glow;
  // Each change has a value of its own, as one that's set back would show the next light for a moment before it comes.
  const [lights, setLights] = useState(() => ({ now: wanted, before: wanted, shown: new Animated.Value(1) }));
  if (lights.now !== wanted) setLights({ now: wanted, before: lights.now, shown: new Animated.Value(0) });
  const { shown } = lights;
  useEffect(() => glideTo(shown, 1, 600), [shown]);
  return (
    <View pointerEvents="none" style={[styles.glow, height ? { height } : styles.full, style]}>
      {lights.before === lights.now ? null : (
        // Further down a light can be seen through, so the one before has to go as the next one comes.
        <Animated.View style={[StyleSheet.absoluteFill, light(lights.before), { opacity: shown.interpolate(GOING) }]} />
      )}
      <Animated.View style={[StyleSheet.absoluteFill, light(lights.now), { opacity: shown.interpolate(COMING) }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', left: 0, right: 0, top: 0 },
  full: { bottom: 0 },
});
