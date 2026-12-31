import React, { type ReactElement, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, useLayout } from '../theme';

/** How far down a title starts to be level with the round buttons beside it, however large its letters are. */
export const besideButtons = (fontScale: number) => Math.max(0, 24.5 - 16.5 * fontScale);

/** The words at the top of a search, with the way out beside them. */
export function SearchTop({ close, flush, children }: { close: ReactElement; flush?: boolean; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { wide, fontScale } = useLayout();
  const top = insets.top + space.s + (flush ? 0 : besideButtons(fontScale));
  return (
    <View>
      <View style={wide ? null : styles.close}>{close}</View>
      <View style={[styles.words, { paddingTop: wide ? space.m : top }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: 'absolute', right: space.m, top: 0, zIndex: 1 },
  words: { paddingHorizontal: space.l },
});
