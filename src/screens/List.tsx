import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KIND, lightOf, manyOf } from '../data/entryLook';
import { bySection, useList, type Placed, type Section } from '../data/lists';
import { openEntry } from '../nav/actions';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { setPrefs, usePrefs } from '../state/prefs';
import { CoverTheme, space, useLayout } from '../theme';
import { FullMessage, IconButton, Txt } from '../ui/base';
import { STAGGER } from '../ui/book';
import { useDockSpace, usePane } from '../ui/dock';
import { CountedName, EntryRow, WallEntry } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { EssayTiles, PartTile } from '../ui/ListTiles';
import { Screen, useClockShade } from '../ui/screen';
import { SpineShelf } from '../ui/Spines';
import { useReadFirst } from '../ui/voice';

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
  const light = entries.find(({ colour, mark }) => colour && mark !== 'done') ?? entries[0];
  const { key, picture } = light ? lightOf(light) : { key: 'list', picture: null };
  // Ticking the one that lights the page shouldn't change its light.
  const [lit] = useState({ key, picture });
  useBookInView(lit.key, lit.picture);
  return (
    <CoverTheme itemId={lit.key} cover={lit.picture}>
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

/** Opens one of these, and if there is one, one that isn't ticked off. */
function pickOne(entries: readonly Placed[]) {
  const open = entries.filter(({ mark }) => mark !== 'done' && mark !== 'no');
  const from = open.length > 0 ? open : entries;
  openEntry(from[Math.floor(Math.random() * from.length)]);
}

/** The name of the page, large, and what it's about. */
function Top({
  name,
  note,
  entries,
  children,
}: {
  name: string;
  note: string;
  entries: readonly Placed[];
  /** More buttons. */
  children?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const first = useReadFirst(name);
  return (
    <View>
      <Glow height={460} />
      <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
        <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
        <View style={styles.flex} />
        <IconButton
          name="shuffle"
          label="Pick one for me"
          filled
          onPress={() => pickOne(entries)}
          testID="list_shuffle"
        />
        {children}
      </View>
      <View style={styles.names}>
        <Txt ref={first} accessibilityRole="header" kind="display" maxFontSizeMultiplier={1.5} style={styles.name}>
          {name}
        </Txt>
        <Txt kind="label">{note}</Txt>
      </View>
    </View>
  );
}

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
  const canStand = KIND[kind].sign === 'book';
  const spines = usePrefs(s => s.spines) && canStand;
  const { shade, onScroll } = useClockShade(String(spines));
  const open = useCallback(
    (section: string) => navigation.dispatch(StackActions.push('List', { list, section })),
    [list, navigation],
  );
  const openNamed = useCallback((name: string) => open(name === nameOf(FREE) ? FREE : name), [open]);
  const columns = pane >= 700 && !spines ? 2 : 1;
  const width = Math.floor((pane - space.l * 2 - TILES_APART * (columns - 1)) / columns);
  const isText = kind === 'essay';
  return (
    <>
      <FlashList
        // They have other places on the page.
        key={`${columns}/${spines}`}
        contentContainerStyle={{ paddingBottom: bottom, paddingHorizontal: spines ? 0 : space.l - TILES_APART / 2 }}
        data={isText ? [] : sections}
        keyExtractor={({ name }) => name}
        ListFooterComponent={isText ? <EssayTiles sections={sections} /> : null}
        ListFooterComponentStyle={styles.wide}
        ListHeaderComponent={
          <Top name={list} note={manyOf(kind, entries.length)} entries={entries}>
            {canStand ? (
              <IconButton
                name={spines ? 'grid' : 'spines'}
                label={spines ? 'Show as covers' : 'Show as spines'}
                filled
                onPress={() => setPrefs({ spines: !spines })}
                testID="list_spines"
              />
            ) : null}
          </Top>
        }
        ListHeaderComponentStyle={spines ? undefined : styles.wide}
        numColumns={columns}
        onScroll={onScroll}
        renderItem={({ item: { name, entries: some } }) =>
          spines ? (
            <View style={styles.shelf}>
              <CountedName
                name={nameOf(name)}
                count={String(some.length)}
                onAll={() => open(name)}
                testID="list_section"
              />
              <SpineShelf entries={some} />
            </View>
          ) : (
            <View style={styles.tile}>
              <PartTile name={nameOf(name)} entries={some} width={width} onOpen={openNamed} />
            </View>
          )
        }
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
        <EntryRow entry={item} ticks />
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
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m },
  names: { gap: 4, paddingHorizontal: space.l, paddingTop: space.m, paddingBottom: 18 },
  name: { fontSize: 36, lineHeight: 41, letterSpacing: -0.9, fontWeight: '800' },
  // The name and the light behind it reach from one side to the other.
  wide: { marginHorizontal: -(space.l - TILES_APART / 2) },
  overWall: { marginHorizontal: -MARGIN },
  tile: { paddingHorizontal: TILES_APART / 2, paddingBottom: TILES_APART },
  shelf: { paddingTop: 10 },
  brick: { paddingHorizontal: GAP / 2 },
  lower: { paddingTop: STAGGER },
});
