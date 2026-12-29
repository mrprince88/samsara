import React from 'react';
import { Animated, StyleSheet, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { shortTitle } from '../data/text';
import type { Item } from '../data/types';
import { Txt } from './base';

/**
 * What's in front, in words: what it's called, and who it's by. Titles all start in one place and are of one size,
 * and there's always room for a long one, so that nothing around them moves from one book to the next.
 */
export function FrontWords({
  items,
  x,
  step,
  note,
  lines,
  title,
  centered,
  style,
}: {
  items: readonly Item[];
  /** How far the covers have been moved, and how far it is from one to the next. */
  x: Animated.Value;
  step: number;
  note: (item: Item) => string | null | undefined;
  /** Room for a title. */
  lines: number;
  title: StyleProp<TextStyle>;
  centered?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const fade = (i: number) =>
    x.interpolate({
      inputRange: [(i - 0.5) * step, i * step, (i + 0.5) * step],
      // The first and the last don't make way for anything when they're pulled further.
      outputRange: [i === 0 ? 1 : 0, 1, i === items.length - 1 ? 1 : 0],
      extrapolate: 'clamp',
    });
  return (
    <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={style}>
      {/* As high as the longest title may be, whatever the typeface and the size of the text. */}
      <Txt kind="display" style={title}>
        {Array(lines).fill(' ').join('\n')}
      </Txt>
      <Txt kind="label" style={styles.note}>
        {' '}
      </Txt>
      {items.map((item, i) => (
        <Animated.View key={item.itemId} style={[styles.over, { opacity: fade(i) }]}>
          <Txt
            kind="display"
            numberOfLines={lines}
            style={[title, centered && styles.centered]}
            textBreakStrategy="balanced"
          >
            {shortTitle(item.title)}
          </Txt>
          <Txt kind="label" tone="muted" numberOfLines={1} style={[styles.note, centered && styles.centered]}>
            {note(item)}
          </Txt>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: 4 },
  centered: { textAlign: 'center' },
  over: { position: 'absolute', left: 0, right: 0, top: 0 },
});
