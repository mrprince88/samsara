import { useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { bySection, useEntriesOf, type EntryKind, type Placed } from '../data/lists';
import { openList } from '../nav/actions';
import type { Route, WatchPart } from '../nav/types';
import { DOCUMENTARIES, FILMS, refreshLists, SHOWS, TALKS, useLists } from '../state/lists';
import { radius, space } from '../theme';
import { FullMessage, Skeleton, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EntryShelf } from '../ui/entry';
import { EntryFeature } from '../ui/EntryFeature';
import { Glow } from '../ui/Glow';
import { TOP_LIGHT } from '../ui/Lights';
import { NextShelf } from '../ui/NextShelf';
import { PartNames } from '../ui/PartNames';
import { PullDown } from '../ui/PullDown';
import { Parted, Screen, useClockShade, useParts } from '../ui/screen';
import { HomeTop } from '../ui/Side';

const PARTS: readonly WatchPart[] = ['Films', 'Shows', 'Documentaries', 'Talks'];
const KINDS: Record<WatchPart, readonly EntryKind[]> = {
  Films: FILMS,
  Shows: SHOWS,
  Documentaries: DOCUMENTARIES,
  Talks: TALKS,
};

/** Everything to watch on the curated lists. It opens elsewhere: the app only knows about it. */
export function WatchScreen() {
  const params = useRoute<Route<'Watch'>>().params;
  const [part, setPart] = useParts<WatchPart>('Films', params);
  const top = (
    <>
      <HomeTop />
      <PartNames label="Watch" names={PARTS} part={part} onChoose={setPart} />
    </>
  );
  const { where, trouble } = useLists();
  if (where !== 'here')
    return (
      <Screen>
        <Glow height={TOP_LIGHT} />
        {top}
        {trouble ? (
          <FullMessage
            icon="watch"
            title="Nothing to watch yet"
            text={trouble}
            action="Try again"
            onAction={() => refreshLists().catch(() => {})}
          />
        ) : (
          <Waiting />
        )}
      </Screen>
    );
  return (
    <Screen>
      {PARTS.map(name => (
        <Parted key={name} part={name} open={part}>
          <ToWatch kinds={KINDS[name]} shown={part === name} top={top} wide={name === 'Talks'} />
        </Parted>
      ))}
    </Screen>
  );
}

/** What the page will be like once the lists are here. */
function Waiting() {
  return (
    <View accessibilityLabel="Loading" accessible style={styles.waiting}>
      <Skeleton style={styles.waitingTitle} />
      <Skeleton style={styles.waitingNote} />
      <Skeleton style={styles.waitingButton} />
      <View style={styles.waitingShelf}>
        {[0, 1, 2, 3].map(i => (
          <Skeleton key={i} style={styles.waitingPoster} />
        ))}
      </View>
    </View>
  );
}

interface Row {
  key: string;
  list: string;
  /** It's the first of its list, and there are others on the page. */
  first: boolean;
  name: string;
  entries: Placed[];
}

/** The sections of every list, one after the other, in the order of these kinds. */
function sectionsOf(entries: readonly Placed[], kinds: readonly EntryKind[]): Row[] {
  const lists = new Map<string, Placed[]>();
  for (const entry of entries) lists.set(entry.list, [...(lists.get(entry.list) ?? []), entry]);
  return [...lists]
    .sort(([, a], [, b]) => kinds.indexOf(a[0].kind) - kinds.indexOf(b[0].kind))
    .flatMap(([list, some]) =>
      bySection(some).map(({ name, entries: all }, i) => ({
        key: `${list}/${name}`,
        list,
        first: i === 0 && lists.size > 1,
        name,
        entries: all,
      })),
    );
}

function ToWatch({
  kinds,
  shown,
  top,
  wide,
}: {
  kinds: readonly EntryKind[];
  shown: boolean;
  top: React.ReactNode;
  wide: boolean;
}) {
  const entries = useEntriesOf(kinds);
  const rows = useMemo(() => sectionsOf(entries, kinds), [entries, kinds]);
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  return (
    <>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        keyExtractor={row => row.key}
        ListHeaderComponent={
          <View style={styles.front}>
            <EntryFeature entries={entries} shown={shown} top={top} wide={wide} />
            <NextShelf kinds={kinds} style={styles.next} />
          </View>
        }
        onScroll={onScroll}
        refreshControl={<PullDown />}
        renderItem={({ item: { list, name, first, entries: some } }) => (
          <View style={styles.shelf}>
            {first ? (
              <Txt accessibilityRole="header" kind="page" style={styles.list}>
                {list}
              </Txt>
            ) : null}
            <EntryShelf
              name={name}
              count={String(some.length)}
              entries={some}
              onAll={() => openList(list, name)}
              testID="watch_shelf"
            />
          </View>
        )}
        showsVerticalScrollIndicator={false}
        testID="watch"
      />
      {shade}
    </>
  );
}

const styles = StyleSheet.create({
  waiting: { flex: 1, paddingTop: '68%', paddingHorizontal: space.l, overflow: 'hidden' },
  waitingTitle: { width: '70%', height: 34, borderRadius: radius.s },
  waitingNote: { width: '45%', height: 18, marginTop: 10, borderRadius: 6 },
  waitingButton: { height: 52, marginTop: 18, borderRadius: 26 },
  waitingShelf: { flexDirection: 'row', gap: space.m, marginTop: 78 },
  waitingPoster: { width: 110, height: 163, borderRadius: radius.m },
  front: { paddingBottom: 22 },
  next: { marginTop: 22 },
  shelf: { paddingBottom: 18 },
  list: { paddingHorizontal: space.l, paddingTop: 6, paddingBottom: 2 },
});
