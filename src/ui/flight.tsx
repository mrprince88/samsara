import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { pictureOf, type Article } from '../data/articles';
import { KIND, pictureFor } from '../data/entryLook';
import type { Placed } from '../data/lists';
import { isAudioType } from '../data/mappers';
import type { Item } from '../data/types';
import { openEntry, openItem } from '../nav/actions';
import { flyTo, show, useFlight, type Flight, type Flown } from '../state/flight';
import { radius, space, useColors, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { ARTICLE_BAR, HEAD_ROUND, headPicture, HeadWords } from './ArticleHead';
import { Cover } from './Cover';
import { EASE, OPENS, SHUTS } from './motion';
import { between, during, type Box, type Place } from './place';
import { ArticlePicture } from './SubjectArt';
import { isScreenReaderOn } from './voice';

/**
 * What's pressed goes along to its page: a cover to its place there, and the card of an article grows into the head of
 * it. They go back the same way.
 */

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

/** The same for what's on a curated list. */
export function entryPlace(entry: Pick<Placed, 'kind'>, width: number, insets: EdgeInsets): Place {
  const { shape } = KIND[entry.kind];
  const room = Math.min(width - space.l * 2, 560);
  const across = Math.round(shape < 1 ? room : Math.min(room * (shape === 1 ? 0.5 : 0.56), 250));
  return { x: space.l, y: insets.top + 68, width: across, height: Math.round(across * shape) };
}

export const itemKey = (itemId: string) => `item/${itemId}`;
export const entryKey = (id: string) => `entry/${id}`;
export const articleKey = (id: string) => `article/${id}`;

export const itemFlown = (item: Pick<Item, 'title' | 'creator' | 'mediaType'>, uri: string): Flown => ({
  kind: 'cover',
  uri,
  title: item.title,
  creator: item.creator,
  mediaType: item.mediaType,
  round: pageCorners(isAudioType(item.mediaType)),
});

/** How round the corners of an entry's picture are on its page. */
export const ENTRY_ROUND = radius.m;
export const entryFlown = (entry: Placed): Flown => ({
  kind: 'cover',
  uri: pictureFor(entry),
  title: entry.title,
  creator: entry.creator,
  round: ENTRY_ROUND,
  plainToo: true,
});

/** The window and what's cut off it, for those who open something outside of a component. */
let room: { width: number; insets: EdgeInsets; wide: boolean } | null = null;

/** Opens a book, with the cover that was pressed flying to its place on the page. */
export function openBook(item: Item, cover?: Box, uri = item.coverArt) {
  const go = () => openItem(item.itemId, item);
  if (!cover || !room || room.wide) return go();
  const large = coverPlace(room.width, room.insets, isAudioType(item.mediaType));
  flyTo({ key: itemKey(item.itemId), box: cover }, itemFlown(item, uri), large, go);
}

/** Opens something from a curated list in the same way. An essay has no picture of its own to go along. */
export function showEntry(entry: Placed, cover?: Box) {
  const go = () => openEntry(entry);
  if (!cover || !room || room.wide || entry.kind === 'essay') return go();
  const large = entryPlace(entry, room.width, room.insets);
  flyTo({ key: entryKey(entry.id), box: cover }, entryFlown(entry), large, go);
}

/** Opens an article out of its card. `face` is what's written there, and `picture` where its picture is. */
export function growArticle(
  article: Article | null,
  card: { box: Box; picture?: Box; face: ReactNode },
  go: () => void,
) {
  // The page keeps its words out from under the bar for a screen reader, so they wouldn't land where they stand.
  if (!article || !room || room.wide || isScreenReaderOn()) return go();
  flyTo({ key: articleKey(article.id), ...card }, { kind: 'article', article }, null, go);
}

/** It's under the tabs and the player, as the pages are. */
export function FlightHost() {
  const flight = useFlight(s => s.flight);
  const { wide } = useLayout();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  useLayoutEffect(() => {
    room = { width, insets, wide };
  }, [insets, wide, width]);
  // Beside a tablet's tabs a page has two halves and no single place to fly to.
  useEffect(() => {
    if (!flight || !wide) return;
    show(flight.origin.box, true);
    useFlight.setState({ flight: null });
  }, [flight, wide]);
  if (!flight || wide) return null;
  const { key } = flight.origin;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
    >
      {flight.what.kind === 'cover' ? (
        <FlyingCover key={`${key}${flight.back}`} flight={flight} what={flight.what} />
      ) : (
        <FlyingHead key={`${key}${flight.back}`} flight={flight} article={flight.what.article} />
      )}
    </View>
  );
}

