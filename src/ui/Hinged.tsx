import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { create } from 'zustand';
import { isStill } from './motion';

/** The book whose cover is open, from the moment Read is pressed until its page is back in view. */
const useOpened = create<{ itemId: string | null }>(() => ({ itemId: null }));

/** Late enough for the cover to be seen opening, and early enough that nobody waits for it. */
const HEAD_START = 210;

/** Opens a book's cover, and goes to its pages while it's still swinging. */
export function openCover(itemId: string, go: () => void) {
  if (isStill()) return go();
  useOpened.setState({ itemId });
  setTimeout(go, HEAD_START);
}

const PAPER = '#F4EFE4';
const INK = '#2B241C2E';
/** How wide the lines on the first page are, for a paragraph and a bit. */
const LINES = [0.42, 0, 1, 0.96, 1, 0.9, 1, 0.64, 0, 1, 0.94, 1, 0.55];

/** A cover that turns on its spine, with a page under it. */
export function Hinged({
  itemId,
  width,
  height,
  round,
  children,
}: {
  itemId: string;
  width: number;
  height: number;
  round: number;
  children: ReactNode;
}) {
  const open = useOpened(s => s.itemId === itemId);
  const turn = useRef(new Animated.Value(0)).current;
  const [ajar, setAjar] = useState(false);
  if (open && !ajar) setAjar(true);

  useFocusEffect(
    useCallback(() => {
      // Back from the pages: wait for them to slide away, then shut the book.
      const timer = setTimeout(() => {
        if (useOpened.getState().itemId === itemId) useOpened.setState({ itemId: null });
      }, 180);
      return () => clearTimeout(timer);
    }, [itemId]),
  );

  useEffect(() => {
    if (!ajar) return;
    const swing = Animated.timing(turn, {
      toValue: open ? 1 : 0,
      duration: open ? 420 : 520,
      easing: open ? Easing.in(Easing.quad) : Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    swing.start(({ finished }) => finished && !open && setAjar(false));
    return () => swing.stop();
  }, [ajar, open, turn]);

  return (
    <View>
      {ajar ? (
        <View
          style={[styles.page, { width: width - 2, height: height - 2, borderRadius: round, padding: width * 0.13 }]}
        >
          {LINES.map((part, i) => (
            <View key={i} style={[styles.line, { width: `${part * 100}%` }]} />
          ))}
        </View>
      ) : null}
      <Animated.View
        style={{
          transform: [
            { perspective: 1100 },
            { translateX: -width / 2 },
            { rotateY: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-98deg'] }) },
            { translateX: width / 2 },
          ],
          backfaceVisibility: 'hidden',
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    position: 'absolute',
    left: 1,
    top: 1,
    backgroundColor: PAPER,
    justifyContent: 'space-evenly',
    overflow: 'hidden',
  },
  line: { height: 3, borderRadius: 2, backgroundColor: INK },
});
