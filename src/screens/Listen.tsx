import { useRoute } from '@react-navigation/native';
import { FlashList, type ListRenderItemInfo } from '@shopify/flash-list';
import React, { memo, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useDone, useItemsLeft } from '../data/completed';
import { useEntriesOf } from '../data/lists';
import { useListensOfLength } from '../data/library';
import { shelvesOf } from '../data/shelves';
import { formatLength } from '../data/text';
import type { Item } from '../data/types';
import type { ListenPart, Route } from '../nav/types';
import { useFrontWhen } from '../state/book';
import { useSubject } from '../state/browse';
import { useHomeSections, useHomeUpkeep } from '../state/home';
import { PODCASTS } from '../state/lists';
import { usePrefs } from '../state/prefs';
import { useTurn } from '../state/turn';
import { useOwnShelf } from '../state/week';
import { radius, space, useLayout } from '../theme';
import { FullMessage, Skeleton, Txt } from '../ui/base';
import { bookLabel } from '../ui/book';
import { BookmarkedShelf } from '../ui/Bookmarked';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { openBook } from '../ui/flight';
import { LENGTHS, LengthRuler } from '../ui/LengthRuler';
import { Lights } from '../ui/Lights';
import { Press } from '../ui/motion';
import { PartNames } from '../ui/PartNames';
import { PlayButton } from '../ui/PlayButton';
import { Parted, Screen, useClockShade, useParts } from '../ui/screen';
import { OwnShelf } from '../ui/OwnShelf';
import { Shelf } from '../ui/Shelf';
import { HomeTop } from '../ui/Side';
import { SubjectBar, SubjectEnd } from '../ui/Subjects';
import { Wheel, WHEEL_ROOM, wheelStep } from '../ui/Wheel';
import { Shows } from './All';
import { Podcasts } from './Podcasts';

/** Enough to turn the wheel for a while. */
const ON_WHEEL = 12;
/** Books that arrive late mustn't push the page along. */
const STAY_PUT = { disabled: true };

const PARTS: readonly ListenPart[] = ['Audiobooks', 'Radio'];
const WITH_PODCASTS: readonly ListenPart[] = [...PARTS, 'Podcasts'];

/** Everything to hear, in two parts, or three for whoever has podcasts on their lists. */
export function ListenScreen() {
  useHomeUpkeep();
  const params = useRoute<Route<'Listen'>>().params;
  const podcasts = useEntriesOf(PODCASTS);
  const names = podcasts.length > 0 ? WITH_PODCASTS : PARTS;
  const [asked, setPart] = useParts<ListenPart>('Audiobooks', params);
  const part = names.includes(asked) ? asked : 'Audiobooks';
  const top = (
    <>
      <HomeTop part={part} />
      <PartNames label="Listen" names={names} part={part} onChoose={setPart} />
    </>
  );
  return (
    <Screen>
      <Parted part="Audiobooks" open={part}>
        <Audiobooks shown={part === 'Audiobooks'} top={top} />
      </Parted>
      <Parted part="Radio" open={part}>
        <Radio shown={part === 'Radio'} top={top} />
      </Parted>
      <Parted part="Podcasts" open={part}>
        <Podcasts shown={part === 'Podcasts'} top={top} entries={podcasts} />
      </Parted>
    </Screen>
  );
}

function Radio({ shown, top }: { shown: boolean; top: React.ReactNode }) {
  const [first] = useOwnShelf('radio');
  useFrontWhen(shown, first?.itemId, first?.coverArt);
  return (
    <Shows
      shelf="radio"
      top={top}
      above={
        <>
          <Shelf part="Radio" style={styles.ownShelf} />
          <BookmarkedShelf part="Radio" style={styles.ownShelf} />
        </>
      }
    />
  );
}

function Audiobooks({ shown, top }: { shown: boolean; top: React.ReactNode }) {
  const { height } = useWindowDimensions();
  const bottom = useDockSpace();
  const lists = useHomeSections();
  const done = useDone();
  const turn = useTurn(s => s.turn);
  const { front, picks, subjects } = useMemo(() => shelvesOf(lists, 'listen', done), [done, lists]);
  const [subject, setSubject] = useState<string | null>(null);
  const browsed = useSubject('listen', subject);
  const { shade, onScroll } = useClockShade();
  const onSubject = useItemsLeft(browsed.items);
  const items = subject ? onSubject ?? [] : picks;
  return (
    <>
      <FlashList
        // Another day's page begins at its top.
        key={turn}
        contentContainerStyle={{ paddingBottom: bottom }}
        data={items}
        ListFooterComponent={items.length > 0 ? <SubjectEnd browsed={browsed} /> : null}
        maintainVisibleContentPosition={STAY_PUT}
        keyExtractor={item => item.itemId}
        ListHeaderComponent={
          <>
            <Front picks={front} shown={shown} top={top} />
            <Shelf part="Audiobooks" style={styles.shelf} />
            <BookmarkedShelf part="Audiobooks" style={styles.ownShelf} />
            <OwnShelf shelf="hindi" style={styles.ownShelf} />
            <Txt accessibilityRole="header" kind="title" style={styles.title}>
              Put something on
            </Txt>
            <SubjectBar subjects={subjects} chosen={subject} onChoose={setSubject} />
          </>
        }
        ListEmptyComponent={
          // As high as the screen, so the page stays where it is while one subject's books make way for another's.
          <View style={{ minHeight: height }}>
            {subject && browsed.failed ? (
              <FullMessage
                icon="audio"
                title="The audiobooks won't load"
                text="Check your connection and try again."
                action="Try again"
                onAction={browsed.more}
              />
            ) : subject && browsed.items ? (
              <FullMessage icon="audio" title="Nothing here yet" text="Try another subject." />
            ) : (
              <Waiting />
            )}
          </View>
        }
        onEndReached={subject ? browsed.more : undefined}
        onEndReachedThreshold={1}
        onScroll={onScroll}
        renderItem={renderRow}
        showsVerticalScrollIndicator={false}
        testID="listen_list"
      />
      {shade}
    </>
  );
}

