import React, { useRef } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import { KIND } from '../data/entryLook';
import type { ListSummary } from '../data/lists';
import type { Part, Pressed } from '../state/flight';
import { radius, space, useColors, useLayout } from '../theme';
import { Txt } from './base';
import { EntryCover } from './entry';
import { showList } from './ListWall';
import { Press } from './motion';
import { ALL, ShelfName } from './ShelfName';

/** They're not there for whoever has none. */
export function CuratedLists({
  lists,
  onAll,
  onOpen = (name, card) => showList(name, undefined, card),
  style,
}: {
  lists: readonly ListSummary[];
  onAll: (card: Pressed) => void;
  onOpen?: (name: string, card: Pressed) => void;
  style?: StyleProp<ViewStyle>;
}) {
  if (lists.length === 0) return null;
  return (
    <View style={style}>
      <ShelfName name="Curated lists" count={ALL} onAll={onAll} testID="all_curated" />
      <ScrollView
        contentContainerStyle={styles.row}
        horizontal
        showsHorizontalScrollIndicator={false}
        testID="curated_lists"
      >
        {lists.map(list => (
          <ListCard key={list.name} list={list} onOpen={onOpen} />
        ))}
      </ScrollView>
    </View>
  );
}

const ACROSS = 188;
const COVER = 64;
const TILTS = [
  { right: 58, turn: '-5deg', bottom: -22 },
  { right: 8, turn: '6deg', bottom: -16 },
] as const;

/** One of them, with two of its covers. */
function ListCard({
  list: { name, count, front },
  onOpen,
}: {
  list: ListSummary;
  onOpen: (name: string, card: Pressed) => void;
}) {
  const colors = useColors();
  const { fontScale } = useLayout();
  const box = useRef<ViewInstance>(null);
  const content = useRef<ViewInstance>(null);
  const height = Math.round(188 * Math.min(Math.max(1, fontScale), 1.3));
  const words = (
    <>
      <Txt kind="title" maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.name}>
        {name}
      </Txt>
      <Txt kind="label" maxFontSizeMultiplier={1.3} tone="muted">
        {count}
      </Txt>
    </>
  );
  const covers = front.map((entry, i) => {
    const { right, bottom, turn } = TILTS[i];
    const high = Math.round(COVER * KIND[entry.kind].shape);
    const part: Part = {
      key: entry.id,
      from: card => ({
        x: card.x + card.width - right - COVER,
        y: card.y + card.height - bottom - high,
        width: COVER,
        height: high,
      }),
      turn,
      draw: (size, stands) => (
        <EntryCover entry={entry} {...size} round={(radius.s * size.width) / COVER} instant stands={stands} />
      ),
    };
    return { entry, part, style: { right, bottom, transform: [{ rotate: turn }] } };
  });
  const card: Pressed = {
    box,
    content,
    ground: colors.surface,
    parts: covers.map(({ part }) => part),
    face: <View style={styles.face}>{words}</View>,
  };
  return (
    <View ref={box} collapsable={false}>
      <Press
        accessibilityLabel={`${name}, ${count}`}
        accessibilityRole="button"
        onPress={() => onOpen(name, card)}
        renderToHardwareTextureAndroid
        shrink={0.97}
        style={[styles.card, { height, backgroundColor: colors.surface }]}
        testID="curated_list"
      >
        <View ref={content} collapsable={false} style={styles.content}>
          {covers.map(({ entry, style }) => (
            <View key={entry.id} style={[styles.tilted, style]}>
              <EntryCover entry={entry} width={COVER} round={radius.s} />
            </View>
          ))}
          {words}
        </View>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l, gap: space.m },
  card: { width: ACROSS, borderRadius: radius.l, overflow: 'hidden' },
  content: { flex: 1, padding: space.gutter },
  face: { padding: space.gutter },
  name: { fontSize: 18, lineHeight: 22, marginBottom: 2 },
  tilted: { position: 'absolute' },
});
