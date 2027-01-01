import { FlashList } from '@shopify/flash-list';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { manyOf } from '../data/entryLook';
import { useListsOf, type ListSummary } from '../data/lists';
import { openList } from '../nav/actions';
import { ONLY_BOOKS } from '../state/lists';
import { radius, space, useColors } from '../theme';
import { Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EntryCover } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { Press } from '../ui/motion';
import { PageTop, Screen, useClockShade } from '../ui/screen';

/** The curated lists of books. Everything else on the lists is in its own part of the app. */
export function ListsScreen() {
  const bottom = useDockSpace();
  const lists = useListsOf(ONLY_BOOKS);
  const { shade, onScroll } = useClockShade();
  return (
    <Screen>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={lists}
        keyExtractor={({ name }) => name}
        ListHeaderComponent={
          <View style={styles.top}>
            <Glow height={420} />
            <PageTop title="Curated books" />
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item }) => <ListRow list={item} />}
        showsVerticalScrollIndicator={false}
        testID="lists"
      />
      {shade}
    </Screen>
  );
}

function ListRow({ list: { name, kind, count, front } }: { list: ListSummary }) {
  const colors = useColors();
  const [cover] = front;
  return (
    <Press
      accessibilityLabel={`${name}, ${manyOf(kind, count)}`}
      accessibilityRole="button"
      onPress={() => openList(name)}
      shrink={0.98}
      style={[styles.row, { backgroundColor: colors.surface }]}
      testID="curated_list"
    >
      <View style={styles.cover}>
        {cover ? <EntryCover entry={cover} width={52} height={76} round={radius.s} /> : null}
      </View>
      <View style={styles.words}>
        <Txt kind="heading" numberOfLines={2}>
          {name}
        </Txt>
        <Txt kind="label" tone="muted">
          {manyOf(kind, count)}
        </Txt>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginHorizontal: space.l,
    marginBottom: 10,
    maxWidth: 640,
    padding: 12,
    paddingRight: 20,
    borderRadius: radius.l,
  },
  top: { paddingBottom: space.s },
  cover: { width: 52, height: 76, justifyContent: 'center' },
  words: { flex: 1, gap: 6 },
});
