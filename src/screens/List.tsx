import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KIND, lightOf } from '../data/entryLook';
import { bySection, useList, type Placed } from '../data/lists';
import { openEntry } from '../nav/actions';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { setPrefs, usePrefs } from '../state/prefs';
import { CoverTheme, space } from '../theme';
import { Chip, FullMessage, IconButton, Progress, Txt } from '../ui/base';
import { useDockSpace, usePane } from '../ui/dock';
import { CountedName, EntryCard, EntryRow } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { Screen, useClockShade } from '../ui/screen';
import { SpineShelf } from '../ui/Spines';
import { useReadFirst } from '../ui/voice';

type Row =
  | { type: 'heading'; key: string; name: string; count: number }
  | { type: 'cards'; key: string; entries: Placed[] }
  | { type: 'spines'; key: string; entries: Placed[] }
  | { type: 'row'; key: string; entry: Placed };

const GAP = 12;
/** Everything there is, or only what the archive has a free copy of. Anything else is the name of a section. */
const ALL = '';
const FREE = '/free';

/** How many stand beside each other. */
function columnsFor(room: number, shape: number): number {
  const [least, wish] = shape < 1 ? [2, 210] : shape === 1 ? [2, 168] : [3, 122];
  return Math.max(least, Math.floor((room + GAP) / (wish + GAP)));
}

/** One of the curated lists: its sections, and what's finished of it. */
export function ListScreen() {
  const { list, section } = useRoute<Route<'List'>>().params;
  const entries = useList(list);
  const light = entries.find(({ colour, mark }) => colour && mark !== 'done') ?? entries[0];
  const { key, picture } = light ? lightOf(light) : { key: 'list', picture: null };
  // Ticking the one that lights the page shouldn't change its light.
  const [lit] = useState({ key, picture });
  useBookInView(lit.key, lit.picture);
  return (
    <CoverTheme itemId={lit.key} cover={lit.picture}>
      <Screen>
        {entries.length > 0 ? <Everything list={list} entries={entries} asked={section ?? ALL} /> : <Gone />}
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

function Everything({ list, entries, asked }: { list: string; entries: readonly Placed[]; asked: string }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const room = usePane() - space.l * 2;
  const first = useReadFirst(list);
  const spines = usePrefs(s => s.spines);
  const [only, setOnly] = useState(asked);
  const { shade, onScroll } = useClockShade(`${only}${spines}`);
  const { kind } = entries[0];
  const { sign, shape, done } = KIND[kind];
  const canStand = sign === 'book';
  const isText = kind === 'essay';
  const finished = entries.filter(({ mark }) => mark === 'done').length;
  const sections = useMemo(() => bySection(entries), [entries]);
  const shown = useMemo(
    () =>
      only === ALL
        ? sections
        : only === FREE
        ? bySection(entries.filter(({ free, aloud }) => free || aloud))
        : sections.filter(({ name }) => name === only),
    [entries, only, sections],
  );
  const columns = columnsFor(room, shape);
  const width = Math.floor((room - GAP * (columns - 1)) / columns);
  const rows = useMemo(
    () =>
      shown.flatMap(({ name, entries: some }): Row[] => {
        const heading: Row = { type: 'heading', key: `${name}/`, name, count: some.length };
        if (isText) return [heading, ...some.map((entry): Row => ({ type: 'row', key: `${name}/${entry.id}`, entry }))];
        if (canStand && spines) return [heading, { type: 'spines', key: `${name}/spines`, entries: some }];
        const cards: Row[] = [];
        for (let i = 0; i < some.length; i += columns)
          cards.push({ type: 'cards', key: `${name}/${i}/${columns}`, entries: some.slice(i, i + columns) });
        return [heading, ...cards];
      }),
    [canStand, columns, isText, shown, spines],
  );
  const pickOne = () => {
    const all = shown.flatMap(({ entries: some }) => some);
    const open = all.filter(({ mark }) => mark !== 'done' && mark !== 'no');
    const from = open.length > 0 ? open : all;
    if (from.length > 0) openEntry(from[Math.floor(Math.random() * from.length)]);
  };

  return (
    <>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        extraData={width}
        getItemType={row => row.type}
        keyExtractor={row => row.key}
        ListEmptyComponent={
          <Txt tone="muted" style={styles.nothing}>
            None of these were found for free so far.
          </Txt>
        }
        ListHeaderComponent={
          <View>
            <Glow height={460} />
            <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
              <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
              <Txt ref={first} accessibilityRole="header" kind="page" numberOfLines={2} style={styles.name}>
                {list}
              </Txt>
              <IconButton name="shuffle" label="Pick one for me" filled onPress={pickOne} testID="list_shuffle" />
              {canStand ? (
                <IconButton
                  name={spines ? 'grid' : 'spines'}
                  label={spines ? 'Show as covers' : 'Show as spines'}
                  filled
                  onPress={() => setPrefs({ spines: !spines })}
                  testID="list_spines"
                />
              ) : null}
            </View>
            <View style={styles.far}>
              <Txt kind="label" tone="muted">
                {finished} of {entries.length} {done.toLowerCase()}
              </Txt>
              <Progress value={finished / entries.length} none={finished === 0} />
            </View>
            <Sections
              names={sections.map(({ name }) => name)}
              free={entries.some(({ free, aloud }) => free || aloud)}
              only={only}
              onChoose={setOnly}
            />
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item: row }) => {
          switch (row.type) {
            case 'heading':
              return (
                <View style={styles.heading}>
                  <CountedName
                    name={row.name}
                    count={String(row.count)}
                    onAll={only === row.name ? undefined : () => setOnly(row.name)}
                    testID="list_section"
                  />
                </View>
              );
            case 'cards':
              return (
                <View style={styles.cards}>
                  {row.entries.map(entry => (
                    <EntryCard key={entry.id} entry={entry} width={width} ticks />
                  ))}
                </View>
              );
            case 'spines':
              return <SpineShelf entries={row.entries} />;
            case 'row':
              return <EntryRow entry={row.entry} ticks />;
          }
        }}
        showsVerticalScrollIndicator={false}
        testID="curated"
      />
      {shade}
    </>
  );
}

