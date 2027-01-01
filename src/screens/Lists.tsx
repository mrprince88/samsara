import { useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { KIND, manyOf } from '../data/entryLook';
import { useListsOf, type ListSummary } from '../data/lists';
import { openList } from '../nav/actions';
import type { Route } from '../nav/types';
import { EVERY_KIND, ONLY_BOOKS } from '../state/lists';
import { radius, space, useColors } from '../theme';
import { Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EntryCover } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { Press } from '../ui/motion';
import { PageTop, Screen, useClockShade } from '../ui/screen';

/** As the tabs have them. */
const GROUPS = [
  { name: 'Read', sign: 'book' },
  { name: 'Watch', sign: 'watch' },
  { name: 'Listen', sign: 'audio' },
] as const;

/** All curated lists, or those of books alone. */
export function ListsScreen() {
  const books = useRoute<Route<'Lists'>>().params?.books;
  const bottom = useDockSpace();
  const lists = useListsOf(books ? ONLY_BOOKS : EVERY_KIND);
  const rows = useMemo(
    () =>
      GROUPS.flatMap(({ name, sign }) => {
        const some = lists.filter(({ kind }) => KIND[kind].sign === sign || (sign === 'book' && kind === 'essay'));
        return some.length === 0 ? [] : books ? some : [name, ...some];
      }),
    [books, lists],
  );
  const { shade, onScroll } = useClockShade();
  return (
    <Screen>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        getItemType={row => (typeof row === 'string' ? 'name' : 'list')}
        keyExtractor={row => (typeof row === 'string' ? row : `list/${row.name}`)}
        ListHeaderComponent={
          <View>
            <Glow height={420} />
            <PageTop title={books ? 'Curated books' : 'Curated lists'} />
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item }) =>
          typeof item === 'string' ? (
            <Txt accessibilityRole="header" kind="title" style={styles.group}>
              {item}
            </Txt>
          ) : (
            <ListRow list={item} />
          )
        }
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
        {cover ? (
          <EntryCover entry={cover} width={52} height={KIND[kind].shape === 1 ? 52 : 76} round={radius.s} />
        ) : null}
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
  group: { paddingHorizontal: space.l, paddingTop: 14, paddingBottom: space.m },
  cover: { width: 52, height: 76, justifyContent: 'center' },
  words: { flex: 1, gap: 6 },
});