/** From 0, where it was pressed, to 1, its place on the page, or back. It waits until `ready`. */
function useWay(flight: Flight, ready = true) {
  const { back, origin } = flight;
  const way = useRef(new Animated.Value(back ? 1 : 0)).current;
  const latest = useRef(flight);
  useLayoutEffect(() => {
    if (!ready) return;
    const now = latest.current;
    let timer: ReturnType<typeof setTimeout>;
    const duration = back ? SHUTS : OPENS;
    const animation = Animated.timing(way, {
      toValue: back ? 0 : 1,
      duration,
      easing: EASE,
      useNativeDriver: true,
    });
    const frame = requestAnimationFrame(() => {
      animation.start(({ finished }) => {
        if (!finished) return;
        show(now.origin.box, true);
        useFlight.setState({ landed: true });
        // What it stands for is under it by now. It stays until that's certain to have been drawn.
        timer = setTimeout(() => {
          if (useFlight.getState().flight === now) useFlight.setState({ flight: null, landed: false });
        }, 90);
      });
      show(now.origin.box, false);
      now.begun();
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      animation.stop();
      show(now.origin.box, true);
    };
  }, [back, origin, ready, way]);
  return way;
}

const middle = ({ x, y, width, height }: Place) => ({ x: x + width / 2, y: y + height / 2 });

/** Something made for `large`, at `small` while `way` is 0. */
function fromTo(way: Animated.Value, small: Place, large: Place) {
  const from = middle(small);
  const to = middle(large);
  return [
    { translateX: between(way, from.x - to.x, 0) },
    { translateY: between(way, from.y - to.y, 0) },
    { scaleX: between(way, small.width / large.width, 1) },
    { scaleY: between(way, small.height / large.height, 1) },
  ];
}

const at = ({ x, y, width, height }: Place) => ({ left: x, top: y, width, height });

function FlyingCover({ flight, what }: { flight: Flight; what: Extract<Flown, { kind: 'cover' }> }) {
  const way = useWay(flight);
  const { dark } = useColors();
  const { small, seen } = flight;
  const large = flight.large ?? small;
  const { round, ...cover } = what;
  const size = { width: Math.round(large.width), height: Math.round(large.height) };
  return (
    <Animated.View
      needsOffscreenAlphaCompositing={seen < 1}
      style={[styles.flying, at(large), { opacity: between(way, 1, seen), transform: fromTo(way, small, large) }]}
    >
      {/* It lies flat where it was pressed, and only its page lifts it up. */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: round, boxShadow: `0px 18px 44px ${dark ? '#000000A6' : '#00000040'}`, opacity: way },
        ]}
      />
      <Cover {...cover} {...size} round={round} instant stands={small} />
    </Animated.View>
  );
}

