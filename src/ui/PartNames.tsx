import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { space, useColors } from '../theme';
import { Txt } from './base';
import { Touch } from './motion';

/** How high they are. */
export const PARTS_HEIGHT = 48;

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
  return (
    <ScrollView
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
            onPress={() => onChoose(name)}
            style={styles.part}
            testID={`part_${name}`}
          >
            <Txt kind="title" maxFontSizeMultiplier={1.3} tone={chosen ? 'text' : 'muted'} style={styles.name}>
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
