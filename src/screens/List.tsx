import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { lightOf, manyOf } from '../data/entryLook';
import { bySection, useList, type Placed } from '../data/lists';
import { openEntry } from '../nav/actions';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { CoverTheme, space, useLayout } from '../theme';
import { givesLight } from '../theme/colors';
import { FullMessage, IconButton } from '../ui/base';
import { STAGGER } from '../ui/book';
import { ChipBar, type Choice } from '../ui/ChipBar';
import { useDockSpace, usePane } from '../ui/dock';
import { EntryRow, WallEntry } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { PageTop, Screen, useClockShade } from '../ui/screen';

/** A part that's in no list: what the archive has a free copy of. No section has a name like this. */
const FREE = '/free';

/** One of the curated lists: all of it as one wall, and a button for each of its parts. */
export function ListScreen() {
  const { list, section } = useRoute<Route<'List'>>().params;
  const all = useList(list);
  const light = useMemo(() => all.find(({ colour }) => givesLight(colour)) ?? all[0], [all]);
  const { key, picture } = light ? lightOf(light) : { key: 'list', picture: null };
  useBookInView(key, picture);
  return (
    <CoverTheme itemId={key} cover={picture}>
      <Screen>{all.length === 0 ? <Gone /> : <Everything list={list} all={all} first={section} />}</Screen>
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

const GAP = 14;
const MARGIN = space.l - GAP / 2;
/** A part with less in it than another mustn't move the page. */
const STAY_PUT = { disabled: true };

/** As large as the books on the Read page. Essays have no pictures, and stand in a list. */
function Everything({ list, all, first }: { list: string; all: readonly Placed[]; first?: string }) {
  const bottom = useDockSpace();
  const pane = usePane();
  const { height } = useWindowDimensions();
  const { wide } = useLayout();
  const { shade, onScroll } = useClockShade();
  const [part, setPart] = useState<string | null>(first ?? null);
  const { parts, choices } = useMemo(() => partsOf(all), [all]);
  // One that has gone from the list since leaves all of it.
  const some = part === null ? undefined : parts.get(part);
  const entries = some ?? all;
  const { kind } = all[0];
  const isText = kind === 'essay';
  const columns = isText ? 1 : wide ? 4 : 2;
  const across = Math.floor((pane - space.l * 2 - GAP * (columns - 1)) / columns);
  const count = manyOf(kind, all.length);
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
        contentContainerStyle={{
          paddingBottom: bottom,
          paddingHorizontal: isText ? 0 : MARGIN,
          // However few there are in a part, its button stays under the finger that pressed it.
          minHeight: choices.length > 2 ? height + ABOVE : undefined,
        }}
        data={entries}
        drawDistance={600}
        keyExtractor={({ id }) => id}
        ListHeaderComponent={
          <View style={isText ? undefined : styles.overWall}>
            <Glow height={460} />
            <PageTop
              title={list}
              note={some ? `${some.length} of ${count}` : count}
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
            {choices.length > 2 ? <ChipBar choices={choices} chosen={some ? part : null} onChoose={setPart} /> : null}
          </View>
        }
        maintainVisibleContentPosition={STAY_PUT}
        masonry={!isText}
        numColumns={columns}
        onScroll={onScroll}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        testID="curated"
      />
      {shade}
    </>
  );
}

/** About as high as what's over the buttons. */
const ABOVE = 160;

function partsOf(all: readonly Placed[]): { parts: Map<string, readonly Placed[]>; choices: Choice<string | null>[] } {
  const free = all.filter(one => one.free || one.aloud);
  const sections = bySection(all);
  return {
    parts: new Map([[FREE, free], ...sections.map(({ name, entries }) => [name, entries] as const)]),
    choices: [
      { of: null, title: 'All', testID: 'list_all' },
      ...(free.length > 0 ? [{ of: FREE, title: 'Free to read', testID: 'list_free' }] : []),
      ...sections.map(({ name }) => ({ of: name, title: name, testID: 'list_part' })),
    ],
  };
}

const styles = StyleSheet.create({
  // The name and the light behind it reach from one side to the other.
  overWall: { marginHorizontal: -MARGIN },
  brick: { paddingHorizontal: GAP / 2 },
  lower: { paddingTop: STAGGER },
});
