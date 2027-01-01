import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { isProse, partsOfCode } from '../data/code';
import { radius, useColors } from '../theme';
import { Txt } from './base';
import { usePaper, useReadingType } from './reading';

/** Beside the letters of the text, those of a program look larger than they are. */
const SMALLER = 0.76;

/** Part of a program, as it was written. A line that's too long isn't broken: the whole of it moves aside under a finger. */
export function Code({ text, style }: { text: string; style?: StyleProp<ViewStyle> }) {
  const { ink, dark } = usePaper();
  const colors = useColors();
  const { fontSize } = useReadingType();
  const parts = useMemo(() => partsOfCode(text), [text]);
  const prose = useMemo(() => isProse(text), [text]);
  const size = Math.round(fontSize * SMALLER * 2) / 2;
  // The colour of the page is made for the app's own ground. On other paper the ink has to do.
  const light = colors.dark === dark ? colors.accent : ink;
  const look = {
    plain: null,
    word: { color: light, fontWeight: '700' },
    value: { color: light },
    aside: styles.aside,
  } as const;
  const code = (
    <Txt
      accessibilityHint="Code"
      selectable
      style={[styles.letters, { color: ink, fontSize: size, lineHeight: Math.round(size * 1.55) }]}
    >
      {parts.map((part, i) =>
        part.kind === 'plain' ? (
          part.text
        ) : (
          <Text key={i} style={look[part.kind]}>
            {part.text}
          </Text>
        ),
      )}
    </Txt>
  );
  return (
    <View style={[styles.box, { backgroundColor: dark ? '#FFFFFF12' : '#0000000D' }, style]} testID="code">
      {prose ? (
        <View style={styles.inside}>{code}</View>
      ) : (
        <ScrollView contentContainerStyle={styles.inside} horizontal showsHorizontalScrollIndicator={false}>
          {code}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: radius.m, overflow: 'hidden' },
  inside: { paddingHorizontal: 16, paddingVertical: 14 },
  letters: { fontFamily: 'monospace' },
  aside: { opacity: 0.62, fontStyle: 'italic' },
});
