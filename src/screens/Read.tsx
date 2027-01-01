import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View } from 'react-native';
import { lightOf } from '../data/entryLook';
import { bySection, useEntriesOf, useListsOf, type Placed } from '../data/lists';
import { HINDI } from '../data/query';
import { shelvesOf } from '../data/shelves';
import type { Item } from '../data/types';
import { openList } from '../nav/actions';
import type { Nav, ReadPart, Route } from '../nav/types';
import { setFrontBook, useFrontWhen } from '../state/book';
import { useSubject } from '../state/browse';
import { useHomeSections, useHomeUpkeep } from '../state/home';
import { COMIC_KINDS, ONLY_BOOKS } from '../state/lists';
import { useTurn } from '../state/turn';
import { useOwnShelf } from '../state/week';
import { space, useLayout } from '../theme';
import { givesLight } from '../theme/colors';
import { FullMessage, Skeleton, Txt } from '../ui/base';
import { STAGGER, WallBook } from '../ui/book';
import { Deck, deckStep } from '../ui/Deck';
import { BookmarkedShelf } from '../ui/Bookmarked';
import { useDockSpace } from '../ui/dock';
import { CountedName, EntryShelf, ListCards, SharedShelf } from '../ui/entry';
import { Lights } from '../ui/Lights';
import { PartNames } from '../ui/PartNames';
import { Parted, Screen, useClockShade, useParts } from '../ui/screen';
import { OwnShelf } from '../ui/OwnShelf';
import { Shelf } from '../ui/Shelf';
import { HomeTop } from '../ui/Side';
import { SubjectBar, SubjectEnd } from '../ui/Subjects';
import { Comics } from './All';
import { Articles } from './Articles';

const GAP = 14;
const MARGIN = space.l - GAP / 2;
/** Books that arrive late mustn't push the page along. */
const STAY_PUT = { disabled: true };

const PARTS: readonly ReadPart[] = ['Books', 'Comics', 'Articles'];

/** Everything to read, in three parts. Each stays where it was left while someone looks at another. */
export function ReadScreen() {
  useHomeUpkeep();
  const params = useRoute<Route<'Read'>>().params;
  const [part, setPart] = useParts<ReadPart>('Books', params);
  const top = (
    <>
      <HomeTop part={part} />
      <PartNames label="Read" names={PARTS} part={part} onChoose={setPart} />
    </>
  );
  return (
    <Screen>
      <Parted part="Books" open={part}>
        <Books shown={part === 'Books'} top={top} />
      </Parted>
      <Parted part="Comics" open={part}>
        <ComicsPart shown={part === 'Comics'} top={top} />
      </Parted>
      <Parted part="Articles" open={part}>
        <Articles
          shown={part === 'Articles'}
          top={top}
          asked={params?.curated ? { part: 'Curated', at: params.at } : undefined}
        />
      </Parted>
    </Screen>
  );
}

/** The comics on the curated lists, and the free ones under them. */
function ComicsPart({ shown, top }: { shown: boolean; top: React.ReactNode }) {
  const comics = useEntriesOf(COMIC_KINDS);
  const own = useOwnShelf('comics');
  const first = comics.find(({ colour }) => givesLight(colour));
  const light = first ? lightOf(first) : own[0] && { key: own[0].itemId, picture: own[0].coverArt };
  useFrontWhen(shown, light?.key, light?.picture);
  return (
    <Comics
      top={top}
      above={
        <>
          <BookmarkedShelf part="Comics" style={styles.curated} />
          <Shelf part="Comics" style={styles.curated} />
          {comics.length > 0 ? (
            <>
              <CuratedComics comics={comics} />
              <Txt accessibilityRole="header" kind="title" style={styles.free}>
                Free to read
              </Txt>
            </>
          ) : null}
        </>
      }
    />
  );
}

/** With fewer than this, a category doesn't fill a shelf of its own. */
const FILLS = 3;

/** Every category has its shelf, as on the other pages, and the small ones share one. */
function CuratedComics({ comics }: { comics: readonly Placed[] }) {
  const sections = useMemo(() => bySection(comics), [comics]);
  const large = sections.filter(({ entries }) => entries.length >= FILLS);
  const small = sections.filter(({ entries }) => entries.length < FILLS);
  return (
    <>
      {large.map(({ name, entries }) => (
        <EntryShelf
          key={name}
          name={name}
          count={String(entries.length)}
          entries={entries}
          onAll={() => openList(entries[0].list, name)}
          style={styles.curated}
          testID="comics_shelf"
        />
      ))}
      <SharedShelf sections={small} style={styles.curated} />
    </>
  );
}