/** The shape of the books on their way. */
function Waiting() {
  return (
    <View accessibilityLabel="Loading" accessible>
      {[0, 1, 2, 3, 4, 5].map(row => (
        <View key={row} style={styles.row}>
          <View style={styles.place} />
          <Skeleton style={styles.waitingCover} />
          <View style={styles.waitingLines}>
            <Skeleton style={styles.waitingTitle} />
            <Skeleton style={styles.waitingName} />
          </View>
        </View>
      ))}
    </View>
  );
}

const renderRow = ({ item, index }: ListRenderItemInfo<Item>) => <ListenRow item={item} place={index + 1} />;

function Front({ picks, shown, top }: { picks: Item[]; shown: boolean; top: React.ReactNode }) {
  const { width } = useLayout();
  const x = useRef(new Animated.Value(0)).current;
  const step = wheelStep(width);
  const [length, setLength] = useState(0);
  const { from, to } = LENGTHS[length];
  const found = useItemsLeft(
    useListensOfLength(
      from,
      to,
      ON_WHEEL,
      usePrefs(s => s.hideAdult),
    ),
  );
  const items = length === 0 && picks.length > 0 ? picks : found;
  const [at, setAt] = useState(0);
  const item = items[Math.max(0, Math.min(at, items.length - 1))] as Item | undefined;
  useFrontWhen(shown, item?.itemId, item?.coverArt);
  return (
    <View>
      <Lights items={items} x={x} step={step} />
      {top}
      <LengthRuler onChange={setLength} />
      <View style={styles.wheel}>
        {items.length > 0 ? (
          <Wheel items={items} x={x} onFront={setAt} />
        ) : (
          <Skeleton style={{ width: step, height: step, alignSelf: 'center', marginTop: 8, marginBottom: 110 }} />
        )}
        {item ? (
          <View style={styles.play}>
            <PlayButton item={item} size={66} testID="wheel_play" />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const ListenRow = memo(function ListenRow({ item, place }: { item: Item; place: number }) {
  const cover = useRef<ViewInstance>(null);
  return (
    <Press
      accessibilityLabel={`${bookLabel(item)}${item.seconds ? `, ${formatLength(item.seconds)}` : ''}`}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={styles.row}
      testID="listen_row"
    >
      <Txt kind="label" maxFontSizeMultiplier={1.2} tone="muted" numberOfLines={1} style={styles.place}>
        {place}
      </Txt>
      <Cover box={cover} uri={item.coverArt} width={58} height={58} mediaType="audio" round={radius.m} />
      <View style={styles.lines}>
        <Txt kind="heading" numberOfLines={1}>
          {item.title}
        </Txt>
        <Txt kind="label" tone="muted" numberOfLines={1}>
          {[item.seconds ? formatLength(item.seconds) : null, item.creator].filter(Boolean).join('  ·  ')}
        </Txt>
      </View>
      <PlayButton item={item} size={48} quiet testID="row_play" />
    </Press>
  );
});

const styles = StyleSheet.create({
  title: { paddingHorizontal: space.l, marginTop: 22, marginBottom: space.m },
  wheel: { marginTop: space.gutter, width: '100%', maxWidth: WHEEL_ROOM, alignSelf: 'center' },
  play: { position: 'absolute', right: space.l, bottom: 6 },
  shelf: { marginTop: 20 },
  // Its cards end in room for a second line of title.
  ownShelf: { marginTop: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingLeft: space.m,
    paddingRight: space.gutter,
    paddingVertical: 9,
  },
  // Room for a hundred and more, without moving the covers.
  place: { width: 38, marginHorizontal: -6, textAlign: 'center', fontVariant: ['tabular-nums'] },
  lines: { flex: 1, gap: 3 },
  waitingCover: { width: 58, height: 58, borderRadius: radius.m },
  waitingLines: { flex: 1, gap: 9 },
  waitingTitle: { height: 16, width: '70%', borderRadius: 6 },
  waitingName: { height: 12, width: '45%', borderRadius: 6 },
});
