import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { usePlayer } from '../state/player';
import { useBreath } from './motion';

/** Dances beside the part that's playing. */
export function Bars({ color }: { color: string }) {
  const playing = usePlayer(s => s.playing);
  const slow = useBreath(playing, 520);
  const fast = useBreath(playing, 340);
  const heights = [
    fast.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
    slow.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0.3] }),
    fast.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0.4] }),
  ];
  return (
    <View style={styles.bars}>
      {heights.map((scaleY, i) => (
        <Animated.View key={i} style={[styles.dancing, { backgroundColor: color, transform: [{ scaleY }] }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 18 },
  dancing: { width: 4, height: 18, borderRadius: 2, transformOrigin: 'bottom' },
});
