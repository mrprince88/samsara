import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { HINDI } from '../data/query';
import { headline } from '../data/text';
import type { Browsed } from '../state/browse';
import { space } from '../theme';
import { Button, Chip, Loading } from './base';

/** Subjects to narrow a side down to. The first one is everything that was picked by hand. */
export function SubjectBar({
  subjects,
  chosen,
  onChoose,
}: {
  subjects: readonly string[];
  chosen: string | null;
  onChoose: (subject: string | null) => void;
}) {
  return (
    <ScrollView
      accessibilityRole="tablist"
      contentContainerStyle={styles.bar}
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      <Chip title="Popular" selected={chosen === null} onPress={() => onChoose(null)} testID="subject_all" />
      {subjects.map(subject => (
        <Chip
          key={subject}
          title={subject === HINDI ? 'हिंदी' : headline(subject)}
          label={subject === HINDI ? 'Hindi books' : undefined}
          selected={chosen === subject}
          onPress={() => onChoose(chosen === subject ? null : subject)}
          testID="subject_chip"
        />
      ))}
    </ScrollView>
  );
}

/** Under a subject's books, while more of them are on their way or when they couldn't be had. */
export function SubjectEnd({ browsed: { loading, failed, more } }: { browsed: Browsed }) {
  if (!loading && !failed) return null;
  return (
    <View style={styles.end}>
      {loading ? <Loading /> : <Button title="Try again" quiet onPress={more} testID="more_again" />}
    </View>
  );
}

const styles = StyleSheet.create({
  end: { minHeight: 120, alignItems: 'center', justifyContent: 'center' },
  bar: { gap: space.s, paddingHorizontal: space.l, paddingBottom: space.gutter },
});