function Books({ shown, top }: { shown: boolean; top: React.ReactNode }) {
  const { width, wide } = useLayout();
  const { height } = useWindowDimensions();
  const bottom = useDockSpace();
  const lists = useHomeSections();
  const turn = useTurn(s => s.turn);
  const { shade, onScroll } = useClockShade();
  const { front, picks, subjects } = useMemo(() => shelvesOf(lists, 'read'), [lists]);
  const chips = useMemo(() => [HINDI, ...subjects], [subjects]);
  const [subject, setSubject] = useState<string | null>(null);
  const browsed = useSubject('read', subject);
  const [room, setRoom] = useState(width);
  const columns = wide ? 4 : 2;
  const across = Math.floor((room - space.l * 2 - GAP * (columns - 1)) / columns);
  const books = subject ? browsed.items ?? [] : picks;

  const renderBook = useCallback(
    ({ item, index }: { item: Item; index: number }) => (
      <View style={[styles.brick, index > 0 && index < columns && index % 2 === 1 && styles.lower]}>
        <WallBook item={item} width={across} />
      </View>
    ),
    [across, columns],
  );

  return (
    <>
      <View onLayout={e => setRoom(e.nativeEvent.layout.width)} style={styles.flex}>
        <FlashList
          // Another day's page begins at its top.
          key={`${columns}/${turn}`}
          contentContainerStyle={{ paddingBottom: bottom, paddingHorizontal: MARGIN }}
          maintainVisibleContentPosition={STAY_PUT}
          data={books}
          drawDistance={600}
          keyExtractor={item => item.itemId}
          ListFooterComponent={books.length > 0 ? <SubjectEnd browsed={browsed} /> : null}
          ListHeaderComponent={
            <View style={styles.header}>
              <Front items={front} shown={shown} top={top} />
              <BookmarkedShelf part="Books" style={styles.shelf} />
              <Shelf part="Books" style={styles.ownShelf} />
              <CuratedLists />
              <OwnShelf shelf="hindiBooks" style={styles.ownShelf} />
              <Txt accessibilityRole="header" kind="title" style={styles.browse}>
                Find your next one
              </Txt>
              <SubjectBar subjects={chips} chosen={subject} onChoose={setSubject} />
            </View>
          }
          ListEmptyComponent={
            // As high as the screen, so the page stays where it is while one subject's books make way for another's.
            <View style={{ minHeight: height }}>
              {subject && browsed.failed ? (
                <FullMessage
                  icon="book"
                  title="The books won't load"
                  text="Check your connection and try again."
                  action="Try again"
                  onAction={browsed.more}
                />
              ) : subject && browsed.items ? (
                <FullMessage icon="book" title="Nothing here yet" text="Try another subject." />
              ) : (
                <Waiting columns={columns} across={across} />
              )}
            </View>
          }
          masonry
          onEndReached={subject ? browsed.more : undefined}
          onEndReachedThreshold={1}
          onScroll={onScroll}
          numColumns={columns}
          renderItem={renderBook}
          showsVerticalScrollIndicator={false}
          testID="read_wall"
        />
      </View>
      {shade}
    </>
  );
}

/** The curated lists of books. They aren't there for whoever has none. */
function CuratedLists() {
  const navigation = useNavigation<Nav>();
  const lists = useListsOf(ONLY_BOOKS);
  if (lists.length === 0) return null;
  return (
    <View style={styles.lists}>
      <CountedName name="Curated lists" count="All" onAll={() => navigation.navigate('Lists')} testID="all_curated" />
      <ListCards lists={lists} />
    </View>
  );
}

function Front({ items, shown, top }: { items: Item[]; shown: boolean; top: React.ReactNode }) {
  const { width } = useLayout();
  const x = useRef(new Animated.Value(0)).current;
  const at = useRef(0);
  const step = deckStep(width);
  const show = useCallback(
    (index: number) => {
      at.current = index;
      const item = items[Math.max(0, Math.min(index, items.length - 1))];
      if (item) setFrontBook({ key: item.itemId, picture: item.coverArt });
    },
    [items],
  );
  useFocusEffect(
    useCallback(() => {
      if (shown) show(at.current);
    }, [show, shown]),
  );
  return (
    <View>
      <Lights items={items} x={x} step={step} />
      {top}
      <View style={styles.underNames} />
      {items.length > 0 ? (
        <Deck items={items} x={x} onFront={show} />
      ) : (
        <Skeleton style={{ width: step, height: step * 1.46, alignSelf: 'center', marginTop: 6, marginBottom: 122 }} />
      )}
    </View>
  );
}

/** The shape of the books on their way. */
function Waiting({ columns, across }: { columns: number; across: number }) {
  return (
    <View accessibilityLabel="Loading" accessible style={styles.waiting}>
      {Array.from({ length: columns }, (_, i) => (
        <View key={i} style={i % 2 === 1 && styles.lower}>
          {[0, 1].map(row => (
            <View key={row} style={styles.waitingBook}>
              <Skeleton style={{ width: across, height: Math.round(across * 1.46) }} />
              <Skeleton style={[styles.waitingTitle, { width: across * 0.8 }]} />
              <Skeleton style={[styles.waitingName, { width: across * 0.5 }]} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // The wall is set in from the edges; what's above it isn't.
  header: { marginHorizontal: -MARGIN },
  brick: { paddingHorizontal: GAP / 2 },
  lower: { paddingTop: STAGGER },
  waiting: { flexDirection: 'row', gap: GAP, paddingHorizontal: GAP / 2 },
  waitingBook: { marginBottom: 22 },
  waitingTitle: { height: 16, borderRadius: 6, marginTop: 12 },
  waitingName: { height: 12, borderRadius: 6, marginTop: 8 },
  underNames: { height: space.m },
  curated: { marginTop: space.s },
  free: { paddingHorizontal: space.l, marginTop: 18 },
  lists: { marginTop: 18 },
  shelf: { marginTop: 22 },
  // Its cards end in room for a second line of title.
  ownShelf: { marginTop: 14 },
  browse: { paddingHorizontal: space.l, marginTop: 22, marginBottom: space.m },
});
