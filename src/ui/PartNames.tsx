import React, { useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View, type LayoutRectangle } from 'react-native';
import { space, useColors } from '../theme';
import { Txt } from './base';
import { Touch } from './motion';

/** How high they are. */
export const PARTS_HEIGHT = 48;

/** Where to scroll to for one of them, with some of the one before it still to be seen. */
const before = ({ x, width }: LayoutRectangle) => Math.max(0, x - width);

/** They're large already. Any larger, the last of four would be out of sight, and nothing would say that it's there. */
const MOST = 1.15;

/** The parts of a home under the name of the app. The one that's open has a mark under it. */
export function PartNames<T extends string>({
  names,
  part,
  label,
  onChoose,
}: {
  names: readonly T[];
  part: T;
  /** What they're parts of, for screen readers. */
  label: string;
  onChoose: (part: T) => void;
}) {
  const colors = useColors();
  const row = useRef<React.ElementRef<typeof ScrollView>>(null);
  const places = useRef(new Map<T, LayoutRectangle>());

  // On a small phone they don't all fit, and the one that's open has to be seen whole.
  useEffect(() => {
    const place = places.current.get(part);
    if (place) {
      row.current?.scrollTo({ x: before(place), animated: true });
    }
  }, [part]);

  return (
    <ScrollView
      ref={row}
      accessibilityLabel={label}
      accessibilityRole="tablist"
      contentContainerStyle={styles.parts}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
    >
      {names.map(name => {
        const chosen = name === part;
        return (
          <Touch
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: chosen }}
            hitSlop={{ left: 8, right: 8 }}
            onLayout={({ nativeEvent: { layout } }) => {
              places.current.set(name, layout);
              if (chosen) {
                row.current?.scrollTo({ x: before(layout), animated: false });
              }
            }}
            onPress={() => onChoose(name)}
            style={styles.part}
            testID={`part_${name}`}
          >
            <Txt kind="title" maxFontSizeMultiplier={MOST} tone={chosen ? 'text' : 'muted'} style={styles.name}>
              {name}
            </Txt>
            <View style={[styles.mark, chosen && { backgroundColor: colors.accent }]} />
          </Touch>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 0, height: PARTS_HEIGHT },
  parts: { gap: 20, paddingHorizontal: space.l },
  part: { height: PARTS_HEIGHT, justifyContent: 'center' },
  name: { fontSize: 20 },
  mark: { position: 'absolute', left: 0, right: 0, bottom: 3, height: 3, borderRadius: 2 },
});
