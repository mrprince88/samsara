import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { pageIsThere } from '../state/flight';
import { space, useLayout } from '../theme';
import { STAGGER } from './book';
import { useDockSpace, usePane } from './dock';
import type { Place } from './place';
import { useClockShade } from './screen';

const GAP = 14;
const MARGIN = space.l - GAP / 2;
/** Where the picture of one of the first two is, under a `head` as wide as a phone. `shape` is how high it is for its width. */
export function placeOnWall(index: 0 | 1, shape: number, head: Place): Place {
  const width = Math.floor((head.width - space.l * 2 - GAP) / 2);
  return {
    x: space.l + (index * (head.width - MARGIN * 2)) / 2,
    y: head.y + head.height + index * STAGGER,
    width,
    height: Math.round(width * shape),
  };
}

/** Fewer of them, or others, mustn't move the page. */
const STAY_PUT = { disabled: true };

/**
 * Large covers in two columns, under whatever stands over them. The page is always long enough for that to stay where it
 * is: a button pressed there stays under the finger, however few covers it leaves.
 */
export function Wall<T>({
  data,
  idOf,
  render,
  rows,
  header,
  footer,
  empty,
  onEnd,
  testID,
}: {
  data: readonly T[];
  idOf: (one: T) => string;
  render: (one: T, width: number) => React.ReactElement;
  /** One under the other instead, for what has no covers. */
  rows?: boolean;
  header: React.ReactNode;
  footer?: React.ReactElement | null;
  empty?: React.ReactElement | null;
  onEnd?: () => void;
  testID: string;
}) {
  const bottom = useDockSpace();
  const pane = usePane();
  const { height } = useWindowDimensions();
  const { wide } = useLayout();
  const { shade, onScroll } = useClockShade();
  const [over, setOver] = useState(0);
  const columns = rows ? 1 : wide ? 4 : 2;
  const across = Math.floor((pane - space.l * 2 - GAP * (columns - 1)) / columns);
  const renderItem = useCallback(
    ({ item, index }: { item: T; index: number }) =>
      rows ? (
        render(item, across)
      ) : (
        <View style={[styles.brick, index < columns && index % 2 === 1 && styles.lower]}>{render(item, across)}</View>
      ),
    [across, columns, render, rows],
  );
  return (
    <>
      <FlashList
        key={columns}
        contentContainerStyle={{
          paddingBottom: bottom,
          paddingHorizontal: rows ? 0 : MARGIN,
          minHeight: height + over,
        }}
        data={data}
        drawDistance={600}
        keyExtractor={idOf}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        ListHeaderComponent={
          <View
            onLayout={e => setOver(Math.round(e.nativeEvent.layout.height))}
            style={rows ? undefined : styles.edgeToEdge}
          >
            {header}
          </View>
        }
        maintainVisibleContentPosition={STAY_PUT}
        masonry={!rows}
        numColumns={columns}
        onEndReached={onEnd}
        onLoad={pageIsThere}
        onEndReachedThreshold={1}
        onScroll={onScroll}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        testID={testID}
      />
      {shade}
    </>
  );
}

const styles = StyleSheet.create({
  // The wall is set in from the edges; what's above it isn't.
  edgeToEdge: { marginHorizontal: -MARGIN },
  brick: { paddingHorizontal: GAP / 2 },
  lower: { paddingTop: STAGGER },
});
