import { useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Dimensions, StyleSheet, useWindowDimensions, View } from 'react-native';
import { blank, opened, showPage, shutPages, swingOpen, useOpening, type OpenBook } from '../state/opening';
import { Cover } from './Cover';
import { cover, uncover, useLeaving } from './leaving';
import { glideTo, isStill, OPENS, SHUTS } from './motion';
import { between, comesBy, during } from './place';
import { usePaper } from './reading';
import { Window } from './Window';

/** How wide the lines on the empty page are, for a paragraph and a bit. */
const LINES = [0.42, 0, 1, 0.96, 1, 0.9, 1, 0.64, 0, 1, 0.94, 1, 0.55];
/** Its corners: those of a small cover are less round. */
const roundOf = ({ from }: OpenBook) => Math.max(6, Math.min(10, from.width * 0.06));
/** Shut, there's only the cover. Its pages would show around it as a dark edge. */
const ajar = during(opened, 0, 0.08, 0, 1);
const START = 'top left';
const NO_CORNERS = { top: [0, 0], foot: [0, 0] } as const;

/** The cover that swings open over everything, with an empty page under it that fills the screen. */
export function OpeningHost() {
  const { book, moving } = useOpening();
  return book && moving ? <Swinging book={book} /> : null;
}

function Swinging({ book }: { book: OpenBook }) {
  const { width, height } = Dimensions.get('screen');
  const paper = usePaper();
  const { from, uri, title, creator } = book;
  useEffect(swingOpen, []);
  if (book.plain)
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Window way={opened} from={from} to={{ x: 0, y: 0, width, height }} corners={NO_CORNERS}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paper.color, opacity: blank }]} />
        </Window>
      </View>
    );
  const round = roundOf(book);
  const size = { width: from.width, height: from.height };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.book,
          size,
          {
            transformOrigin: START,
            transform: [
              { translateX: between(opened, from.x, 0) },
              { translateY: between(opened, from.y, 0) },
              { scaleX: between(opened, 1, width / from.width) },
              { scaleY: between(opened, 1, height / from.height) },
            ],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.page,
            {
              backgroundColor: paper.color,
              borderRadius: between(opened, round, 0),
              opacity: Animated.multiply(blank, ajar),
              padding: from.width * 0.13,
            },
          ]}
        >
          {LINES.map((part, i) => (
            <Animated.View
              key={i}
              style={[
                styles.line,
                {
                  width: `${part * 100}%`,
                  backgroundColor: paper.ink,
                  opacity: during(opened, 0.1, 0.45, 0.16, 0),
                },
              ]}
            />
          ))}
        </Animated.View>
        <Animated.View
          style={[
            styles.cover,
            {
              transform: [
                { perspective: 1100 },
                { translateX: -from.width / 2 },
                {
                  rotateY: opened.interpolate({
                    inputRange: [0, 0.62],
                    outputRange: ['0deg', '-98deg'],
                    extrapolate: 'clamp',
                  }),
                },
                { translateX: from.width / 2 },
              ],
            },
          ]}
        >
          <Cover uri={uri} title={title} creator={creator} {...size} round={round} instant />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** What's read in: it lies on the page of the book that was opened, and shrinks back into its cover. */
export function Pages({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const { key } = useRoute();
  const book = useOpening(s => s.book);
  // Without a cover to open it just comes, and goes.
  const shown = useRef(new Animated.Value(isStill() ? 1 : 0)).current;
  useEffect(() => {
    if (useOpening.getState().book) {
      shown.setValue(1);
      showPage(() => cover(key));
    } else glideTo(shown, 1, OPENS, () => cover(key));
    return () => uncover(key);
  }, [key, shown]);
  useLeaving((then, back) => {
    uncover(key);
    if (back && useOpening.getState().book) shutPages(then);
    else {
      useOpening.setState({ book: null, moving: false });
      glideTo(shown, 0, SHUTS, then);
    }
  });
  const paper = usePaper();
  const from = book?.from;
  // What it's in stays the same for as long as it's open, or the pages would be made anew.
  const [isPlain] = useState(() => useOpening.getState().book?.plain === true);
  const [last, setLast] = useState(from);
  if (from && from !== last) setLast(from);
  if (isPlain && last)
    return (
      <Animated.View style={[styles.flex, { opacity: during(opened, 0, 0.1, 0, 1) }]}>
        <Window way={opened} from={last} to={{ x: 0, y: 0, width, height }} corners={NO_CORNERS}>
          {children}
          {/* Nothing of a page is to be seen on a line of something. */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: paper.color, opacity: during(opened, 0.1, 0.7, 1, 0) }]}
          />
        </Window>
      </Animated.View>
    );
  return (
    <Animated.View
      style={[
        styles.flex,
        book && from
          ? {
              opacity: ajar,
              overflow: 'hidden',
              borderRadius: between(opened, roundOf(book) * (width / from.width), 0),
              transformOrigin: START,
              transform: [
                { translateX: between(opened, from.x, 0) },
                { translateY: between(opened, from.y, 0) },
                { scaleX: between(opened, from.width / width, 1) },
                { scaleY: between(opened, from.height / height, 1) },
              ],
            }
          : comesBy(shown),
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  book: { position: 'absolute', left: 0, top: 0 },
  page: { ...StyleSheet.absoluteFill, justifyContent: 'space-evenly', overflow: 'hidden' },
  line: { height: 3, borderRadius: 2 },
  cover: { ...StyleSheet.absoluteFill, backfaceVisibility: 'hidden' },
});