/** What to show of it. */
function Sections({
  names,
  free,
  only,
  onChoose,
}: {
  names: readonly string[];
  free: boolean;
  only: string;
  onChoose: (name: string) => void;
}) {
  const row = useRef<ScrollViewInstance>(null);
  const [asked] = useState(only);
  const chip = (name: string, title: string) => (
    <View
      key={name}
      // Whoever comes for one of the last sections sees that it's chosen.
      onLayout={
        name === asked && name !== ALL
          ? e => row.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - space.l), animated: false })
          : undefined
      }
    >
      <Chip title={title} selected={only === name} onPress={() => onChoose(name)} testID={`section_${title}`} />
    </View>
  );
  return (
    <ScrollView
      ref={row}
      accessibilityLabel="What to show"
      contentContainerStyle={styles.chips}
      horizontal
      showsHorizontalScrollIndicator={false}
    >
      {chip(ALL, 'All')}
      {free ? chip(FREE, 'Free to read') : null}
      {names.length > 1 ? names.map(name => chip(name, name)) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingBottom: space.s },
  name: { flex: 1 },
  far: { paddingHorizontal: space.l, paddingTop: space.s, gap: space.m },
  chips: { paddingHorizontal: space.l, paddingTop: 18, paddingBottom: space.s, gap: space.s },
  heading: { paddingTop: 10 },
  cards: { flexDirection: 'row', gap: GAP, paddingHorizontal: space.l, paddingBottom: 20 },
  nothing: { paddingHorizontal: space.l, paddingTop: space.l },
});
