import React, { memo, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { isAudioType } from '../data/mappers';
import { showOf } from '../data/ours';
import type { Item } from '../data/types';
import { radius, space, useLayout } from '../theme';
import { Txt } from './base';
import { Cover } from './Cover';
import { openBook } from './flight';
import { Press } from './motion';

export const mediaName = (mediaType: string | null | undefined) => (isAudioType(mediaType) ? 'Audiobook' : 'Book');

const SHOW = { radio: 'Radio show', hindi: 'Recordings in Hindi' };

/** What a screen reader says for a book. */
export function bookLabel(item: Item): string {
  const show = showOf(item.itemId);
  const kind = show ? SHOW[show.collection] : mediaName(item.mediaType);
  return [item.title, item.creator, kind].filter(Boolean).join(', ');
}

const BOOK = { width: 136, height: 198 };
const AUDIO = 164;

/** Room for the cover, two lines of title and one of author, at whatever size the reader has set text to. */
export const cardHeight = (fontScale: number, tallest = BOOK.height) =>
  Math.ceil(tallest + 10 + (2 * 20 + 2 + 17) * fontScale + space.xs);

/** One book on a shelf that scrolls sideways. Books and recordings keep their own shape, and stand on the same line. */
export const BookCard = memo(function BookCard({
  item,
  width,
  square,
}: {
  item: Item;
  /** For a grid, where every column is the same. */
  width?: number;
  /** Everything in the grid is a recording, so no room is needed for taller books. */
  square?: boolean;
}) {
  const cover = useRef<ViewInstance>(null);
  const { fontScale } = useLayout();
  const audio = isAudioType(item.mediaType);
  const across = width ?? (audio ? AUDIO : BOOK.width);
  const tallest = width ? Math.round(width * (square ? 1 : 1.42)) : BOOK.height;
  return (
    <Press
      accessibilityLabel={bookLabel(item)}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      style={{ width: across, height: cardHeight(fontScale, tallest) }}
    >
      <View style={[styles.stand, { height: tallest }]}>
        <Cover
          box={cover}
          uri={item.coverArt}
          width={across}
          height={audio ? across : tallest}
          mediaType={item.mediaType}
          title={item.title}
          creator={item.creator}
          round={radius.m}
        />
      </View>
      <Txt kind="item" numberOfLines={2} style={styles.cardTitle}>
        {item.title}
      </Txt>
      {item.creator ? (
        <Txt kind="small" tone="muted" numberOfLines={1} style={styles.cardLine}>
          {item.creator}
        </Txt>
      ) : null}
    </Press>
  );
});

const styles = StyleSheet.create({
  stand: { justifyContent: 'flex-end' },
  cardTitle: { marginTop: 10 },
  cardLine: { marginTop: 2 },
});
