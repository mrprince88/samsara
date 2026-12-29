import React, { useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import type { Item } from '../data/types';
import FanView from '../native/FanNativeComponent';
import GlideView from '../native/GlideNativeComponent';
import { radius, space, useColors, useLayout } from '../theme';
import { bookLabel } from './book';
import { Cover } from './Cover';
import { openBook } from './flight';
import { usePane } from './dock';
import { FrontWords } from './FrontWords';
import { useFront } from './Lights';
import { Touch } from './motion';

/** How far a finger goes from one book to the next, which is also how wide a book is. */
export const deckStep = (width: number) => Math.round(Math.min(width * 0.525, 280));

const Glide = Animated.createAnimatedComponent(GlideView);
const Fan = Animated.createAnimatedComponent(FanView);

/** A hand of books: the front one whole, with the last two behind it on its left and the next two on its right. */
export function Deck({
  items,
  x,
  onFront,
}: {
  items: readonly Item[];
  x: Animated.Value;
  onFront: (index: number) => void;
}) {
  const { width, fontScale } = useLayout();
  const pane = usePane();
  const colors = useColors();
  const across = deckStep(width);
  const height = Math.round(across * 1.46);
  const room = Math.min(pane, across + 260);
  // The title stands beside the books where there's room for its longest word, and under them everywhere else.
  const beside = pane - room > 260;
  const spacious = pane - room > 340;
  // On two lines, hardly any title would fit for someone who set their text large.
  const threeLines = fontScale > 1.5 && !beside;
  const pager = useRef<ScrollViewInstance>(null);
  const front = useFront(x, across, items.length, onFront);
  const covers = useRef<{ current: ViewInstance | null }[]>([]);
  // What's on either side of the front one, and what's to be seen there of the two behind it.
  const side = (room - across) / 2;
  const peek = Math.min(side - space.m, 90);

  return (
    <View style={beside && styles.beside}>
      <Glide
        onGlide={Animated.event([{ nativeEvent: { x } }], { useNativeDriver: true })}
        single
        step={across}
        style={[styles.hand, { height: height + 34, width: room }]}
      >
        <Fan
          far={peek + across * 0.12}
          near={peek * 0.56 + across * 0.06}
          round={radius.m}
          shade={colors.background}
          shadow={colors.dark ? '#000000A6' : '#00000040'}
          style={StyleSheet.absoluteFill}
          turn={x.interpolate({ inputRange: [0, across], outputRange: [0, 1] })}
        >
          {items.map((item, i) => {
            covers.current[i] ??= { current: null };
            return (
              <View key={item.itemId} style={[styles.card, { left: side }]}>
                <Cover
                  box={covers.current[i]}
                  uri={item.coverArt}
                  width={across}
                  height={height}
                  mediaType={item.mediaType}
                  title={item.title}
                  creator={item.creator}
                  round={radius.m}
                />
              </View>
            );
          })}
        </Fan>
        <ScrollView
          ref={pager}
          contentContainerStyle={{ paddingHorizontal: side }}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={StyleSheet.absoluteFill}
        >
          {items.map((item, i) => (
            <Touch
              key={item.itemId}
              accessibilityLabel={`${bookLabel(item)}, ${i + 1} of ${items.length}`}
              accessibilityRole="button"
              onPress={() => {
                // A book that's still behind comes to the front first.
                if (i === front.current) openBook(item, covers.current[i]);
                else pager.current?.scrollTo({ x: i * across, animated: false });
              }}
              style={{ width: across }}
              testID="deck_card"
            />
          ))}
        </ScrollView>
      </Glide>
      <FrontWords
        centered={!beside}
        items={items}
        lines={beside ? 4 : threeLines ? 3 : 2}
        note={item => item.creator}
        step={across}
        style={beside ? styles.wordsBeside : styles.words}
        title={spacious ? styles.large : threeLines ? styles.lower : styles.title}
        x={x}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 6 },
  hand: { alignSelf: 'center' },
  beside: { flexDirection: 'row' },
  words: { marginHorizontal: space.l },
  wordsBeside: { flex: 1, maxWidth: 560, marginHorizontal: space.l, alignSelf: 'center' },
  title: { fontSize: 30, lineHeight: 36 },
  large: { fontSize: 44, lineHeight: 54 },
  lower: { fontSize: 23, lineHeight: 27 },
});
