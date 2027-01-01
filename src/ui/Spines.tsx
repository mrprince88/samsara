import { FlashList } from '@shopify/flash-list';
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { entryLabel, tallness, thickness } from '../data/entryLook';
import type { Placed } from '../data/lists';
import { openEntry } from '../nav/actions';
import { radius, space, useColors, useLayout } from '../theme';
import { inkOn, spineOf } from '../theme/colors';
import { Icon, Txt } from './base';
import { Press } from './motion';

/** The tallest book, and how much shorter the shortest is. */
const TALL = 214;
const SHORTER = 34;
const BOARD = 13;

/** Light falls on a spine from the left, and it's round. */
const ROUND = {
  backgroundImage: 'linear-gradient(90deg, #00000052 0%, #FFFFFF2E 14%, #FFFFFF14 38%, #00000000 62%, #00000052 100%)',
};

/** The books of a section, standing on a board as they would at home: thick ones are thick. */
export function SpineShelf({ entries }: { entries: readonly Placed[] }) {
  const { dark } = useColors();
  const { fontScale } = useLayout();
  const larger = Math.min(Math.max(1, fontScale), LARGEST);
  const height = Math.round(TALL * larger);
  return (
    <View>
      <FlashList
        contentContainerStyle={styles.row}
        data={entries}
        horizontal
        keyExtractor={entry => entry.id}
        renderItem={({ item }) => <Spine entry={item} larger={larger} tallest={height} />}
        showsHorizontalScrollIndicator={false}
        style={{ height }}
        testID="spines"
      />
      <View style={[styles.board, dark ? styles.darkBoard : styles.lightBoard]} />
    </View>
  );
}

const LARGEST = 1.3;
/** For a cover nobody has looked at yet. */
const NO_COLOUR = '#5B5560';

const Spine = memo(function Spine({ entry, larger, tallest }: { entry: Placed; larger: number; tallest: number }) {
  const { id, title, pages, colour, mark, free, aloud } = entry;
  const height = Math.round(tallest - SHORTER * (1 - tallness(id)) * larger);
  const ground = spineOf(colour ?? NO_COLOUR);
  // What comes after a colon is for the title page.
  const name = title.split(/: | — /)[0];
  const ink = inkOn(ground);
  const icon = mark === 'next' ? 'bookmark_filled' : free ? 'book' : aloud ? 'audio' : null;
  const along = height - 26 - (icon ? 24 : 0);
  // A long name goes on two lines, and a thin book with one is a little less thin.
  const lines = name.length * 8.2 * larger > along ? 2 : 1;
  const width = Math.round((lines === 2 ? 52 : 40) * larger + 22 * thickness(pages));
  return (
    <View style={[styles.stand, { height: tallest }]}>
      <Press
        accessibilityLabel={entryLabel(entry)}
        accessibilityRole="button"
        onPress={() => openEntry(entry)}
        shrink={0.96}
        style={[
          styles.spine,
          { width, height, backgroundColor: ground },
          (mark === 'done' || mark === 'no') && styles.off,
        ]}
        testID="spine"
      >
        <View style={[StyleSheet.absoluteFill, ROUND]} />
        <View
          style={[
            styles.lying,
            { width: along, height: width, left: (width - along) / 2, top: 14 + (along - width) / 2 },
          ]}
        >
          <Txt kind="item" maxFontSizeMultiplier={LARGEST} numberOfLines={lines} style={[styles.name, { color: ink }]}>
            {name}
          </Txt>
        </View>
        {icon ? (
          <View style={styles.icon}>
            <Icon name={icon} size={17} color={ink} />
          </View>
        ) : null}
      </Press>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { paddingHorizontal: space.l },
  stand: { justifyContent: 'flex-end', paddingRight: 3 },
  spine: { borderTopLeftRadius: radius.s, borderTopRightRadius: radius.s, overflow: 'hidden' },
  off: { opacity: 0.32 },
  // Laid on its side first, and then turned, so that it has the length of the spine for its words.
  lying: { position: 'absolute', justifyContent: 'center', transform: [{ rotate: '90deg' }] },
  name: { fontSize: 14, lineHeight: 17 },
  icon: { position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' },
  board: { height: BOARD },
  darkBoard: {
    backgroundImage: 'linear-gradient(180deg, #7A5543 0%, #5A3D30 30%, #432D23 100%)',
    boxShadow: '0px 8px 18px #00000066',
  },
  lightBoard: {
    backgroundImage: 'linear-gradient(180deg, #C79A7C 0%, #A97C60 30%, #93694F 100%)',
    boxShadow: '0px 8px 18px #0000002E',
  },
});
