import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { radius, space } from '../theme';
import { Txt } from './base';
import { Cover } from './Cover';
import { glideTo, LIGHTS, useBreath } from './motion';

/** Its own cover has just swung open. Most books are here before there's a need for another one. */
const PATIENCE = 500;

/** A book on its way: its cover, breathing. `arrived` is how much of it is there, for one that takes a while. */
export function Opening({
  uri,
  title,
  creator,
  arrived = '',
}: {
  uri: string;
  title: string;
  creator?: string | null;
  arrived?: string;
}) {
  const breath = useBreath(true, 1100);
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const timer = setTimeout(() => glideTo(shown, 1, LIGHTS), PATIENCE);
    return () => clearTimeout(timer);
  }, [shown]);
  return (
    <Animated.View
      accessibilityLabel={`Opening ${title}${arrived && `. ${arrived}`}`}
      accessible
      style={[styles.page, { opacity: shown }]}
    >
      <Animated.View
        style={{
          opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
        }}
      >
        <Cover uri={uri} width={168} height={238} title={title} creator={creator} round={radius.m} shadow instant />
      </Animated.View>
      {/* Two lines from the start, so that nothing moves when the second one has something to say. */}
      <Txt kind="label" tone="muted" style={styles.text}>
        {`Opening the book\n${arrived}`}
      </Txt>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingBottom: 56 },
  text: { textAlign: 'center' },
});
