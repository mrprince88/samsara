import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { features } from '../config';
import { plainQuote, type Highlight } from '../data/highlights';
import { useHighlightedBooks } from '../data/markdown';
import type { Nav } from '../nav/types';
import { space, useColors } from '../theme';
import { penOf } from '../theme/pens';
import { FullMessage, IconButton, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import { Press } from '../ui/motion';
import { Screen, useClockShade } from '../ui/screen';
import { useReadFirst } from '../ui/voice';

type Row =
  | { type: 'book'; key: string; title: string; author: string | null }
  | { type: 'quote'; key: string; one: Highlight };

/** Everything that was highlighted, book by book. Each leads to its place, and there's a way back from there. */
export function HighlightsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const first = useReadFirst('highlights');
  const { shade, onScroll } = useClockShade();
  const books = useHighlightedBooks();
  const rows = useMemo(
    () =>
      // The book that was highlighted in last comes first.
      [...books]
        .sort((a, b) => latest(b.highlights) - latest(a.highlights))
        .flatMap(({ itemId, title, author, highlights }): Row[] => [
          { type: 'book', key: `${itemId}/${title}`, title, author },
          ...highlights.map((one): Row => ({ type: 'quote', key: String(one.id), one })),
        ]),
    [books],
  );
  const open = ({ fileId, itemId, block, from }: Highlight) =>
    navigation.navigate('Reader', {
      fileId,
      itemId: features.onlineReader ? itemId : undefined,
      look: { block, from, at: Date.now() },
    });
  return (
    <Screen>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        getItemType={row => row.type}
        keyExtractor={row => row.key}
        ListEmptyComponent={
          <FullMessage
            quiet
            icon="pen"
            title="Nothing highlighted yet"
            text="Hold a word in a book to highlight it. You’ll find it here again."
          />
        }
        ListHeaderComponent={
          <View>
            <Glow height={420} />
            <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
              <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
              <Txt ref={first} accessibilityRole="header" kind="page" style={styles.flex}>
                Highlights
              </Txt>
            </View>
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item: row }) =>
          row.type === 'book' ? (
            <View style={styles.book}>
              <Txt accessibilityRole="header" kind="title" numberOfLines={2}>
                {row.title}
              </Txt>
              {row.author ? (
                <Txt kind="label" numberOfLines={1} tone="muted">
                  {row.author}
                </Txt>
              ) : null}
            </View>
          ) : (
            <Quote one={row.one} onPress={() => open(row.one)} />
          )
        }
        showsVerticalScrollIndicator={false}
        testID="highlights"
      />
      {shade}
    </Screen>
  );
}

const latest = (highlights: readonly Highlight[]) => Math.max(...highlights.map(({ id }) => id));

function Quote({ one, onPress }: { one: Highlight; onPress: () => void }) {
  const { dark } = useColors();
  const pen = penOf(one.color);
  return (
    <Press
      accessibilityHint="Opens the book there"
      accessibilityRole="button"
      onPress={onPress}
      shrink={0.98}
      style={styles.quote}
      testID="highlight"
    >
      <View style={[styles.pen, { backgroundColor: dark ? pen.color : pen.deep }]} />
      <View style={styles.words}>
        <Txt numberOfLines={6}>{plainQuote(one.quote)}</Txt>
        {one.note ? (
          <Txt kind="item" numberOfLines={4}>
            {one.note}
          </Txt>
        ) : null}
        <Txt kind="label" numberOfLines={1} tone="muted">
          {one.chapter}
        </Txt>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingBottom: space.s },
  book: { paddingHorizontal: space.l, paddingTop: 20, paddingBottom: space.xs, gap: 2 },
  quote: { flexDirection: 'row', gap: 14, paddingHorizontal: space.l, paddingVertical: 11, minHeight: 48 },
  pen: { width: 4, borderRadius: 2 },
  words: { flex: 1, gap: 5 },
});
