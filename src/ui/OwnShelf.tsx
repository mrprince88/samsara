import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Collection } from '../data/ours';
import type { Nav } from '../nav/types';
import { useOwnShelf } from '../state/week';
import { space, useColors, useLayout } from '../theme';
import { Icon, Txt } from './base';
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
  const colors = useColors();
  const items = useOwnShelf(shelf);
  const { fontScale } = useLayout();
  const square = shelf === 'radio' || shelf === 'hindi';
  const above = shelf === 'comics' ? PILE + ABOVE : ABOVE;
  const width = square ? 146 : 122;
  const shown = useMemo(() => items.filter(item => item.itemId !== except).slice(0, ON_SHELF), [items, except]);
  return (
    <View style={style}>
      <Press
        accessibilityHint="Shows them all"
        accessibilityLabel={name}
        accessibilityRole="button"
        onPress={() => navigation.navigate('All', { shelf })}
        shrink={0.98}
        style={styles.heading}
        testID={`all_${shelf}`}
      >
        <Txt kind="title" style={styles.name}>
          {name}
        </Txt>
        <Txt kind="label" tone="muted" style={styles.all}>
          All
        </Txt>
        <Icon name="chevron_right" size={16} color={colors.muted} />
      </Press>
      <FlashList
        contentContainerStyle={[styles.row, { paddingTop: above }]}
        data={shown}
        drawDistance={width}
        horizontal
        ItemSeparatorComponent={Gap}
        keyExtractor={item => item.itemId}
        renderItem={({ item }) => <BookCard item={item} width={width} square={square} />}
        showsHorizontalScrollIndicator={false}
        style={{ height: cardHeight(fontScale, square ? width : Math.round(width * 1.42)) + above }}
        testID={`shelf_${shelf}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingLeft: space.l, paddingRight: 20 },
  name: { flex: 1 },
  all: { marginRight: 3 },
  row: { paddingHorizontal: space.l },
  gap: { width: space.m },
});
