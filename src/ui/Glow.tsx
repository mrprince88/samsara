import React, { useLayoutEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '../theme';
import { glideTo } from './motion';

/** Strongest at the top, and gone by the bottom without an edge to see. */
const light = (color: string) => ({
  backgroundImage: `linear-gradient(180deg, ${color} 0%, ${color}D9 28%, ${color}80 55%, ${color}2E 80%, ${color}00 100%)`,
});

/** The light a cover throws on the page behind it. When the cover changes, one light turns into the other. */
export function Glow({ color, height, style }: { color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const { glow } = useColors();
  const wanted = color ?? glow;
  const [lights, setLights] = useState({ now: wanted, before: wanted });
  if (lights.now !== wanted) setLights({ now: wanted, before: lights.now });
  const shown = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => {
    if (lights.now === lights.before) return;
    shown.setValue(0);
    glideTo(shown, 1, 600);
  }, [shown, lights]);
  return (
    <View pointerEvents="none" style={[styles.glow, height ? { height } : styles.full, style]}>
      {lights.before === lights.now ? null : <View style={[StyleSheet.absoluteFill, light(lights.before)]} />}
      <Animated.View style={[StyleSheet.absoluteFill, light(lights.now), { opacity: shown }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', left: 0, right: 0, top: 0 },
  full: { bottom: 0 },
});
