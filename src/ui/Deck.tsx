import React, { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import type { Item } from '../data/types';
import { radius, space, useColors, useLayout } from '../theme';
import { Txt } from './base';
import { bookLabel } from './book';
import { Cover } from './Cover';
import { openBook } from './flight';
import { useFront } from './Lights';

/** How far a finger goes to deal the next card, which is also how wide a card is. */
export const deckStep = (width: number) => Math.round(Math.min(width * 0.525, 280));

/** A hand of books: the front one whole, the next two waiting behind it. A swipe deals the front one away. */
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
  // Shrunk to two lines, a title would be no larger for someone who set their text large.
  const threeLines = fontScale > 1.5 && !wide;
  const colors = useColors();
  const across = deckStep(width);
  const height = Math.round(across * 1.46);
  const room = Math.min(width, across + 260);
  const pager = useRef<ScrollViewInstance>(null);
  const front = useFront(x, across, items.length, onFront);
  const covers = useRef<{ current: ViewInstance | null }[]>([]);
  // What shows of the cards behind, whatever the width of the screen.
  const peek = Math.min(room - space.l * 2 - across, 130);

  return (
    <View style={wide && styles.beside}>
      <View style={{ height: height + 34, width: room }}>
        {items.map((item, i) => {
          covers.current[i] ??= { current: null };
          const range = [-3, -2, -1, 0, 1].map(d => (i + d) * across);
          const along = <T extends number | string>(outputRange: T[]) =>
            x.interpolate({ inputRange: range, outputRange: outputRange as number[], extrapolate: 'clamp' });
          return (
            <Animated.View
              key={item.itemId}
              pointerEvents="none"
              style={[
                styles.card,
                {
                  zIndex: items.length - i,
                  opacity: along([0, 1, 1, 1, 1]),
                  transform: [
                    {
                      translateX: along([
                        peek + across * 0.12,
                        peek + across * 0.12,
                        peek * 0.55 + across * 0.06,
                        0,
                        -across - 90,
                      ]),
                    },
                    { scale: along([0.72, 0.76, 0.88, 1, 1]) },
                    { rotate: along(['8deg', '6deg', '3deg', '0deg', '-13deg']) },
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
                style={[styles.shade, { backgroundColor: colors.background, opacity: along([0.7, 0.6, 0.34, 0, 0]) }]}
              />
            </Animated.View>
          );
        })}
        <Animated.ScrollView
          ref={pager}
          contentContainerStyle={{ width: (items.length - 1) * across + room }}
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
              style={{ width: i === 0 ? across + space.l : across }}
              testID="deck_card"
            />
          ))}
        </Animated.ScrollView>
      </View>
      <View importantForAccessibility="no-hide-descendants" pointerEvents="none" style={wide ? styles.words : null}>
        <View style={{ height: (wide ? 150 : threeLines ? 108 : 100) * Math.max(1, fontScale) }}>
          {items.map((item, i) => (
            <Animated.View
              key={item.itemId}
              style={[
                styles.names,
                wide && styles.namesWide,
                {
                  opacity: x.interpolate({
                    inputRange: [(i - 0.6) * across, i * across, (i + 0.6) * across],
                    outputRange: [0, 1, 0],
                    extrapolate: 'clamp',
                  }),
                  transform: [
                    {
                      translateX: x.interpolate({
                        inputRange: [(i - 1) * across, i * across, (i + 1) * across],
                        outputRange: [70, 0, -70],
                        extrapolate: 'clamp',
                      }),
                    },
                  ],
                },
              ]}
            >
              <Txt
                kind="display"
                adjustsFontSizeToFit
                minimumFontScale={0.68}
                numberOfLines={threeLines ? 3 : 2}
                style={wide ? styles.large : threeLines && styles.lower}
              >
                {item.title}
              </Txt>
              <View style={styles.under}>
                <Txt kind="label" tone="muted" numberOfLines={1} style={styles.author}>
                  {item.creator}
                </Txt>
                <Txt kind="label" tone="muted">
                  {i + 1} of {items.length}
                </Txt>
              </View>
            </Animated.View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: space.l, top: 6 },
  shade: { ...StyleSheet.absoluteFill, borderRadius: radius.m },
  // Over every card, or the cards would take the swipes.
  pager: { ...StyleSheet.absoluteFill, zIndex: 100 },
  // On a wide screen the title stands beside the books and not under them.
  beside: { flexDirection: 'row', alignItems: 'center' },
  words: { flex: 1, maxWidth: 560 },
  namesWide: { bottom: space.s, justifyContent: 'flex-end' },
  large: { fontSize: 44, lineHeight: 54 },
  lower: { fontSize: 23, lineHeight: 27 },
  names: { position: 'absolute', left: space.l, right: space.l, top: 0 },
  under: { flexDirection: 'row', gap: space.m, marginTop: 5 },
  author: { flex: 1 },
});
