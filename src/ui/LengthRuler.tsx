import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { space, useColors, useLayout } from '../theme';
import { Txt } from './base';
import { nearness } from './Lights';
import { Touch } from './motion';

const HOUR = 3600;
const about = (hours: number, short: string, full: string) => ({
  short,
  full,
  from: Math.round(hours * 0.62 * HOUR),
  to: Math.round(hours * 1.3 * HOUR),
});

/** How long a recording can be. Each stop takes in what's a bit shorter and a bit longer. */
export const LENGTHS = [
  { short: 'Any', full: 'Any length', from: 1, to: 1_000 * HOUR },
  about(0.5, '½ h', 'Half an hour'),
  about(1, '1 h', 'About an hour'),
  about(2, '2 h', 'About 2 hours'),
  about(3, '3 h', 'About 3 hours'),
  about(5, '5 h', 'About 5 hours'),
  about(8, '8 h', 'About 8 hours'),
  about(12, '12 h', 'About 12 hours'),
  about(20, '20 h', 'About 20 hours'),
  { short: '30 h', full: '30 hours or more', from: 26 * HOUR, to: 1_000 * HOUR },
] as const;

const STEP = 72;
const TICKS = [0, 1, 2, 3];

/** A ruler to slide under a needle: how much time there is for listening. */
export function LengthRuler({ onChange }: { onChange: (index: number) => void }) {
  const { width } = useLayout();
  const colors = useColors();
  const x = useRef(new Animated.Value(0)).current;
  const ruler = useRef<ScrollViewInstance>(null);
  const [room, setRoom] = useState(width);
  const [at, setAt] = useState(0);
  // The words change as the ruler passes, and the books once it stops.
  useEffect(() => {
    const id = x.addListener(({ value }) => setAt(Math.max(0, Math.min(LENGTHS.length - 1, Math.round(value / STEP)))));
    return () => x.removeListener(id);
  }, [x]);
  const go = (index: number) => {
    const to = Math.max(0, Math.min(LENGTHS.length - 1, index));
    ruler.current?.scrollTo({ x: to * STEP });
    return to;
  };
  return (
    <View
      accessible
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel="Pick a length"
      accessibilityRole="adjustable"
      accessibilityValue={{ text: LENGTHS[at].full }}
      onAccessibilityAction={e => onChange(go(at + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))}
      testID="length_ruler"
    >
      {/* Said once, by the ruler itself. */}
      <View importantForAccessibility="no-hide-descendants" style={styles.words}>
        <Txt kind="label" tone="muted">
          Pick a length
        </Txt>
        <Txt kind="title" style={styles.full}>
          {LENGTHS[at].full}
        </Txt>
      </View>
      <View importantForAccessibility="no-hide-descendants" onLayout={e => setRoom(e.nativeEvent.layout.width)}>
        <Animated.ScrollView
          ref={ruler}
          contentContainerStyle={{ paddingHorizontal: (room - STEP) / 2 }}
          decelerationRate="fast"
          horizontal
          onMomentumScrollEnd={e => onChange(Math.round(e.nativeEvent.contentOffset.x / STEP))}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          snapToInterval={STEP}
        >
          {LENGTHS.map(({ short }, i) => (
            <Touch key={short} onPress={() => go(i)} style={styles.stop} testID={`length_${i}`}>
              <View style={styles.ticks}>
                {TICKS.map(tick =>
                  // Nothing comes after the last stop.
                  tick > 0 && i === LENGTHS.length - 1 ? null : (
                    <View
                      key={tick}
                      style={[
                        styles.tick,
                        { left: STEP / 2 + (tick * STEP) / TICKS.length - 1, backgroundColor: colors.muted },
                        tick === 0 ? styles.long : styles.short,
                      ]}
                    />
                  ),
                )}
              </View>
              <Animated.View
                style={{
                  opacity: nearness(x, i, STEP).interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] }),
                }}
              >
                <Txt kind="small" maxFontSizeMultiplier={1.3} style={styles.name}>
                  {short}
                </Txt>
              </Animated.View>
            </Touch>
          ))}
        </Animated.ScrollView>
        <View pointerEvents="none" style={[styles.needle, { left: room / 2 - 2, backgroundColor: colors.primary }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { alignItems: 'center', gap: 1, marginTop: space.s, marginBottom: space.s },
  full: { fontWeight: '800' },
  stop: { width: STEP, height: 58, alignItems: 'center', justifyContent: 'flex-end' },
  ticks: { position: 'absolute', left: 0, top: 0, height: 30, width: STEP },
  tick: { position: 'absolute', width: 2, borderRadius: 1, bottom: 0 },
  long: { height: 20, opacity: 0.9 },
  short: { height: 10, opacity: 0.45 },
  name: { fontWeight: '600' },
  needle: { position: 'absolute', top: 0, width: 4, height: 30, borderRadius: 2 },
});
