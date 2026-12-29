import React, { useEffect, useRef, type RefObject } from 'react';
import { Animated, Easing, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { isAudioType } from '../data/mappers';
import type { Item } from '../data/types';
import { openItem } from '../nav/actions';
import { space, useLayout } from '../theme';
import { Cover } from './Cover';
import { isStill } from './motion';

interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Flight {
  item: Item;
  uri: string;
  from: Place;
}

/** The cover on its way from a shelf to its own page. */
const useFlight = create<{ flight: Flight | null; landed: boolean }>(() => ({ flight: null, landed: false }));

/** Its page keeps the place empty until the cover gets there. */
export const useInFlight = (itemId: string) => useFlight(s => s.flight?.item.itemId === itemId && !s.landed);

export const PAGE_BAR = 56;

/** How round its corners are there. Books are cut square, recordings aren't. */
export const pageCorners = (audio: boolean) => (audio ? 28 : 10);

/** Where a cover stands on its own page. The page and the cover flying to it both ask here. */
export function coverPlace(width: number, insets: EdgeInsets, audio: boolean): Place {
  const across = Math.round(audio ? Math.min(width * 0.525, 260) : Math.min(width * 0.5, 240));
  return {
    x: space.l,
    y: insets.top + PAGE_BAR + 10,
    width: across,
    height: audio ? across : Math.round(across * 1.466),
  };
}

/** Opens a book, with the cover that was pressed flying to its place on the page. */
export function openBook(item: Item, cover?: RefObject<ViewInstance | null>, uri = item.coverArt) {
  const from = isStill() ? null : cover?.current?.getBoundingClientRect();
  if (from && from.width > 0) {
    useFlight.setState({
      landed: false,
      flight: {
        item,
        uri,
        from: { x: from.x, y: from.y, width: from.width, height: from.height },
      },
    });
  }
  openItem(item.itemId, item);
}

export function FlightHost() {
  const flight = useFlight(s => s.flight);
  const { wide } = useLayout();
  // Beside a tablet's tabs a page has two halves and no single place to fly to.
  useEffect(() => {
    if (flight && wide) useFlight.setState({ flight: null });
  }, [flight, wide]);
  return flight && !wide ? <Flying key={flight.item.itemId} flight={flight} /> : null;
}

function Flying({ flight }: { flight: Flight }) {
  const { width } = useLayout();
  const insets = useSafeAreaInsets();
  const { from, item, uri } = flight;
  const to = coverPlace(width, insets, isAudioType(item.mediaType));
  const way = useRef(new Animated.Value(0)).current;
  const seen = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const land = Animated.sequence([
      Animated.timing(way, {
        toValue: 1,
        duration: 420,
        easing: Easing.bezier(0.2, 0.9, 0.25, 1),
        useNativeDriver: true,
      }),
      // The page's own cover is under it by now; this one steps aside.
      Animated.timing(seen, { toValue: 0, duration: 160, delay: 60, useNativeDriver: true }),
    ]);
    const landing = setTimeout(() => useFlight.setState({ landed: true }), 420);
    land.start(() => useFlight.setState({ flight: null, landed: false }));
    return () => {
      clearTimeout(landing);
      land.stop();
    };
  }, [way, seen]);

  const between = (a: number, b: number) => way.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.cover,
          { left: to.x, top: to.y, width: to.width, height: to.height, opacity: seen },
          {
            transform: [
              { translateX: between(from.x + from.width / 2 - (to.x + to.width / 2), 0) },
              { translateY: between(from.y + from.height / 2 - (to.y + to.height / 2), 0) },
              { scaleX: between(from.width / to.width, 1) },
              { scaleY: between(from.height / to.height, 1) },
            ],
          },
        ]}
      >
        <Cover
          uri={uri}
          width={to.width}
          height={to.height}
          mediaType={item.mediaType}
          title={item.title}
          creator={item.creator}
          round={pageCorners(isAudioType(item.mediaType))}
          instant
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { position: 'absolute' },
});
