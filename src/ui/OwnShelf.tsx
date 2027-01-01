import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useItemsLeft } from '../data/completed';
import type { Collection } from '../data/ours';
import type { Item } from '../data/types';
import type { IconName } from './icons';
import type { Nav } from '../nav/types';
import { useOwnShelf } from '../state/week';
import { space, useColors, useLayout } from '../theme';
import { Icon, Skeleton, Txt } from './base';
import { BookCard, cardHeight } from './book';
import { Press } from './motion';
import { PILE } from './Pile';

export const SHELF_NAME: Record<Collection, string> = {
  radio: 'Old radio shows',
  hindi: 'Listen in Hindi',
  hindiBooks: 'Read in Hindi',
  comics: 'Comics',
};

/** How many stand on the shelf. The rest are on its own page. */
const ON_SHELF = 12;

/** Room for a card to grow a little when it's pressed. */
const ABOVE = 2;

const Gap = () => <View style={styles.gap} />;

/** One of the shelves the app put together itself, this week's favourites first. */
export function OwnShelf({
  shelf,
  name = SHELF_NAME[shelf],
  except,
  style,
}: {
  shelf: Collection;
  name?: string;
  /** The one whose page this is on. */
  except?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const navigation = useNavigation<Nav>();
  const items = useItemsLeft(useOwnShelf(shelf));
  const shown = useMemo(() => items.filter(item => item.itemId !== except).slice(0, ON_SHELF), [items, except]);
  return (
    <CardShelf
      items={shown}
      name={name}
      onAll={() => navigation.navigate('All', { shelf })}
      piles={shelf === 'comics'}
      square={shelf === 'radio' || shelf === 'hindi'}
      style={style}
      testID={shelf}
    />
  );
}

/** How wide a card on a shelf is. */
const SQUARE = 146;
const TALL = 122;

/** The name over a shelf or a list, which leads to all that's in it. */
export function ShelfName({
  name,
  icon,
  onAll,
  testID,
}: {
  name: string;
  /** What's on it: something to read, or something to hear. */
  icon?: IconName;
  onAll?: () => void;
  testID: string;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityHint={onAll ? 'Shows them all' : undefined}
      accessibilityLabel={name}
      accessibilityRole={onAll ? 'button' : 'header'}
      disabled={!onAll}
      onPress={onAll}
      shrink={0.98}
      style={styles.heading}
      testID={`all_${testID}`}
    >
      {icon ? <Icon name={icon} size={22} color={colors.text} /> : null}
      <Txt kind="title" style={styles.name}>
        {name}
      </Txt>
      {onAll ? (
        <>
          <Txt kind="label" tone="muted" style={styles.all}>
            All
          </Txt>
          <Icon name="chevron_right" size={16} color={colors.muted} />
        </>
      ) : null}
    </Press>
  );
}

/** A row of covers under its name, which leads to all of them. */
export function CardShelf({
  items,
  name,
  icon,
  onAll,
  piles,
  square,
  style,
  testID,
}: {
  /** Null while they're on their way. Their place is kept. */
  items: readonly Item[] | null;
  name: string;
  /** On a page with books and recordings: a sign for which these are, on their covers too. */
  icon?: IconName;
  /** Left out if these are all of them. */
  onAll?: () => void;
  /** Some of them are series, which rise above their covers. */
  piles?: boolean;
  /** They're recordings. */
  square?: boolean;
  style?: StyleProp<ViewStyle>;
  testID: string;
}) {
  const { fontScale } = useLayout();
  const above = piles ? PILE + ABOVE : ABOVE;
  const width = square ? SQUARE : TALL;
  const tall = square ? width : Math.round(width * 1.42);
  const height = cardHeight(fontScale, tall) + above;
  return (
    <View style={style}>
      <ShelfName name={name} icon={icon} onAll={onAll} testID={testID} />
      {items ? null : (
        <View style={[styles.waiting, { height, paddingTop: above }]}>
          {[0, 1, 2, 3].map(i => (
            <Skeleton key={i} style={{ width, height: tall }} />
          ))}
        </View>
      )}
      {items ? (
        <FlashList
          contentContainerStyle={[styles.row, { paddingTop: above }]}
          data={items}
          drawDistance={width}
          horizontal
          ItemSeparatorComponent={Gap}
          keyExtractor={item => item.itemId}
          renderItem={({ item }) => <BookCard item={item} width={width} square={square} mixed={icon !== undefined} />}
          showsHorizontalScrollIndicator={false}
          style={{ height }}
          testID={`shelf_${testID}`}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 48,
    paddingLeft: space.l,
    paddingRight: 20,
  },
  name: { flex: 1 },
  all: { marginRight: -6 },
  row: { paddingHorizontal: space.l },
  gap: { width: space.m },
  waiting: { flexDirection: 'row', gap: space.m, paddingLeft: space.l, overflow: 'hidden' },
});
