import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { radius, space } from '../theme';
import { Txt } from './base';
import { Cover } from './Cover';
import { useBreath } from './motion';

/** A book on its way: its cover, breathing. */
export function Opening({ uri, title, creator }: { uri: string; title: string; creator?: string | null }) {
  const breath = useBreath(true, 1100);
  return (
    <View accessibilityLabel={`Opening ${title}`} accessible style={styles.page}>
      <Animated.View
        style={{
          opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }],
        }}
      >
        <Cover uri={uri} width={168} height={238} title={title} creator={creator} round={radius.m} shadow instant />
      </Animated.View>
      <Txt kind="label" tone="muted" style={styles.text}>
        Opening the book
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xl, paddingBottom: 56 },
  text: { textAlign: 'center' },
});
