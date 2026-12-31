import React, { type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, useLayout } from '../theme';

/** The words at the top of a search, with the way out beside them. */
export function SearchTop({ close, flush, children }: { close: ReactElement; flush?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  return (
    <View>
      <View style={wide ? null : styles.close}>{close}</View>
      <View style={[styles.words, { paddingTop: wide ? space.m : insets.top + (flush ? space.s : space.gutter) }]}>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: 'absolute', right: space.m, top: 0, zIndex: 1 },
  words: { paddingHorizontal: space.l },
});
