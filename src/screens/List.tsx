import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { lightOf, manyOf } from '../data/entryLook';
import { bySection, useList, type Placed, type Section } from '../data/lists';
import { openEntry } from '../nav/actions';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { CoverTheme, space, useLayout } from '../theme';
import { FullMessage, IconButton } from '../ui/base';
import { STAGGER } from '../ui/book';
import { useDockSpace, usePane } from '../ui/dock';
import { EntryRow, WallEntry } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { EssayTiles, PartTile } from '../ui/ListTiles';
import { PageTop, Screen, useClockShade } from '../ui/screen';

/** A part that's in no list: what the archive has a free copy of. No section has a name like this. */
const FREE = '/free';
const nameOf = (part: string) => (part === FREE ? 'Free to read' : part);

/** One of the curated lists, with a tile for each of its parts, or one of those with everything in it. */
export function ListScreen() {
  const { list, section } = useRoute<Route<'List'>>().params;
  const all = useList(list);
  const sections = useMemo(() => {
    const free = all.filter(one => one.free || one.aloud);
    return [...(free.length > 0 ? [{ name: FREE, entries: free }] : []), ...bySection(all)];
  }, [all]);
  const part = sections.find(({ name }) => name === section);
  const entries = section === undefined ? all : part?.entries ?? [];
  const light = entries.find(({ colour }) => colour) ?? entries[0];
  const { key, picture } = light ? lightOf(light) : { key: 'list', picture: null };
  useBookInView(key, picture);
  return (
    <CoverTheme itemId={key} cover={picture}>
      <Screen>
        {entries.length === 0 ? (
          <Gone />
        ) : section !== undefined ? (
          <Part name={nameOf(section)} within={list} entries={entries} />
        ) : sections.length === 1 ? (
          <Part name={list} entries={entries} />
        ) : (
          <Parts list={list} entries={entries} sections={sections} />
        )}
      </Screen>
    </CoverTheme>
  );
}

function Gone() {
  const navigation = useNavigation();
  return (
    <FullMessage icon="list" title="This list isn’t here any more" action="Back" onAction={() => navigation.goBack()} />
  );
}

const pickOne = (entries: readonly Placed[]) => openEntry(entries[Math.floor(Math.random() * entries.length)]);

/** The name of the page and what it's about, with a button for who can't choose. */
const Top = ({ name, note, entries }: { name: string; note: string; entries: readonly Placed[] }) => (
  <View>
    <Glow height={460} />
    <PageTop
      title={name}
      note={note}
      right={
        <IconButton
          name="shuffle"
          label="Pick one for me"
          filled
          onPress={() => pickOne(entries)}
          testID="list_shuffle"
        />
      }
    />
  </View>
);

const TILES_APART = 12;

function Parts({
  list,
  entries,
  sections,
}: {
  list: string;
  entries: readonly Placed[];
  sections: readonly Section[];
}) {
  const navigation = useNavigation();
  const bottom = useDockSpace();
  const pane = usePane();
  const { kind } = entries[0];
  const { shade, onScroll } = useClockShade();
  const open = useCallback(
    (name: string) =>
      navigation.dispatch(StackActions.push('List', { list, section: name === nameOf(FREE) ? FREE : name })),
    [list, navigation],
  );
  const columns = pane >= 700 ? 2 : 1;
  const width = Math.floor((pane - space.l * 2 - TILES_APART * (columns - 1)) / columns);
  const isText = kind === 'essay';
  return (
    <>
      <FlashList
        key={columns}
        contentContainerStyle={{ paddingBottom: bottom, paddingHorizontal: space.l - TILES_APART / 2 }}
        data={isText ? [] : sections}
        keyExtractor={({ name }) => name}
        ListFooterComponent={isText ? <EssayTiles sections={sections} /> : null}
        ListFooterComponentStyle={styles.wide}
        ListHeaderComponent={<Top name={list} note={manyOf(kind, entries.length)} entries={entries} />}
        ListHeaderComponentStyle={styles.wide}
        numColumns={columns}
        onScroll={onScroll}
        renderItem={({ item: { name, entries: some } }) => (
          <View style={styles.tile}>
            <PartTile name={nameOf(name)} entries={some} width={width} onOpen={open} />
          </View>
        )}
        showsVerticalScrollIndicator={false}
        testID="curated"
      />
      {shade}
    </>
  );
}

const GAP = 14;
const MARGIN = space.l - GAP / 2;

/** Everything in a part, as large as the books on the Read page. Essays have no pictures, and stand in a list. */
function Part({ name, within, entries }: { name: string; within?: string; entries: readonly Placed[] }) {
  const bottom = useDockSpace();
  const pane = usePane();
  const { wide } = useLayout();
  const { shade, onScroll } = useClockShade();
  const { kind } = entries[0];
  const isText = kind === 'essay';
  const columns = isText ? 1 : wide ? 4 : 2;
  const across = Math.floor((pane - space.l * 2 - GAP * (columns - 1)) / columns);
  const count = manyOf(kind, entries.length);
  const renderItem = useCallback(
    ({ item, index }: { item: Placed; index: number }) =>
      isText ? (
        <EntryRow entry={item} keeps />
      ) : (
        <View style={[styles.brick, index > 0 && index < columns && index % 2 === 1 && styles.lower]}>
          <WallEntry entry={item} width={across} />
        </View>
      ),
    [across, columns, isText],
  );
  return (
    <>
      <FlashList
        key={columns}
        contentContainerStyle={{ paddingBottom: bottom, paddingHorizontal: isText ? 0 : MARGIN }}
        data={entries}
        drawDistance={600}
        keyExtractor={({ id }) => id}
        ListHeaderComponent={<Top name={name} note={within ? `${count} in ${within}` : count} entries={entries} />}
        ListHeaderComponentStyle={isText ? undefined : styles.overWall}
        masonry={!isText}
        numColumns={columns}
        onScroll={onScroll}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        testID="curated_part"
      />
      {shade}
    </>
  );
}

const styles = StyleSheet.create({
  // The name and the light behind it reach from one side to the other.
  wide: { marginHorizontal: -(space.l - TILES_APART / 2) },
  overWall: { marginHorizontal: -MARGIN },
  tile: { paddingHorizontal: TILES_APART / 2, paddingBottom: TILES_APART },
  brick: { paddingHorizontal: GAP / 2 },
  lower: { paddingTop: STAGGER },
});
