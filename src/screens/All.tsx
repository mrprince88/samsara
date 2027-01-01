import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showOf, showsIn, type Collection, type Show } from '../data/ours';
import { COMICS, HINDI } from '../data/query';
import type { Item, Side } from '../data/types';
import type { Route } from '../nav/types';
import { useSubject } from '../state/browse';
import { useOwnShelf } from '../state/week';
import { space, useLayout } from '../theme';
import { Chip, IconButton, Txt } from '../ui/base';
import { BookCard, STAGGER, WallBook } from '../ui/book';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import { SHELF_NAME } from '../ui/OwnShelf';
import { Screen, useClockShade } from '../ui/screen';
import { SubjectEnd } from '../ui/Subjects';

const GAP = 14;
const MARGIN = space.l - GAP / 2;

/** Everything on one of the shelves the app put together itself. */
export function AllScreen() {
  const { shelf, sides } = useRoute<Route<'All'>>().params;
  if (sides) return <InHindi />;
  if (shelf === 'comics') return <Comics />;
  return shelf === 'hindiBooks' ? <HindiBooks /> : <Shows shelf={shelf} />;
}

export function Shows({ shelf, top }: { shelf: Show['collection']; top?: React.ReactNode }) {
  const items = useOwnShelf(shelf);
  const kinds = [...new Set(showsIn(shelf).map(show => show.kind))];
  const [kind, setKind] = useState<string | null>(null);
  const shown = kind ? items.filter(item => showOf(item.itemId)?.kind === kind) : items;
  return (
    <Grid items={shown} shelf={shelf} top={top}>
      <ScrollView
        accessibilityRole="tablist"
        contentContainerStyle={styles.kinds}
        horizontal
        showsHorizontalScrollIndicator={false}
      >
        <Chip title="All" selected={kind === null} onPress={() => setKind(null)} testID="kind_all" />
        {kinds.map(name => (
          <Chip
            key={name}
            title={name}
            selected={kind === name}
            onPress={() => setKind(kind === name ? null : name)}
            testID="kind"
          />
        ))}
      </ScrollView>
    </Grid>
  );
}

/** The app's own list, and behind it whatever else the archive has. */
function HindiBooks() {
  const browsed = useSubject('read', HINDI);
  return (
    <Grid items={browsed.items ?? []} shelf="hindiBooks" end={<SubjectEnd browsed={browsed} />} onEnd={browsed.more} />
  );
}

/** Everything in Hindi, to read or to hear. */
function InHindi() {
  const [side, setSide] = useState<Side>('read');
  const browsed = useSubject('read', HINDI);
  const recordings = useOwnShelf('hindi');
  const read = side === 'read';
  return (
    <Grid
      items={read ? browsed.items ?? [] : recordings}
      shelf={read ? 'hindiBooks' : 'hindi'}
      name="In Hindi"
      end={read ? <SubjectEnd browsed={browsed} /> : undefined}
      onEnd={read ? browsed.more : undefined}
    >
      <View accessibilityRole="tablist" style={[styles.kinds, styles.languages]}>
        <Chip title="Books" selected={read} onPress={() => setSide('read')} testID="hindi_read" />
        <Chip title="Audiobooks" selected={!read} onPress={() => setSide('listen')} testID="hindi_listen" />
      </View>
    </Grid>
  );
}

const LANGUAGES = [
  { of: COMICS.all, title: 'All' },
  { of: COMICS.hin, title: 'Hindi' },
  { of: COMICS.eng, title: 'English' },
];

/** `top` stands over them on a home, and `above` between that and the free ones. */
export function Comics({ top, above }: { top?: React.ReactNode; above?: React.ReactNode }) {
  const [chosen, setChosen] = useState<string>(COMICS.all);
  const browsed = useSubject('read', chosen);
  return (
    <Grid
      items={browsed.items ?? []}
      shelf="comics"
      wall
      top={top}
      above={above}
      end={<SubjectEnd browsed={browsed} />}
      onEnd={browsed.more}
    >
      <View accessibilityRole="tablist" style={[styles.kinds, styles.languages]}>
        {LANGUAGES.map(({ of, title }) => (
          <Chip key={of} title={title} selected={chosen === of} onPress={() => setChosen(of)} testID="language" />
        ))}
      </View>
    </Grid>
  );
}

function Grid({
  items,
  shelf,
  name = SHELF_NAME[shelf],
  wall = false,
  top,
  above,
  end,
  onEnd,
  children,
}: {
  items: Item[];
  shelf: Collection;
  name?: string;
  /** Every second column starts further down. */
  wall?: boolean;
  /** What stands over it in place of a name and the way back, where it's part of a home. */
  top?: React.ReactNode;
  above?: React.ReactNode;
  end?: React.ReactElement;
  onEnd?: () => void;
  children?: React.ReactNode;
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { width, wide } = useLayout();
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const [room, setRoom] = useState(width);
  const columns = wide ? 4 : 2;
  const across = Math.floor((room - space.l * 2 - GAP * (columns - 1)) / columns);
  const square = shelf === 'radio' || shelf === 'hindi';
  const renderItem = useCallback(
    ({ item, index }: { item: Item; index: number }) =>
      wall ? (
        <View style={[styles.brick, index < columns && index % 2 === 1 && styles.lower]}>
          <WallBook item={item} width={across} />
        </View>
      ) : (
        <View style={styles.cell}>
          <BookCard item={item} width={across} square={square} />
        </View>
      ),
    [across, columns, square, wall],
  );
  return (
    <Screen>
      <View onLayout={e => setRoom(e.nativeEvent.layout.width)} style={styles.flex}>
        <FlashList
          key={columns}
          contentContainerStyle={{ paddingHorizontal: MARGIN, paddingBottom: bottom }}
          data={items}
          keyExtractor={item => item.itemId}
          ListFooterComponent={end}
          ListHeaderComponent={
            <View style={styles.header}>
              <Glow height={420} />
              {top ?? (
                <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
                  <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
                  <Txt accessibilityRole="header" kind="page" style={styles.flex}>
                    {name}
                  </Txt>
                </View>
              )}
              {above}
              {top ? <View style={styles.under} /> : null}
              {children}
            </View>
          }
          masonry={wall}
          numColumns={columns}
          onEndReached={onEnd}
          onEndReachedThreshold={1}
          onScroll={onScroll}
          renderItem={renderItem}
          showsVerticalScrollIndicator={false}
          testID="all_list"
        />
      </View>
      {shade}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // The grid is set in from the edges; what's above it isn't.
  header: { marginHorizontal: -MARGIN, paddingBottom: space.m },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingBottom: space.m },
  under: { height: space.m },
  kinds: { gap: space.s, paddingHorizontal: space.l, paddingBottom: space.s },
  // The piles rise above their covers.
  languages: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: space.s },
  cell: { paddingHorizontal: GAP / 2, paddingBottom: space.m },
  brick: { paddingHorizontal: GAP / 2 },
  lower: { paddingTop: STAGGER },
});
