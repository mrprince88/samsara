import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useMemo, useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { coversOf, subjects } from '../data/chosen';
import { clearPastSearches, forgetSearch, usePastSearches } from '../data/library';
import type { Item } from '../data/types';
import type { Nav } from '../nav/types';
import { runSearch } from '../state/search';
import { useOwnShelf } from '../state/week';
import { radius, space, useColors, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { Chip, Icon, Txt } from '../ui/base';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { Press } from '../ui/motion';
import { useClockShade } from '../ui/screen';
import { SearchTop } from '../ui/SearchTop';

type Picture = Pick<Item, 'itemId' | 'coverArt' | 'title' | 'creator' | 'mediaType'>;

interface Tile {
  name: string;
  pictures: readonly Picture[];
  open: () => void;
}

/** Two of the articles' subjects stand for all of them. */
const ARTICLES = (['Culture', 'Science'] as const).map(subject => ({
  itemId: subject,
  coverArt: subjectLook(subject).cover,
  title: subject,
  creator: null,
  mediaType: 'texts',
}));

const GAP = 11;
/** Further than the tiles reach. All of them are built before anyone scrolls. */
const ALL_OF_IT = 2000;

/** Before anything is typed: what was looked for last, and everything there is to wander into. */
export function Start({ close }: { close: ReactElement }) {
  const navigation = useNavigation<Nav>();
  const bottom = useDockSpace();
  const { width, wide } = useLayout();
  const { shade, onScroll } = useClockShade('start');
  const [room, setRoom] = useState(width);
  const columns = wide ? 4 : 2;
  const across = Math.floor((room - space.l * 2 - GAP * (columns - 1)) / columns);
  const comics = useOwnShelf('comics');
  const inHindi = useOwnShelf('hindiBooks');
  const radio = useOwnShelf('radio');
  const kinds = useMemo(() => {
    const names = subjects();
    const covers = coversOf(names, 'read', 2);
    return names.map((name, i): Tile => ({ name, pictures: covers[i], open: () => runSearch(name, 'subject') }));
  }, []);
  const tiles: Tile[] = [
    { name: 'Comics', pictures: comics, open: () => navigation.navigate('All', { shelf: 'comics' }) },
    {
      name: 'In Hindi',
      pictures: inHindi,
      open: () => navigation.navigate('All', { shelf: 'hindiBooks', sides: true }),
    },
    { name: 'Radio shows', pictures: radio, open: () => navigation.navigate('All', { shelf: 'radio' }) },
    {
      name: 'Articles',
      pictures: ARTICLES,
      open: () => navigation.navigate('Tabs', { screen: 'ArticlesTab', params: { screen: 'Articles' } }),
    },
    ...kinds,
  ];
  return (
    <View onLayout={e => setRoom(e.nativeEvent.layout.width)} style={styles.flex}>
      <FlashList
        key={columns}
        contentContainerStyle={{ paddingHorizontal: space.l - GAP / 2, paddingBottom: bottom }}
        data={tiles}
        keyboardShouldPersistTaps="handled"
        keyExtractor={tile => tile.name}
        ListHeaderComponent={
          <View style={styles.header}>
            <SearchTop close={close}>
              <Txt accessibilityRole="header" kind="page">
                Search
              </Txt>
            </SearchTop>
            <Before />
          </View>
        }
        numColumns={columns}
        drawDistance={ALL_OF_IT}
        onScroll={onScroll}
        renderItem={({ item }) => (
          <View style={styles.cell}>
            <TileView tile={item} width={across} />
          </View>
        )}
        showsVerticalScrollIndicator={false}
        testID="search_tiles"
      />
      {shade}
    </View>
  );
}

/** What was looked for before. Without anything there, only a little room. */
function Before() {
  const colors = useColors();
  const recents = usePastSearches();
  if (recents.length === 0) return <View style={styles.noRecents} />;
  return (
    <ScrollView
      contentContainerStyle={styles.recents}
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
    >
      {recents.map(({ term, filters }) => (
        <Press
          key={term}
          accessibilityActions={[{ name: 'delete', label: 'Forget' }]}
          accessibilityHint="Hold to forget it"
          accessibilityLabel={`${term}, searched before`}
          accessibilityRole="button"
          hitSlop={4}
          onAccessibilityAction={() => forgetSearch(term)}
          onLongPress={() => forgetSearch(term)}
          onPress={() => runSearch(term, filters.length === 1 ? filters[0] : 'any')}
          style={[styles.recent, { backgroundColor: colors.raised }]}
          testID="past_search"
        >
          <Icon name="clock" size={17} color={colors.muted} />
          <Txt kind="label" numberOfLines={1} style={styles.recentTerm}>
            {term}
          </Txt>
        </Press>
      ))}
      <Chip title="Clear all" onPress={clearPastSearches} testID="forget_searches" />
    </ScrollView>
  );
}

const HEIGHT = 104;
/** The words may grow this far before they'd reach the covers. */
const LARGEST = 1.3;
/** From this width on, a tile has room for its covers at their full size. */
const ROOMY = 168;
const NAME = 108;
const TILTS = [
  { right: 21, bottom: -19, turn: '4deg' },
  { right: -6, bottom: -22, turn: '14deg' },
] as const;

const TileView = memo(function TileView({ tile, width }: { tile: Tile; width: number }) {
  const colors = useColors();
  const { fontScale } = useLayout();
  const larger = Math.min(Math.max(1, fontScale), LARGEST);
  // On a small phone the covers make room for the longest names.
  const small = Math.min(1, width / ROOMY);
  return (
    <Press
      accessibilityLabel={tile.name}
      accessibilityRole="button"
      onPress={tile.open}
      // Tilted, rounded covers in a rounded box take long to draw. Drawn once, a tile only has to be moved.
      renderToHardwareTextureAndroid
      shrink={0.97}
      style={[
        styles.tile,
        {
          width,
          height: Math.round(HEIGHT * larger),
          backgroundColor: colors.dark ? '#FFFFFF14' : '#0000000D',
        },
      ]}
      testID={`tile_${tile.name}`}
    >
      {tile.pictures.slice(0, TILTS.length).map((item, i) => {
        const { right, bottom, turn } = TILTS[i];
        const square = item.mediaType === 'audio';
        return (
          <View key={item.itemId} style={[styles.picture, { right, bottom, transform: [{ rotate: turn }] }]}>
            <Cover
              uri={item.coverArt}
              title={item.title}
              creator={item.creator}
              width={Math.round((square ? 66 : 58) * small)}
              height={Math.round((square ? 66 : 84) * small)}
              mediaType={item.mediaType}
              round={9}
            />
          </View>
        );
      })}
      <Txt
        kind="title"
        maxFontSizeMultiplier={LARGEST}
        numberOfLines={2}
        style={[styles.name, { width: Math.min(width - 2 * space.gutter, NAME * larger) }]}
      >
        {tile.name}
      </Txt>
    </Press>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // The tiles are set in from the edges; what's above them isn't.
  header: { marginHorizontal: GAP / 2 - space.l },
  noRecents: { height: space.gutter },
  recents: { gap: space.s, paddingHorizontal: space.l, paddingVertical: space.gutter },
  recent: {
    minHeight: 40,
    maxWidth: 240,
    paddingLeft: space.m,
    paddingRight: 15,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  recentTerm: { flexShrink: 1, fontWeight: '500' },
  cell: { paddingHorizontal: GAP / 2, paddingBottom: GAP },
  tile: { borderRadius: radius.l, overflow: 'hidden' },
  picture: { position: 'absolute' },
  // Between a word and the covers there's always a little of the tile.
  name: { position: 'absolute', left: space.gutter, top: 14, fontSize: 18, lineHeight: 22 },
});
