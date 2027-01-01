import { useNavigation } from '@react-navigation/native';
import React, { memo, useCallback, useRef } from 'react';
import { StyleSheet, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import { sourceOf, type Article } from '../data/articles';
import { KIND } from '../data/entryLook';
import { useIsLoved } from '../data/library';
import { useEntry } from '../data/lists';
import { isAudioType } from '../data/mappers';
import type { Item } from '../data/types';
import type { HomePart, Nav } from '../nav/types';
import { setLoved } from '../state/account';
import { useBookmarked, type Bookmarked } from '../state/bookmarked';
import { radius, space } from '../theme';
import { ArticleRow } from './ArticleRow';
import { Txt } from './base';
import { bookLabel, kindName, lineOf } from './book';
import { BookmarkButton } from './BookmarkButton';
import { CompletedTick } from './Completed';
import { Cover } from './Cover';
import { CoverShelf, EntryCard, EntryRow, EVEN_ROW, IN_ROW } from './entry';
import { openBook } from './flight';
import { Press } from './motion';
import { ArticleThumb } from './SubjectArt';

const BOOK = 1.46;
const shapeOf = (one: Bookmarked) =>
  one.type === 'entry'
    ? KIND[one.entry.kind].shape
    : one.type === 'item' && !isAudioType(one.item.mediaType)
    ? BOOK
    : 1;
const idOf = ({ id }: Bookmarked) => id;
const render = (one: Bookmarked, width: number) => <Card one={one} width={width} />;

/** How many stand on the shelf. The rest are on their own page. */
const ON_SHELF = 14;

/** What's bookmarked, in every home and its parts right under what someone has begun there. It isn't there as long as there's nothing. */
export function BookmarkedShelf({ part, style }: { part?: HomePart; style?: StyleProp<ViewStyle> }) {
  const navigation = useNavigation<Nav>();
  const all = useBookmarked(part);
  return (
    <CoverShelf
      name="Bookmarked"
      count={String(all.length)}
      data={all.slice(0, ON_SHELF)}
      idOf={idOf}
      shapeOf={shapeOf}
      render={render}
      onAll={() => navigation.navigate('Bookmarked', { part })}
      style={style}
      testID="bookmarked_shelf"
    />
  );
}

const Card = memo(function Card({ one, width }: { one: Bookmarked; width: number }) {
  switch (one.type) {
    case 'entry':
      return <EntryCard entry={one.entry} width={width} bookmarked />;
    case 'item':
      return <ItemCard item={one.item} width={width} />;
    case 'article':
      return <ArticleCard article={one.article} width={width} />;
  }
});

const Words = ({ title, line }: { title: string; line?: string | null }) => (
  <>
    <Txt kind="item" numberOfLines={2} style={styles.title}>
      {title}
    </Txt>
    {line ? (
      <Txt kind="small" tone="muted" numberOfLines={1} style={styles.line}>
        {line}
      </Txt>
    ) : null}
  </>
);

function ItemCard({ item, width }: { item: Item; width: number }) {
  const cover = useRef<ViewInstance>(null);
  return (
    <Press
      accessibilityLabel={bookLabel(item)}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      style={{ width }}
      testID="bookmarked_item"
    >
      <ItemCover box={cover} item={item} width={width} round={radius.m} />
      <Words title={item.title} line={lineOf(item)} />
    </Press>
  );
}

const ItemCover = ({
  item,
  width,
  ...rest
}: {
  box: React.RefObject<ViewInstance | null>;
  item: Item;
  width: number;
  round: number;
}) => (
  <Cover
    {...rest}
    uri={item.coverArt}
    width={width}
    height={isAudioType(item.mediaType) ? width : Math.round(width * BOOK)}
    mediaType={item.mediaType}
    title={item.title}
    creator={item.creator}
  />
);

function useOpenArticle() {
  const navigation = useNavigation<Nav>();
  return useCallback(({ id }: Article) => navigation.navigate('Article', { id }), [navigation]);
}

function ArticleCard({ article, width }: { article: Article; width: number }) {
  const open = useOpenArticle();
  return (
    <Press
      accessibilityLabel={`${article.title}. ${article.subject}. Article`}
      accessibilityRole="button"
      onPress={() => open(article)}
      style={{ width }}
      testID="bookmarked_article"
    >
      <ArticleThumb article={article} size={width} />
      <Words title={article.title} line={sourceOf(article)} />
    </Press>
  );
}

/** Whether books or posters stand between smaller pictures. */
export const isMixed = (all: readonly Bookmarked[]) =>
  all.some(one => shapeOf(one) > 1) && all.some(one => shapeOf(one) <= 1);

function titleOf(one: Bookmarked): string {
  if (one.type === 'item') return one.item.title;
  return one.type === 'entry' ? one.entry.title : one.article.title;
}

/** One of them in a list, with its bookmark to take off, or the tick of what's completed. */
export const BookmarkedRow = memo(function BookmarkedRow({
  one,
  completed,
  even,
}: {
  one: Bookmarked;
  completed?: boolean;
  /** As high as the others, where they're mixed. */
  even?: boolean;
}) {
  const open = useOpenArticle();
  const item = one.type === 'item' ? one.item : undefined;
  const end = completed ? <CompletedTick id={one.id} name={titleOf(one)} item={item} /> : undefined;
  switch (one.type) {
    case 'entry':
      return <Entry id={one.id} end={end} even={even} />;
    case 'item':
      return <ItemRow item={one.item} end={end} even={even} />;
    case 'article':
      return <ArticleRow article={one.article} onOpen={open} end={end} minHeight={even ? EVEN_ROW : undefined} />;
  }
});

/** As it is now, as its bookmark may have been taken off. */
function Entry({ id, ...rest }: { id: string; end?: React.ReactNode; even?: boolean }) {
  const entry = useEntry(id);
  return entry ? <EntryRow entry={entry} keeps signed {...rest} /> : null;
}

function ItemRow({ item, end, even }: { item: Item; end?: React.ReactNode; even?: boolean }) {
  const cover = useRef<ViewInstance>(null);
  const loved = useIsLoved(item.itemId);
  return (
    <View style={styles.row}>
      <Press
        accessibilityLabel={bookLabel(item)}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        shrink={0.98}
        style={[styles.press, even && styles.even]}
        testID="bookmarked_row"
      >
        <ItemCover box={cover} item={item} width={IN_ROW} round={isAudioType(item.mediaType) ? radius.m : radius.s} />
        <View style={styles.words}>
          <Txt kind="heading" numberOfLines={2}>
            {item.title}
          </Txt>
          <Txt kind="label" numberOfLines={1} tone="muted">
            {[kindName(item), item.creator].filter(Boolean).join(' · ')}
          </Txt>
        </View>
      </Press>
      {end ?? <BookmarkButton name={item.title} on={loved} onPress={() => setLoved(item, !loved)} testID="keep" />}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 10 },
  line: { marginTop: 2 },
  // As the rows of the curated lists are.
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  press: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 9,
    paddingLeft: space.l,
    paddingRight: 6,
  },
  even: { minHeight: EVEN_ROW },
  words: { flex: 1, gap: 3 },
});
