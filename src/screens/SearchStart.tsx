import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useMemo, useState, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import { coversOf, subjects } from '../data/chosen';
import { KIND, pictureFor } from '../data/entryLook';
import { useFaces, type EntryKind, type Face } from '../data/lists';
import type { Item } from '../data/types';
import type { HomePart, Nav } from '../nav/types';
import type { Pressed } from '../state/flight';
import { useHasLists } from '../state/lists';
import { useOwnShelf } from '../state/week';
import { radius, space, useColors, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { Txt } from '../ui/base';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { growSearch } from '../ui/FoundHead';
import { growPart } from '../ui/HomeHead';
import { growNamed } from '../ui/NamedPage';
import { Opener } from '../ui/Opener';
import { useClockShade } from '../ui/screen';
import { SearchTop } from '../ui/SearchTop';
import { IN_HINDI } from './All';

type Picture = Pick<Item, 'itemId' | 'coverArt' | 'title' | 'creator' | 'mediaType'> & { wide?: boolean };

interface Tile {
  name: string;
  pictures: readonly Picture[];
  open: (card: Pressed) => void;
}

/** Two of the articles' subjects stand for all of them. */
const ARTICLES = (['Culture', 'Science'] as const).map(subject => ({
  itemId: subject,
  coverArt: subjectLook(subject).cover,
  title: subject,
  creator: null,
  mediaType: 'texts',
}));

/** What's on the curated lists, as if it were a book. A podcast has a square picture, as recordings do. */
const pictureOf = (face: Face): Picture => ({
  itemId: face.id,
  coverArt: pictureFor(face) ?? '',
  title: face.title,
  creator: face.creator,
  mediaType: face.kind === 'podcast' ? 'audio' : 'texts',
  wide: KIND[face.kind].shape < 1,
});

/** A tile, or the name over those that follow. */
type Row = Tile | string;

const GAP = 11;
/** Further than the tiles reach. All of them are built before anyone scrolls. */
const ALL_OF_IT = 2000;

/** Before anything is typed: everything there is to wander into. */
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
  const recordings = useMemo(() => coversOf(subjects().slice(0, 1), 'listen', 2)[0], []);
  const faces = useFaces();
  const hasLists = useHasLists();
  const kinds = useMemo(() => {
    const names = subjects();
    const covers = coversOf(names, 'read', 2);
    return names.map(
      (name, i): Tile => ({ name, pictures: covers[i], open: card => growSearch(name, 'subject', card) }),
    );
  }, []);
  const part = (name: HomePart, pictures: readonly Picture[]): Tile => ({
    name,
    pictures,
    open: card => growPart(name, card),
  });
  const curated = (kind: EntryKind) => (faces[kind] ?? []).map(pictureOf);
  const rows: Row[] = [
    part('Comics', comics),
    part('Articles', ARTICLES),
    ...(hasLists ? [part('Audiobooks', recordings)] : []),
    part('Radio', radio),
    ...(hasLists
      ? [
          part('Podcasts', curated('podcast')),
          part('Films', curated('film')),
          part('Shows', curated('tv')),
          part('Documentaries', curated('doc')),
          part('Talks', curated('talk')),
        ]
      : []),
    {
      name: IN_HINDI,
      pictures: inHindi,
      open: card =>
        growNamed(IN_HINDI, IN_HINDI, card, () => navigation.navigate('All', { shelf: 'hindiBooks', sides: true })),
    },
    'Books by kind',
    ...kinds,
  ];
  return (
    <View onLayout={e => setRoom(e.nativeEvent.layout.width)} style={styles.flex}>
      <FlashList
        key={columns}
        contentContainerStyle={{ paddingHorizontal: space.l - GAP / 2, paddingBottom: bottom }}
        data={rows}
        getItemType={row => (typeof row === 'string' ? 'name' : 'tile')}
        keyboardShouldPersistTaps="handled"
        keyExtractor={row => (typeof row === 'string' ? row : row.name)}
        ListHeaderComponent={
          <View style={styles.header}>
            <SearchTop close={close}>
              <Txt accessibilityRole="header" kind="page">
                Search
              </Txt>
            </SearchTop>
          </View>
        }
        numColumns={columns}
        drawDistance={ALL_OF_IT}
        onScroll={onScroll}
        overrideItemLayout={(layout, row) => {
          layout.span = typeof row === 'string' ? columns : 1;
        }}
        renderItem={({ item }) =>
          typeof item === 'string' ? (
            <Txt accessibilityRole="header" kind="title" style={styles.group}>
              {item}
            </Txt>
          ) : (
            <View style={styles.cell}>
              <TileView tile={item} width={across} />
            </View>
          )
        }
        showsVerticalScrollIndicator={false}
        testID="search_tiles"
      />
      {shade}
    </View>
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
  const oneWord = !tile.name.includes(' ');
  const larger = Math.min(Math.max(1, fontScale), LARGEST);
  // On a small phone the covers make room for the longest names.
  const small = Math.min(1, width / ROOMY);
  return (
    <Opener
      accessibilityLabel={tile.name}
      ground={colors.dark ? '#FFFFFF14' : '#0000000D'}
      inside={[styles.tile, { width, height: Math.round(HEIGHT * larger) }]}
      onOpen={tile.open}
      // Tilted, rounded covers in a rounded box take long to draw. Drawn once, a tile only has to be moved.
      renderToHardwareTextureAndroid
      round={radius.l}
      shrink={0.97}
      testID={`tile_${tile.name}`}
    >
      {tile.pictures.slice(0, TILTS.length).map((item, i) => {
        const { right, bottom, turn } = TILTS[i];
        const [across, down] = item.wide ? [108, 61] : item.mediaType === 'audio' ? [66, 66] : [58, 84];
        return (
          <View
            key={item.itemId}
            style={[styles.picture, { right, bottom: item.wide ? bottom + 12 : bottom, transform: [{ rotate: turn }] }]}
          >
            <Cover
              uri={item.coverArt}
              title={item.title}
              creator={item.creator}
              width={Math.round(across * small)}
              height={Math.round(down * small)}
              mediaType={item.mediaType}
              round={9}
            />
          </View>
        );
      })}
      <Txt
        // One long word goes over the covers, and is never broken.
        adjustsFontSizeToFit={oneWord}
        kind="title"
        maxFontSizeMultiplier={LARGEST}
        numberOfLines={oneWord ? 1 : 2}
        style={[styles.name, { width: Math.min(width - 2 * space.gutter, oneWord ? width : NAME * larger) }]}
      >
        {tile.name}
      </Txt>
    </Opener>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // The tiles are set in from the edges; what's above them isn't.
  header: { marginHorizontal: GAP / 2 - space.l, paddingBottom: space.gutter },
  cell: { paddingHorizontal: GAP / 2, paddingBottom: GAP },
  group: { paddingHorizontal: GAP / 2, paddingTop: 14, paddingBottom: space.m },
  tile: { overflow: 'hidden' },
  picture: { position: 'absolute' },
  // Between a word and the covers there's always a little of the tile.
  name: { position: 'absolute', left: space.gutter, top: 14, fontSize: 18, lineHeight: 22 },
});
