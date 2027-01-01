import { useNavigation } from '@react-navigation/native';
import React, { memo, useRef } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import { useProgress } from '../data/library';
import { formatLength } from '../data/text';
import type { Side } from '../data/types';
import type { Nav, OwnPart } from '../nav/types';
import { sideOf, useKept, type Kept } from '../state/kept';
import { heardOf, usePlayer } from '../state/player';
import { playNow, readOn } from '../state/start';
import { radius, space, useColors } from '../theme';
import { Icon, Progress, Txt } from './base';
import { bookLabel } from './book';
import { Cover } from './Cover';
import { openBook } from './flight';
import { Press } from './motion';

export const MINE: Record<OwnPart, string> = {
  Books: 'My books',
  Comics: 'My comics',
  Audiobooks: 'My audiobooks',
  Radio: 'My radio shows',
};

/** How many stand on the shelf. The rest are on its own page. */
const ON_SHELF = 14;

/** What's begun and what's on the phone. It isn't there until something is. */
export function Shelf({ part: home, style }: { part: OwnPart; style?: StyleProp<ViewStyle> }) {
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const side = sideOf(home);
  const kept = useKept(home);
  const read = useProgress();
  // Where you are is written down when playing stops, and looked up again then.
  usePlayer(s => s.playing);
  const name = MINE[home];
  if (kept.length === 0) return null;
  return (
    <View style={style}>
      <Press
        accessibilityHint="Shows them all"
        accessibilityLabel={`${name}, ${kept.length}`}
        accessibilityRole="button"
        onPress={() => navigation.navigate('Mine', { part: home })}
        shrink={0.98}
        style={styles.heading}
        testID="mine_all"
      >
        <Txt kind="title" style={styles.name}>
          {name}
        </Txt>
        <Txt kind="label" tone="muted" style={styles.count}>
          {kept.length}
        </Txt>
        <Icon name="chevron_right" size={16} color={colors.muted} />
      </Press>
      <ScrollView
        contentContainerStyle={styles.row}
        horizontal
        showsHorizontalScrollIndicator={false}
        testID="mine_shelf"
      >
        {kept.slice(0, ON_SHELF).map(({ item, why }) => {
          const heard = side === 'listen' && why === 'started' ? heardOf(item.itemId) : null;
          return (
            <OnShelf
              key={item.itemId}
              item={item}
              why={why}
              part={side === 'read' ? read.get(item.itemId) ?? 0 : heard?.part ?? 0}
              left={heard?.left}
              side={side}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

/** "42%", "9 h left", or why it's here if it hasn't been started. */
export function placeWords(why: Kept['why'], part: number, left?: number): string {
  if (part > 0) return left === undefined ? `${Math.max(1, Math.round(part * 100))}%` : `${roughly(left)} left`;
  return { started: 'Opened', saved: 'On phone' }[why];
}

/** Under a cover there's room for "9 h", not for "9 h 2 min". */
const roughly = (seconds: number) => formatLength(seconds >= 3 * 3600 ? Math.round(seconds / 3600) * 3600 : seconds);

const OnShelf = memo(function OnShelf({
  item,
  why,
  part,
  left,
  side,
}: Kept & { part: number; left?: number; side: Side }) {
  const colors = useColors();
  const cover = useRef<ViewInstance>(null);
  const width = side === 'read' ? 92 : 118;
  const words = placeWords(why, part, left);
  const goOn = why === 'started';
  return (
    <Press
      accessibilityHint={goOn ? 'Goes on from where you left off' : undefined}
      accessibilityLabel={`${bookLabel(item)}, ${words}${part > 0 && left === undefined ? ' read' : ''}`}
      accessibilityRole="button"
      onLongPress={() => openBook(item, cover)}
      onPress={() => (goOn ? (side === 'read' ? readOn(item, cover) : playNow(item)) : openBook(item, cover))}
      style={{ width }}
      testID="mine_item"
    >
      <Cover
        box={cover}
        uri={item.coverArt}
        width={width}
        height={side === 'read' ? 134 : width}
        mediaType={item.mediaType}
        title={item.title}
        creator={item.creator}
        round={side === 'read' ? radius.s : radius.l}
      />
      {part > 0 ? (
        <View style={styles.under}>
          <Progress value={part} />
          <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.place}>
            {words}
          </Txt>
        </View>
      ) : (
        <View style={[styles.under, styles.why]}>
          <Icon
            name={why === 'saved' ? 'download' : side === 'read' ? 'book' : 'audio'}
            size={15}
            color={colors.accent}
          />
          <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} tone="muted" style={styles.shrink}>
            {words}
          </Txt>
        </View>
      )}
    </Press>
  );
});

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: space.l, paddingRight: 20 },
  name: { flex: 1 },
  count: { marginRight: 3 },
  row: { gap: 14, paddingHorizontal: space.l, paddingTop: 2 },
  under: { marginTop: 10 },
  place: { marginTop: 6, fontWeight: '600' },
  why: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  shrink: { flexShrink: 1 },
});
