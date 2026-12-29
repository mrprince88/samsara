import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import type { Item } from '../data/types';
import LiftedView from '../native/LiftedViewNativeComponent';
import { radius, space, useColors, useLayout } from '../theme';
import { bookLabel } from './book';
import { Cover } from './Cover';
import { openBook } from './flight';
import { FrontWords } from './FrontWords';
import { useFront } from './Lights';

/** How far a finger goes to deal the next card, which is also how wide a card is. */
export const deckStep = (width: number) => Math.round(Math.min(width * 0.525, 280));

const Card = Animated.createAnimatedComponent(LiftedView);

/** How many swipes a book is past the front: less than none while it's still to come. */
const PLACES = [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3];

/** What holds in every place, from what holds at the front and further and further out on the right. */
const mirrored = (right: readonly number[], left: 1 | -1 = 1) => [
  ...right.slice(1).reverse(),
  ...right.map(value => value * left),
];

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
  const { width, wide, fontScale } = useLayout();
  // On two lines, hardly any title would fit for someone who set their text large.
  const threeLines = fontScale > 1.5 && !wide;
  const colors = useColors();
  const across = deckStep(width);
  const height = Math.round(across * 1.46);
  const room = Math.min(width, across + 260);
  const pager = useRef<ScrollViewInstance>(null);
  const front = useFront(x, across, items.length, onFront);
  const covers = useRef<{ current: ViewInstance | null }[]>([]);
  // What's on either side of the front one, and how far out the two behind it are: smaller, so further than they look.
  const side = (room - across) / 2;
  const peek = Math.min(side - space.m, 90);
  const near = peek * 0.56 + across * 0.06;
  const far = peek + across * 0.12;

  return (
    <View style={wide && styles.beside}>
      <View style={{ height: height + 34, width: room }}>
        {items.map((item, i) => {
          covers.current[i] ??= { current: null };
          const range = PLACES.map(place => (i + place) * across);
          const along = <T extends number | string>(outputRange: T[]) =>
            x.interpolate({ inputRange: range, outputRange: outputRange as number[], extrapolate: 'clamp' });
          return (
            <Card
              key={item.itemId}
              pointerEvents="none"
              style={[
                styles.card,
                {
                  left: side,
                  opacity: along(mirrored([1, 1, 1, 1, 0])),
                  // The higher ones lie on top. The two in front change places halfway, when they're next to each other.
                  elevation: along(mirrored([9, 8, 7, 5, 3])),
                  transform: [
                    { translateX: along(mirrored([0, across / 2, near, far, far], -1)) },
                    { scale: along(mirrored([1, 0.95, 0.88, 0.76, 0.7])) },
                    { rotate: along(mirrored([0, 1.5, 3, 6, 8], -1).map(degrees => `${degrees}deg`)) },
                  ],
                },
              ]}
            >
              <Cover
                box={covers.current[i]}
                uri={item.coverArt}
                width={across}
                height={height}
                mediaType={item.mediaType}
                title={item.title}
                creator={item.creator}
                round={radius.m}
                shadow
              />
              <Animated.View
                style={[
                  styles.shade,
                  { backgroundColor: colors.background, opacity: along(mirrored([0, 0.1, 0.34, 0.6, 0.7])) },
                ]}
              />
            </Card>
          );
        })}
        <Animated.ScrollView
          ref={pager}
          contentContainerStyle={{ paddingHorizontal: side }}
          decelerationRate="fast"
          disableIntervalMomentum
          horizontal
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
          scrollEventThrottle={16}
          showsHorizontalScrollIndicator={false}
          snapToInterval={across}
          style={styles.pager}
        >
          {items.map((item, i) => (
            <Pressable
              key={item.itemId}
              accessibilityLabel={`${bookLabel(item)}, ${i + 1} of ${items.length}`}
              accessibilityRole="button"
              onPress={() => {
                // A card that's still behind comes to the front first.
                if (i === front.current) openBook(item, covers.current[i]);
                else pager.current?.scrollTo({ x: i * across });
              }}
              style={{ width: across }}
              testID="deck_card"
            />
          ))}
        </Animated.ScrollView>
      </View>
      <FrontWords
        centered={!wide}
        items={items}
        lines={threeLines ? 3 : 2}
        note={item => item.creator}
        step={across}
        style={wide ? styles.wordsWide : styles.words}
        title={wide ? styles.large : threeLines ? styles.lower : styles.title}
        x={x}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 6 },
  shade: { ...StyleSheet.absoluteFill, borderRadius: radius.m },
  // Over every card, or the cards would take the swipes.
  pager: { ...StyleSheet.absoluteFill, elevation: 10 },
  // On a wide screen the title stands beside the books and not under them.
  beside: { flexDirection: 'row', alignItems: 'center' },
  words: { marginHorizontal: space.l },
  wordsWide: { flex: 1, maxWidth: 560, marginHorizontal: space.l },
  title: { fontSize: 30, lineHeight: 36 },
  large: { fontSize: 44, lineHeight: 54 },
  lower: { fontSize: 23, lineHeight: 27 },
});
