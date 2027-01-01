import { FlashList } from '@shopify/flash-list';
import React, { useMemo, useRef } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { lightOf } from '../data/entryLook';
import { bySection, type Placed } from '../data/lists';
import { useFrontWhen } from '../state/book';
import { pickAnother, useDate, usePicks } from '../state/picks';
import { radius, space, useColors, useLayout } from '../theme';
import { Txt } from '../ui/base';
import { BookmarkedShelf } from '../ui/Bookmarked';
import { bookmarkIcon, bookmarkLabel } from '../ui/BookmarkButton';
import { useDockSpace, usePane } from '../ui/dock';
import { EntryCover, EntryShelf, keepEntry, OnCard, openLink } from '../ui/entry';
import { showList } from '../ui/ListWall';
import { showEntry } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { TOP_LIGHT } from '../ui/Lights';
import { Press } from '../ui/motion';
import { useClockShade } from '../ui/screen';

/** The podcasts on the curated lists. They're heard on their own websites, or in the app that someone has for them. */
export function Podcasts({
  shown,
  top,
  entries,
}: {
  shown: boolean;
  top: React.ReactNode;
  entries: readonly Placed[];
}) {
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const { podcast } = usePicks(useDate());
  const sections = useMemo(() => bySection(entries), [entries]);
  const light = podcast ?? entries[0];
  const { key, picture } = light ? lightOf(light) : { key: undefined, picture: undefined };
  useFrontWhen(shown, key, picture);
  return (
    <>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={sections}
        keyExtractor={section => section.name}
        ListHeaderComponent={
          <View style={styles.front}>
            <Glow height={TOP_LIGHT} />
            {top}
            {podcast ? <ForToday entry={podcast} /> : null}
            <BookmarkedShelf part="Podcasts" style={styles.next} />
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item: { name, entries: some } }) => (
          <EntryShelf
            name={name}
            count={String(some.length)}
            entries={some}
            onAll={card => showList(some[0].list, name, card)}
            style={styles.shelf}
            testID="podcast_shelf"
          />
        )}
        showsVerticalScrollIndicator={false}
        testID="podcasts"
      />
      {shade}
    </>
  );
}

function ForToday({ entry }: { entry: Placed }) {
  const cover = useRef<ViewInstance>(null);
  const colors = useColors();
  const { fontScale } = useLayout();
  const pane = usePane();
  const size = fontScale > 1.4 || pane < 390 ? 104 : 128;
  return (
    <View style={[styles.today, { backgroundColor: colors.dark ? '#FFFFFF17' : '#0000000F' }]}>
      <Press
        accessibilityLabel={`For today: ${entry.title}, ${entry.creator ?? 'Podcast'}`}
        accessibilityRole="button"
        onPress={() => showEntry(entry, cover)}
        testID="today_podcast"
      >
        <EntryCover box={cover} entry={entry} width={size} round={radius.l} />
      </Press>
      <View style={styles.words}>
        <Txt kind="label" maxFontSizeMultiplier={1.5}>
          For today
        </Txt>
        <Txt kind="title" maxFontSizeMultiplier={1.4} numberOfLines={2}>
          {entry.title}
        </Txt>
        <Txt kind="label" maxFontSizeMultiplier={1.5} numberOfLines={2}>
          {entry.creator}
        </Txt>
        <View style={styles.buttons}>
          {entry.links.length > 0 ? (
            <OnCard
              icon="browser"
              label={`Open ${entry.title}`}
              filled
              onPress={() => openLink(entry.links[0].url)}
              testID="podcast_open"
            />
          ) : null}
          <OnCard
            icon={bookmarkIcon(entry.kept)}
            label={bookmarkLabel(entry.kept, entry.title)}
            selected={entry.kept}
            onPress={() => keepEntry(entry)}
            testID="podcast_next"
          />
          <OnCard
            icon="shuffle"
            label="Another podcast"
            onPress={() => pickAnother('podcast')}
            testID="podcast_another"
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  front: { paddingBottom: 18 },
  next: { marginTop: 18 },
  shelf: { paddingBottom: 18 },
  today: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginTop: space.m,
    marginHorizontal: space.l,
    padding: 16,
    borderRadius: 26,
    maxWidth: 560,
  },
  words: { flex: 1, gap: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.s },
});
