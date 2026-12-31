import React, { memo, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { isAudioType } from '../data/mappers';
import { isComicItem } from '../data/found';
import { partOf } from '../data/issues';
import { isOwnComic, showOf } from '../data/ours';
import type { Item } from '../data/types';
import { radius, space, useLayout } from '../theme';
import { Txt } from './base';
import { Cover } from './Cover';
import { openBook } from './flight';
import { Press } from './motion';
import { Pile } from './Pile';

export const mediaName = (mediaType: string | null | undefined) => (isAudioType(mediaType) ? 'Audiobook' : 'Book');

/** What someone gets: something to read, or something to hear. */
export const kindName = (item: Item) =>
  showOf(item.itemId)?.collection === 'radio' ? 'Radio show' : isComicItem(item) ? 'Comic' : mediaName(item.mediaType);

const SHOW = { radio: 'Radio show', hindi: 'Recordings in Hindi' };

/** What a screen reader says for a book. */
export function bookLabel(item: Item): string {
  const show = showOf(item.itemId);
  const isComic = item.issues !== undefined || isOwnComic(item.itemId);
  const kind = show ? SHOW[show.collection] : isComic ? 'Comic' : mediaName(item.mediaType);
  return [item.title, item.issues === undefined ? '' : countOf(item), item.creator, kind].filter(Boolean).join(', ');
}

/** Under a comic's name. Of some it's only known that there's more than one. */
export const countOf = (item: Item) => (item.issues ? `${item.issues} ${partOf(item)}s` : 'Several issues');

/** What stands under a title: who made it, or how many issues of it there are. */
export const lineOf = (item: Item) => (item.issues === undefined ? item.creator : countOf(item));

/** Where they're on one page, books have the corners of a book, and recordings those of an app. */
export const SHARP = 7;
export const SOFT = 20;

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
  mixed,
}: {
  item: Item;
  /** For a grid, where every column is the same. */
  width?: number;
  /** Everything in the grid is a recording, so no room is needed for taller books. */
  square?: boolean;
  /** Books and recordings are on the same page, so they look less alike. */
  mixed?: boolean;
}) {
  const cover = useRef<ViewInstance>(null);
  const { fontScale } = useLayout();
  const audio = isAudioType(item.mediaType);
  const across = width ?? (audio ? AUDIO : BOOK.width);
  const line = lineOf(item);
  const tallest = width ? Math.round(width * (square ? 1 : 1.42)) : BOOK.height;
  return (
    <Press
      accessibilityLabel={bookLabel(item)}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      style={{ width: across, height: cardHeight(fontScale, tallest) }}
    >
      <View style={[styles.stand, { height: tallest }]}>
        {item.issues === undefined ? null : (
          <Pile uri={item.coverArt} width={across} round={mixed ? SHARP : radius.m} />
        )}
        <Cover
          box={cover}
          uri={item.coverArt}
          width={across}
          height={audio ? across : tallest}
          mediaType={item.mediaType}
          title={item.title}
          creator={item.creator}
          round={mixed ? (audio ? SOFT : SHARP) : radius.m}
          signed={mixed}
        />
      </View>
      <Txt kind="item" numberOfLines={2} style={styles.cardTitle}>
        {item.title}
      </Txt>
      {line ? (
        <Txt kind="small" tone="muted" numberOfLines={1} style={styles.cardLine}>
          {line}
        </Txt>
      ) : null}
    </Press>
  );
});

/** How far down the second column of a wall starts, so that it reads as a wall and not as a table. */
export const STAGGER = 46;

/** One book on a wall of them, as high as its title is long. */
export const WallBook = memo(function WallBook({ item, width }: { item: Item; width: number }) {
  const cover = useRef<ViewInstance>(null);
  const line = lineOf(item);
  return (
    <Press
      accessibilityLabel={bookLabel(item)}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      style={{ width, marginBottom: 22 }}
      testID="wall_book"
    >
      {item.issues === undefined ? null : <Pile uri={item.coverArt} width={width} round={radius.s} />}
      <Cover
        box={cover}
        uri={item.coverArt}
        width={width}
        height={Math.round(width * 1.46)}
        mediaType={item.mediaType}
        title={item.title}
        creator={item.creator}
        round={radius.s}
      />
      <Txt kind="item" numberOfLines={2} style={styles.wallTitle}>
        {item.title}
      </Txt>
      {line ? (
        <Txt kind="small" tone="muted" numberOfLines={1}>
          {line}
        </Txt>
      ) : null}
    </Press>
  );
});

const styles = StyleSheet.create({
  stand: { justifyContent: 'flex-end' },
  cardTitle: { marginTop: 10 },
  cardLine: { marginTop: 2 },
  wallTitle: { marginTop: 9 },
});
