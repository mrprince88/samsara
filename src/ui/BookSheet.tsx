import { FlashList } from '@shopify/flash-list';
import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Contents } from '../data/epub';
import { sayMarks, type Mark } from '../data/marks';
import { chapterName } from '../data/place';
import { clearMessage } from '../state/messages';
import { space, useColors } from '../theme';
import { Chip, FullMessage, Icon, IconButton, Txt } from './base';
import { dropMark, Quote } from './Marking';
import { Touch } from './motion';
import { MessageHost, Sheet, SheetTitle, SwipeAway } from './overlay';
import { useRowRemoval } from './voice';

/** The chapters of a book, and beside them what's marked in it. */
export function BookSheet({
  visible,
  onClose,
  contents,
  chapter,
  onChapter,
  marks,
  title,
  author,
  onMark,
}: {
  visible: boolean;
  onClose: () => void;
  contents: readonly Contents[];
  /** The one that's open. */
  chapter: number;
  onChapter: (entry: Contents) => void;
  marks: readonly Mark[];
  title: string;
  author?: string | null;
  onMark: (mark: Mark) => void;
}) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    // What was said on the page isn't said again on the sheet.
    if (visible) clearMessage();
  }, [visible]);
  const chapters = contents.length > 1;
  const [asked, setAsked] = useState<'chapters' | 'marks'>('chapters');
  const side = chapters ? asked : 'marks';
  return (
    <Sheet visible={visible} onClose={onClose} tall>
      <View style={styles.top}>
        {chapters ? (
          <View accessibilityRole="tablist" style={styles.tabs}>
            <Chip
              title="Chapters"
              selected={side === 'chapters'}
              onPress={() => setAsked('chapters')}
              testID="tab_chapters"
            />
            <Chip title="Marks" selected={side === 'marks'} onPress={() => setAsked('marks')} testID="tab_marks" />
          </View>
        ) : (
          <SheetTitle style={styles.flex}>Your marks</SheetTitle>
        )}
        {side === 'marks' && marks.length > 0 ? (
          <IconButton
            name="share"
            label="Share all marks"
            size={22}
            onPress={() => Share.share({ message: sayMarks(marks, title, author) })}
            testID="marks_share"
          />
        ) : null}
      </View>
      {side === 'chapters' ? (
        <ChapterList contents={contents} chapter={chapter} onChapter={onChapter} />
      ) : (
        <MarkList marks={marks} onMark={onMark} />
      )}
      {/* The page's own is behind the sheet. */}
      <MessageHost bottom={insets.bottom + space.m} />
    </Sheet>
  );
}

function ChapterList({
  contents,
  chapter,
  onChapter,
}: {
  contents: readonly Contents[];
  chapter: number;
  onChapter: (entry: Contents) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <FlashList
      contentContainerStyle={{ paddingBottom: insets.bottom + space.l }}
      data={contents}
      initialScrollIndex={Math.max(0, chapter - 3)}
      keyExtractor={(_, i) => String(i)}
      renderItem={({ item, index }) => {
        const here = index === chapter;
        return (
          <Touch
            accessibilityRole="button"
            accessibilityState={{ selected: here }}
            android_ripple={{ color: colors.border }}
            onPress={() => onChapter(item)}
            style={styles.chapter}
            testID="epub_chapter"
          >
            <Txt style={[styles.flex, here && styles.strong]} tone={here ? 'accent' : 'text'}>
              {chapterName(item.title)}
            </Txt>
            {here ? <Icon name="book" size={18} color={colors.accent} /> : null}
          </Touch>
        );
      }}
    />
  );
}

/** Everything that's marked, in the order of the book. Swipe one away to take the mark off. */
export function MarkList({ marks, onMark }: { marks: readonly Mark[]; onMark: (mark: Mark) => void }) {
  const insets = useSafeAreaInsets();
  if (marks.length === 0) {
    return (
      <FullMessage
        icon="pen"
        title="Nothing marked yet"
        text="Hold a sentence on the page to mark it. You can add a note, copy it or share it."
        quiet
      />
    );
  }
  return (
    <FlashList
      contentContainerStyle={{ paddingBottom: insets.bottom + space.l }}
      data={marks}
      keyboardShouldPersistTaps="handled"
      keyExtractor={mark => String(mark.id)}
      renderItem={({ item }) => (
        <SwipeAway onDelete={() => dropMark(item)}>
          <MarkRow mark={item} onPress={() => onMark(item)} />
        </SwipeAway>
      )}
      testID="marks"
    />
  );
}

function MarkRow({ mark, onPress }: { mark: Mark; onPress: () => void }) {
  const colors = useColors();
  return (
    <Touch
      {...useRowRemoval()}
      accessibilityRole="button"
      android_ripple={{ color: colors.border }}
      onPress={onPress}
      style={[styles.mark, { backgroundColor: colors.surface }]}
      testID="mark"
    >
      <Quote mark={mark} lines={4}>
        {mark.note ? (
          <Txt kind="heading" style={styles.note}>
            {mark.note}
          </Txt>
        ) : null}
        <Txt kind="label" tone="muted" style={styles.place}>
          {mark.block < 0 ? 'No longer in this copy of the book' : mark.chapter}
        </Txt>
      </Quote>
    </Touch>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '700' },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 48, marginBottom: space.s },
  tabs: { flex: 1, flexDirection: 'row', gap: space.s },
  chapter: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  mark: { paddingVertical: 13 },
  note: { marginTop: 7 },
  place: { marginTop: 7 },
});
