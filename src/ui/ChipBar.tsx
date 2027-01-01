import React, { useRef } from 'react';
import { ScrollView, StyleSheet, type ScrollViewInstance } from 'react-native';
import { space } from '../theme';
import { Chip } from './base';
import { isStill } from './motion';

export interface Choice<T> {
  of: T;
  title: string;
  testID?: string;
}

/** Parts to choose from, each a button. The chosen one moves into sight, also when the page opens with it. */
export function ChipBar<T extends string | null>({
  choices,
  chosen,
  onChoose,
}: {
  choices: readonly Choice<T>[];
  chosen: T;
  onChoose: (of: T) => void;
}) {
  const bar = useRef<ScrollViewInstance>(null);
  const places = useRef(new Map<T, number>()).current;
  const opened = useRef(chosen).current;
  const show = (of: T, animated: boolean) =>
    bar.current?.scrollTo({ x: Math.max(0, (places.get(of) ?? 0) - BEFORE), animated });
  return (
    <ScrollView
      ref={bar}
      accessibilityRole="tablist"
      contentContainerStyle={styles.bar}
      horizontal
      // Whichever comes last: how long the row is, or where the chosen one stands in it.
      onContentSizeChange={() => show(opened, false)}
      showsHorizontalScrollIndicator={false}
    >
      {choices.map(({ of, title, testID = 'choice' }) => (
        <Chip
          key={title}
          title={title}
          selected={of === chosen}
          onLayout={x => {
            places.set(of, x);
            if (of === opened && of === chosen) show(of, false);
          }}
          onPress={() => {
            onChoose(of);
            show(of, !isStill());
          }}
          testID={testID}
        />
      ))}
    </ScrollView>
  );
}

/** So much of the one before it stays in sight. */
const BEFORE = space.l + 44;

const styles = StyleSheet.create({
  bar: { gap: space.s, paddingHorizontal: space.l, paddingBottom: space.gutter },
});