/** The card of an article on its way to being the head of its page. */
function FlyingHead({ flight, article }: { flight: Flight; article: Article }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const words = useRef<ViewInstance>(null);
  const isPhoto = pictureOf(article.picture, 'large') !== null;
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => {
    setHigh(words.current?.getBoundingClientRect().height ?? 0);
  }, []);
  // The card stays where it is until there's a picture to take along.
  const [ready, setReady] = useState(!isPhoto || !flight.picture);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 150);
    return () => clearTimeout(timer);
  }, []);
  const isReady = high > 0 && ready;
  const way = useWay(flight, isReady);
  const { small, origin } = flight;
  const top = insets.top + ARTICLE_BAR + space.m;
  const pictured = headPicture(width);
  const y = flight.large?.y ?? 0;
  const head = { x: 0, y, width, height: top + high + pictured };
  const shownAt = { x: 0, y: y + top + high, width, height: pictured };
  const shift = { x: between(way, small.x, 0), y: between(way, small.y, y) };
  const shrunk = {
    x: between(way, small.width / width, 1),
    y: between(way, high > 0 ? small.height / head.height : 1, 1),
  };
  const picture = flight.picture ?? { ...small, y: small.y + small.height, height: 1 };
  // A photograph is cut off at the top and the bottom, and a drawing only at the bottom.

  return (
    <Animated.View
      style={[
        styles.window,
        {
          width,
          height: head.height,
          opacity: isReady ? 1 : 0,
          backgroundColor: subjectLook(article.subject).ground,
          borderTopLeftRadius: between(way, HEAD_ROUND, 0),
          borderTopRightRadius: between(way, HEAD_ROUND, 0),
          borderBottomLeftRadius: HEAD_ROUND,
          borderBottomRightRadius: HEAD_ROUND,
          transform: [{ translateX: shift.x }, { translateY: shift.y }, { scaleX: shrunk.x }, { scaleY: shrunk.y }],
        },
      ]}
    >
      {/* In here everything has its place on the screen, whatever the card does. */}
      <Animated.View
        style={[
          styles.screen,
          {
            width,
            height: head.height,
            transform: [
              { scaleX: Animated.divide(1, shrunk.x) },
              { scaleY: Animated.divide(1, shrunk.y) },
              { translateX: between(way, -small.x, 0) },
              { translateY: between(way, -small.y, -y) },
            ],
          },
        ]}
      >
        <Animated.View
          style={[
            styles.picture,
            at(shownAt),
            { opacity: flight.picture ? 1 : during(way, 0.3, 0.8, 0, 1), transform: fromTo(way, picture, shownAt) },
          ]}
        >
          <Animated.View
            style={{
              transformOrigin: isPhoto ? 'center' : 'top',
              transform: [
                {
                  scaleY: Animated.divide(
                    between(way, picture.width / width, 1),
                    between(way, picture.height / pictured, 1),
                  ),
                },
              ],
            }}
          >
            {/* The phone has the card's own picture ready. Of the one for the page more is to be seen, and it's made from
                the website's anew. */}
            {isPhoto && flight.picture && !flight.back ? (
              <View style={styles.ready}>
                <View style={{ transform: [{ scale: width / picture.width }] }}>
                  <ArticlePicture
                    article={article}
                    width={picture.width}
                    height={picture.height}
                    instant
                    onReady={() => setReady(true)}
                  />
                </View>
              </View>
            ) : null}
            <ArticlePicture article={article} width={width} height={pictured} instant onReady={() => setReady(true)} />
          </Animated.View>
        </Animated.View>
        <Animated.View
          style={[
            styles.face,
            at(small),
            {
              opacity: during(way, 0, 0.45, 1, 0),
              transform: [{ translateY: between(way, 0, y + top - small.y - space.l) }],
            },
          ]}
        >
          {origin.face}
        </Animated.View>
        <Animated.View
          style={[
            styles.face,
            { left: 0, top: y + top, width },
            {
              opacity: during(way, 0.4, 0.95, 0, 1),
              transform: [{ translateY: between(way, small.y + space.l - y - top, 0) }],
            },
          ]}
        >
          <HeadWords box={words} article={article} width={width} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flying: { position: 'absolute' },
  window: { position: 'absolute', left: 0, top: 0, overflow: 'hidden', transformOrigin: [0, 0, 0] },
  screen: { position: 'absolute', left: 0, top: 0, transformOrigin: [0, 0, 0] },
  picture: { position: 'absolute', overflow: 'hidden' },
  face: { position: 'absolute' },
  ready: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
