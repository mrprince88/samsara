import { FlashList } from '@shopify/flash-list';
import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Contents } from '../data/epub';
import { sayHighlights, type Highlight } from '../data/highlights';
import { chapterName } from '../data/place';
import { clearMessage } from '../state/messages';
import { space, useColors } from '../theme';
import { Chip, FullMessage, Icon, IconButton, Txt } from './base';
import { dropHighlight, Quote } from './Highlighting';
import { Touch } from './motion';
import { MessageHost, Sheet, SHEET_SIDE, SheetTitle, SwipeAway } from './overlay';
import { useRowRemoval } from './voice';

/** The chapters of a book, and beside them what's highlighted in it. */
export function BookSheet({
  visible,
  onClose,
  contents,
  chapter,
  onChapter,
  highlights,
  title,
  author,
  onHighlight,
}: {
  visible: boolean;
  onClose: () => void;
  contents: readonly Contents[];
  /** The one that's open. */
  chapter: number;
  onChapter: (entry: Contents) => void;
  highlights: readonly Highlight[];
  title: string;
  author?: string | null;
  onHighlight: (one: Highlight) => void;
}) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    // What was said on the page isn't said again on the sheet.
    if (visible) clearMessage();
  }, [visible]);
  const chapters = contents.length > 1;
  const [asked, setAsked] = useState<'chapters' | 'highlights'>('chapters');
  const side = chapters ? asked : 'highlights';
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
            <Chip
              title="Highlights"
              selected={side === 'highlights'}
              onPress={() => setAsked('highlights')}
              testID="tab_highlights"
            />
          </View>
        ) : (
          <SheetTitle style={styles.flex}>Your highlights</SheetTitle>
        )}
        {side === 'highlights' && highlights.length > 0 ? (
          <IconButton
            name="share"
            label="Share all highlights"
            size={22}
            onPress={() => Share.share({ message: sayHighlights(highlights, title, author) })}
            testID="highlights_share"
          />
        ) : null}
      </View>
      {side === 'chapters' ? (
        <ChapterList contents={contents} chapter={chapter} onChapter={onChapter} />
      ) : (
        <HighlightList highlights={highlights} onHighlight={onHighlight} />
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
      contentContainerStyle={{ paddingHorizontal: SHEET_SIDE, paddingBottom: insets.bottom + space.l }}
      data={contents}
      style={styles.list}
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

/** Everything that's highlighted, in the order of the book. */
export function HighlightList({
  highlights,
  onHighlight,
}: {
  highlights: readonly Highlight[];
  onHighlight: (one: Highlight) => void;
}) {
  const insets = useSafeAreaInsets();
  if (highlights.length === 0) {
    return (
      <FullMessage
        icon="pen"
        title="No highlights yet"
        text="Hold a word on the page, drag the handles over as much as you like, and choose a colour."
        quiet
      />
    );
  }
  return (
    <FlashList
      contentContainerStyle={{ paddingHorizontal: SHEET_SIDE, paddingBottom: insets.bottom + space.l }}
      data={highlights}
      style={styles.list}
      keyboardShouldPersistTaps="handled"
      keyExtractor={one => String(one.id)}
      renderItem={({ item }) => (
        <SwipeAway onDelete={() => dropHighlight(item)}>
          <HighlightRow highlight={item} onPress={() => onHighlight(item)} />
        </SwipeAway>
      )}
      testID="highlights"
    />
  );
}

function HighlightRow({ highlight, onPress }: { highlight: Highlight; onPress: () => void }) {
  const colors = useColors();
  return (
    <View style={[styles.row, { backgroundColor: colors.surface }]}>
      <Touch
        {...useRowRemoval()}
        accessibilityRole="button"
        android_ripple={{ color: colors.border }}
        onPress={onPress}
        style={styles.highlight}
        testID="highlight"
      >
        <Quote of={highlight} lines={4}>
          {highlight.note ? (
            <Txt kind="heading" style={styles.note}>
              {highlight.note}
            </Txt>
          ) : null}
          <Txt kind="label" tone="muted" style={styles.place}>
            {highlight.block < 0 ? 'No longer in this copy of the book' : highlight.chapter}
          </Txt>
        </Quote>
      </Touch>
      <IconButton
        name="trash"
        label="Delete this highlight"
        color={colors.muted}
        size={21}
        onPress={() => dropHighlight(highlight)}
        testID="highlight_delete"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // As far as the sheet goes, so that the mark of how far one is stands at its edge and not on the words.
  list: { flex: 1, marginHorizontal: -SHEET_SIDE },
  strong: { fontWeight: '700' },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 48, marginBottom: space.s },
  tabs: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chapter: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingVertical: space.s },
  // The button's own room reaches past the edge, so that the picture on it stands at the edge.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginRight: -13 },
  highlight: { flex: 1, paddingVertical: 13 },
  note: { marginTop: 7 },
  place: { marginTop: 7 },
});
