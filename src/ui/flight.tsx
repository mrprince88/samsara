import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, useWindowDimensions, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets, type EdgeInsets } from 'react-native-safe-area-context';
import { getArticle, pictureOf, type Article } from '../data/articles';
import { KIND, pictureFor } from '../data/entryLook';
import type { Placed } from '../data/lists';
import { isAudioType } from '../data/mappers';
import type { Item } from '../data/types';
import { openArticle, openEntry, openItem } from '../nav/actions';
import {
  flyAway,
  flyTo,
  HeadBox,
  show,
  useFlight,
  useFlown,
  isGrowing,
  type Flight,
  type Flown,
  type GrownPage,
  type Part,
  type Pressed,
} from '../state/flight';
import { CoverTheme, radius, space, useColors, useLayout, type CoverSource } from '../theme';
import { subjectLook } from '../theme/subjects';
import { ARTICLE_BAR, HEAD_ROUND, headPicture, HeadWords } from './ArticleHead';
import { Cover, type CoverProps } from './Cover';
import { Glow } from './Glow';
import { EASE, glideTo, isStill, LIGHTS, OPENS, SHUTS } from './motion';
import { between, during, filling, fromTo, onTo, placed, type Box, type Place } from './place';
import { usePaper } from './reading';
import { ArticlePicture, ArticleThumb, DRAWING, drawingBehind, SubjectThumb } from './SubjectArt';
import { isScreenReaderOn } from './voice';
import { Window } from './Window';

/**
 * What's pressed goes along to its page: a cover to its place there, an article's card or its small picture grows into the
 * head of it, and the card of a list into all of the page. They go back the same way.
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
export function openBook(item: Item, cover?: Box, uri = item.coverArt, look?: Omit<Pressed, 'box'>) {
  const go = () => openItem(item.itemId, item);
  if (!cover || !room || room.wide) return go();
  const large = coverPlace(room.width, room.insets, isAudioType(item.mediaType));
  flyTo(itemKey(item.itemId), { ...look, box: cover }, itemFlown(item, uri), large, go);
}

/** Opens something from a curated list in the same way. */
export function showEntry(entry: Placed, cover?: Box, look?: Omit<Pressed, 'box'>) {
  const go = () => openEntry(entry);
  if (!cover || !room || room.wide) return go();
  if (entry.kind === 'essay')
    return growArticle(getArticle(entry.id), { round: radius.m, ...look, box: cover, thumb: 'drawing' }, go);
  const large = entryPlace(entry, room.width, room.insets);
  flyTo(entryKey(entry.id), { ...look, box: cover }, entryFlown(entry), large, go);
}

/** Opens an article out of its card. `face` is what's written there, and `picture` where its picture is. */
export function growArticle(article: Article | null, card: Pressed, go: () => void) {
  // The page keeps its words out from under the bar for a screen reader, so they wouldn't land where they stand.
  if (!article || !room || room.wide || isScreenReaderOn()) return go();
  flyTo(articleKey(article.id), card, { kind: 'article', article }, null, go);
}

/** The small square that a list has of an article. */
export const thumbOf = (article: Article, box: Box, round: number = radius.m): Pressed => ({
  box,
  round,
  thumb: pictureOf(article.picture, 'small') ? 'photo' : 'drawing',
});

/** Opens an article out of that. */
export const showArticle = (article: Article, box: Box, round?: number) =>
  growArticle(article, thumbOf(article, box, round), () => openArticle(article.id));

/** Opens a whole page out of a card. */
export function growPage(key: string, card: Pressed, page: GrownPage, go: () => void) {
  if (!room || room.wide || isScreenReaderOn()) return go();
  flyTo(key, card, page, null, go);
}

/** Goes to another place out of what was pressed. Nothing is closed when it's left again: see `flyHome`. */
export function growPlace(...[key, card, page, go, where, warm]: Parameters<typeof flyAway>) {
  if (!room || room.wide || isScreenReaderOn()) return go();
  flyAway(key, card, page, go, where, warm);
}

/** What comes little by little. If it comes out of something, by the flight called `id`, it's there when that has covered all. */
export function Comes({ id = '', atOnce, children }: { id?: string; atOnce?: boolean; children: ReactNode }) {
  const isHidden = useFlight(s => isGrowing(s, id));
  const [opacity] = useState(() => new Animated.Value(isHidden || atOnce || isStill() ? 1 : 0));
  useEffect(() => glideTo(opacity, 1, LIGHTS), [opacity]);
  // Two of them, as Android goes on with an animated value where a plain one takes its place.
  return (
    <View style={[StyleSheet.absoluteFill, isHidden && styles.hidden]}>
      <Animated.View style={[styles.flex, { opacity }]}>{children}</Animated.View>
    </View>
  );
}

/** Goes around a page that a card grows into. There's nothing of it to see before that covers the screen. */
export function Grown({
  id,
  page,
  head,
  children,
}: {
  id: string;
  page: GrownPage;
  /** What it begins with, which may have been scrolled since. Left out, that's its name and the way back. */
  head?: Box;
  children: ReactNode;
}) {
  const box = useRef<ViewInstance>(null);
  const top = useRef<ViewInstance>(null);
  const { origin } = useFlown(id, box, page, at => ({
    at: (head ?? top).current?.getBoundingClientRect() ?? at,
    seen: 1,
  }));
  return (
    <View ref={box} collapsable={false} style={styles.flex}>
      <Animated.View style={[styles.flex, origin && { opacity: during(origin.way, 0.94, 0.99, 0, 1) }]}>
        <HeadBox value={top}>{children}</HeadBox>
      </Animated.View>
    </View>
  );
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
    show(flight.origin.content ?? flight.origin.box, true);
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
      {flight.back && !flight.large ? (
        <LeavingPage key={`${key}${flight.back}`} flight={flight} />
      ) : flight.what.kind === 'cover' ? (
        <FlyingCover key={`${key}${flight.back}`} flight={flight} what={flight.what} />
      ) : flight.what.kind === 'page' ? (
        <FlyingPage key={`${key}${flight.back}`} flight={flight} page={flight.what} />
      ) : (
        <FlyingHead key={`${key}${flight.back}`} flight={flight} article={flight.what.article} />
      )}
    </View>
  );
}

/** It's on its way before it changes. */
const SOON = 60;
/** How soon a whole page on its way back has covered the one it stands for. */
const COVERS = 80;
/** How long the ground of a card takes to change. On the page light shines through it, and on its way it's a little darker. */
const LANDS = 90;
/** The longest that's waited for the page under that one. */
const WAITS = 400;
/** When there's hardly anything left to see of what's under it. Another tab comes a little before that, as it takes a moment. */
const HIDES = 370;
const SWAPS = 320;

/**
 * From 0, where it was pressed, to 1, its place on the page, or back. It waits until `ready`, and for `covers` before the
 * page goes. On the way back it then also waits for the one under that, or there'd be nothing to see around it.
 */
function useWay(flight: Flight, ready = true, covers = 0) {
  const { back, origin } = flight;
  const { way } = origin;
  const latest = useRef(flight);
  useLayoutEffect(() => {
    if (!ready) return;
    const now = latest.current;
    const left = now.origin.content ?? now.origin.box;
    let timer: ReturnType<typeof setTimeout>;
    let begins: ReturnType<typeof setTimeout>;
    let hides: ReturnType<typeof setTimeout>;
    let stop = () => {};
    const duration = back ? SHUTS : OPENS;
    way.setValue(back ? 1 : 0);
    const animation = Animated.timing(way, {
      toValue: back ? 0 : 1,
      duration,
      easing: EASE,
      useNativeDriver: true,
    });
    const start = () =>
      animation.start(({ finished }) => {
        if (!finished) return;
        show(left, true);
        useFlight.setState({ landed: true });
        // What it stands for is under it by now. It stays until that's certain to have been drawn.
        if (back || now.what.kind !== 'page') timer = setTimeout(() => end(now), LANDS + 30);
      });
    const leave = () => {
      const late = setTimeout(go, WAITS);
      const unwatch = useFlight.subscribe(({ there }) => there && go());
      let next = 0;
      stop = () => {
        clearTimeout(late);
        unwatch();
        cancelAnimationFrame(next);
      };
      function go() {
        stop();
        // It has been made, and is drawn with the next picture.
        next = requestAnimationFrame(start);
      }
      now.begun();
    };
    const frame = requestAnimationFrame(() => {
      show(left, false);
      if (back && covers > 0) begins = setTimeout(leave, covers);
      else {
        start();
        if (covers > 0) begins = setTimeout(now.begun, covers);
        else now.begun();
        hides = setTimeout(() => useFlight.setState({ covered: true }), HIDES);
      }
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(begins);
      clearTimeout(hides);
      animation.stop();
      // A page goes by this, and has to be all there if something else is opened on the way.
      way.setValue(back ? 0 : 1);
      show(left, true);
    };
  }, [back, covers, origin, ready, way]);
  return way;
}

const end = (flight: Flight) => {
  if (useFlight.getState().flight === flight) useFlight.setState({ flight: null, landed: false });
};

function FlyingCover({ flight, what }: { flight: Flight; what: Extract<Flown, { kind: 'cover' }> }) {
  const way = useWay(flight);
  const { dark } = useColors();
  const { small, seen } = flight;
  const large = flight.large ?? small;
  const { uri, title, creator, mediaType, plainToo, round } = what;
  const cover = { uri, title, creator, mediaType, plainToo };
  const other = flight.origin.cover;
  const size = { width: Math.round(large.width), height: Math.round(large.height) };
  // It lies flat where it was pressed, and only its page lifts it up.
  const shadow = (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        { borderRadius: round, boxShadow: `0px 18px 44px ${dark ? '#000000A6' : '#00000040'}`, opacity: way },
      ]}
    />
  );
  if (flight.origin.poster) return <ShrinkingPoster flight={flight} way={way} round={round} shadow={shadow} />;
  if (other) return <TurningCover flight={flight} way={way} cover={cover} round={round} shadow={shadow} />;
  return (
    <Animated.View
      needsOffscreenAlphaCompositing={seen < 1}
      style={[styles.flying, placed(large), { opacity: between(way, 1, seen), transform: fromTo(way, small, large) }]}
    >
      {shadow}
      <Cover {...cover} {...size} round={round} instant stands={small} />
    </Animated.View>
  );
}

/** A picture as wide as the screen, with words on it, which is a cover on its page. */
function ShrinkingPoster({
  flight: { small, large, origin },
  way,
  round,
  shadow,
}: {
  flight: Flight;
  way: Animated.Value;
  /** Of the corners on the page. */
  round: number;
  shadow: ReactNode;
}) {
  const to = large ?? small;
  const { from, drawn } = origin.poster!;
  const whole = from(small);
  const corners = [0, round] as const;
  return (
    <>
      <Animated.View style={[styles.flying, placed(to), { transform: fromTo(way, small, to) }]}>{shadow}</Animated.View>
      <Window way={way} from={small} to={to} corners={{ top: corners, foot: corners }}>
        <Animated.View style={[styles.flying, placed(whole), { transform: onTo(way, whole, to) }]}>
          {drawn}
        </Animated.View>
        <Animated.View style={[styles.face, placed(small), { opacity: during(way, 0, 0.4, 1, 0) }]}>
          {origin.face}
        </Animated.View>
      </Window>
    </>
  );
}

/** One picture turns into another, and neither of them is stretched for it. */
function TurningCover({
  flight: { small, large, origin, back },
  way,
  cover,
  round,
  shadow,
}: {
  flight: Flight;
  way: Animated.Value;
  cover: Omit<CoverProps, 'width' | 'height'>;
  /** Of the corners on the page. */
  round: number;
  shadow: ReactNode;
}) {
  const tall = large ?? small;
  const square = filling(tall, small.height / small.width);
  const before = origin.cover!;
  const corners = [before.round, round] as const;
  // The one on the page may not have been seen yet, and then the other one stays until it's here.
  const [ready, setReady] = useState(back || !cover.uri);
  const first = useRef(new Animated.Value(back ? 0 : 1)).current;
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => glideTo(first, back ? 1 : 0, LIGHTS), SOON);
    return () => clearTimeout(timer);
  }, [back, first, ready]);
  return (
    <>
      <Animated.View style={[styles.flying, placed(tall), { transform: fromTo(way, small, tall) }]}>
        {shadow}
      </Animated.View>
      <Window way={way} from={small} to={tall} corners={{ top: corners, foot: corners }}>
        <Animated.View
          style={[
            styles.flying,
            placed(tall),
            { transform: fromTo(way, filling(small, tall.height / tall.width), tall) },
          ]}
        >
          <Cover
            {...cover}
            width={Math.round(tall.width)}
            height={Math.round(tall.height)}
            round={0}
            instant
            onShape={() => setReady(true)}
            onFail={() => {
              setReady(true);
              return false;
            }}
          />
        </Animated.View>
        <Animated.View
          style={[styles.flying, placed(square), { opacity: first, transform: fromTo(way, small, square) }]}
        >
          <Cover
            {...cover}
            uri={before.uri}
            width={square.width}
            height={square.height}
            round={0}
            instant
            stands={small}
          />
        </Animated.View>
      </Window>
    </>
  );
}

/** An article's card, or its small picture, on its way to being the head of its page. */
function FlyingHead({ flight, article }: { flight: Flight; article: Article }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const words = useRef<ViewInstance>(null);
  const { small, origin, back } = flight;
  const { thumb, round = HEAD_ROUND } = origin;
  const isPhoto = pictureOf(article.picture, 'large') !== null;
  /** What's pictured here was there as well, and goes along. */
  const isSame = thumb ? isPhoto === (thumb === 'photo') : flight.picture !== null;
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => {
    setHigh(words.current?.getBoundingClientRect().height ?? 0);
  }, []);
  // The card stays where it is until there's a picture to take along.
  const [ready, setReady] = useState(!isPhoto || !isSame);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 150);
    return () => clearTimeout(timer);
  }, []);
  const isReady = high > 0 && ready;
  const way = useWay(flight, isReady);
  const top = insets.top + ARTICLE_BAR + space.m;
  const pictured = headPicture(width);
  const y = flight.large?.y ?? 0;
  const head = { x: 0, y, width, height: top + high + pictured };
  // A photograph is cut off at the top and the bottom. A drawing goes on below the page's head, where nobody sees it.
  const shown = { x: 0, y: y + top + high, width, height: isPhoto ? pictured : width * DRAWING };
  const shape = shown.height / width;
  const before = placeBefore();
  /** On a card it's cut in another way, and mustn't be stretched on its way from one to the other. */
  const isCut = isPhoto && !thumb && flight.picture !== null;
  const small_ = thumb ? small : flight.picture;

  function placeBefore(): Place {
    if (thumb) return thumb === 'drawing' && !isPhoto ? drawingBehind(article.id, small) : filling(small, shape);
    if (!flight.picture) return { ...small, y: small.y + small.height, height: small.width * shape };
    return isPhoto ? flight.picture : { ...flight.picture, height: flight.picture.width * shape };
  }

  return (
    <View style={{ opacity: isReady ? 1 : 0 }}>
      <Window way={way} from={small} to={head} corners={{ top: [round, 0], foot: [round, HEAD_ROUND] }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: subjectLook(article.subject).ground }]} />
        <Animated.View
          style={[
            styles.picture,
            placed(shown),
            { opacity: isSame ? 1 : during(way, 0.3, 0.8, 0, 1), transform: fromTo(way, before, shown) },
          ]}
        >
          <Animated.View
            style={
              isCut && {
                transform: [
                  {
                    scaleY: Animated.divide(
                      between(way, before.width / width, 1),
                      between(way, before.height / pictured, 1),
                    ),
                  },
                ],
              }
            }
          >
            {/* The phone has the picture ready as it was there. Of the one for the page more is to be seen, and it's made
                from the website's anew. */}
            {isPhoto && isSame && small_ && (thumb || !back) ? (
              <>
                {thumb ? (
                  <View style={StyleSheet.absoluteFill}>
                    <ArticlePicture article={article} width={width} height={pictured} size="small" instant />
                  </View>
                ) : null}
                <View style={styles.ready}>
                  <View
                    style={{
                      width: small_.width,
                      transform: [{ scale: thumb ? pictured / small_.height : width / small_.width }],
                    }}
                  >
                    <ArticlePicture
                      article={article}
                      width={small_.width}
                      height={small_.height}
                      size={thumb ? 'small' : 'large'}
                      instant
                      onReady={() => setReady(true)}
                    />
                  </View>
                </View>
              </>
            ) : null}
            <ArticlePicture
              article={article}
              width={width}
              height={shown.height}
              instant={isSame}
              onReady={() => setReady(true)}
            />
          </Animated.View>
        </Animated.View>
        <Animated.View
          style={[
            styles.face,
            placed(small),
            {
              opacity: during(way, 0, 0.45, 1, 0),
              transform: [{ translateY: thumb ? 0 : between(way, 0, y + top - small.y - space.l) }],
            },
          ]}
        >
          {thumb && !isSame ? (
            <SubjectThumb id={article.id} subject={article.subject} size={small.width} round={round} />
          ) : (
            origin.face
          )}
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
      </Window>
    </View>
  );
}

/** When the page that a card has grown into is shown, which is when nothing moves by more than a hair, and the longest
 * that's waited for it. */
const SHOWS = 390;
const PATIENCE = 1200;
const FADES = 130;

/** All of the screen, also what's under the clock and the phone's own buttons. */
function useScreen(): Place {
  const { width, height } = Dimensions.get('screen');
  return { x: 0, y: 0, width, height };
}

/** The card of a list on its way to being a page, which comes to light in it at the end. */
function FlyingPage({ flight, page }: { flight: Flight; page: GrownPage }) {
  const { back, origin, small, since } = flight;
  const screen = useScreen();
  const { width, height } = screen;
  const box = useRef<ViewInstance>(null);
  const [high, setHigh] = useState(0);
  useLayoutEffect(() => {
    setHigh(box.current?.getBoundingClientRect().height ?? 0);
  }, []);
  const way = useWay(flight, high > 0, back ? COVERS : page.isTab ? SWAPS : 0);
  const there = useFlight(s => s.there);
  const covered = useFlight(s => s.covered);
  const seen = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (back || !covered) return;
    const wait = (there ? SHOWS : PATIENCE) - (Date.now() - since);
    const timer = setTimeout(() => glideTo(seen, 0, FADES, () => end(flight)), Math.max(0, wait));
    return () => clearTimeout(timer);
  }, [back, covered, flight, seen, since, there]);

  const head = { x: 0, y: flight.large?.y ?? 0, width, height: high };
  const { face, ground, parts = [], round = radius.l } = origin;
  const goes = useGoing(way, small, head.y);
  const isSoft = origin.content !== undefined;
  const isDown = useFlight(s => s.landed) && back;
  const lies = useRef(new Animated.Value(isSoft && !back ? 0 : 1)).current;
  const isReady = high > 0;
  useEffect(() => {
    if (isSoft && isReady) glideTo(lies, isDown ? 0 : 1, LANDS);
  }, [isDown, isReady, isSoft, lies]);
  return (
    <Coming back={back} ready={isReady} seen={seen}>
      <Window way={way} from={small} to={screen} corners={{ top: [round, 0], foot: [round, 0] }}>
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: lies }]}>
          <Lit by={page.light}>
            <Paper>
              <Animated.View style={[styles.head, { width, top: head.y, opacity: during(way, 0.3, 0.75, 0, 1) }]}>
                <View ref={box} collapsable={false}>
                  {page.head}
                </View>
              </Animated.View>
            </Paper>
          </Lit>
          <Animated.View
            style={[StyleSheet.absoluteFill, { backgroundColor: ground, opacity: during(way, 0, 0.6, 1, 0) }]}
          />
        </Animated.View>
        {parts.map(part => {
          const from = part.from(small);
          const there_ = page.placeFor?.(part.key, head);
          // What has been scrolled away can't be seen going there.
          const isStaying = there_ !== undefined && there_.y + there_.height > 0 && there_.y < height;
          return (
            <FlyingPart key={part.key} part={part} way={way} from={from} to={isStaying ? there_ : null} goes={goes} />
          );
        })}
        <Animated.View style={[styles.face, placed(small), goes]}>{face}</Animated.View>
      </Window>
    </Coming>
  );
}

/** Something from a card, on its way to its place on the page. Without one it goes as the card does. */
function FlyingPart({
  part: { turn, draw },
  way,
  from,
  to,
  goes,
}: {
  part: Part;
  way: Animated.Value;
  from: Place;
  to: Place | null;
  goes: ReturnType<typeof useGoing>;
}) {
  const end_ = to ?? from;
  const [x, y, ...scale] = fromTo(way, from, end_);
  const turned = turn
    ? [{ rotate: way.interpolate({ inputRange: [0, 1], outputRange: [turn, to ? '0deg' : turn] }) }]
    : [];
  return (
    <Animated.View style={[StyleSheet.absoluteFill, to ? null : goes]}>
      <Animated.View style={[styles.flying, placed(end_), { transform: [x, y, ...turned, ...scale] }]}>
        {draw(end_, from)}
      </Animated.View>
    </Animated.View>
  );
}

/** What only the card has goes to where the name of the page is, and isn't seen any more when it gets there. */
function useGoing(way: Animated.Value, small: Place, top: number) {
  const insets = useSafeAreaInsets();
  return {
    opacity: during(way, 0, 0.45, 1, 0),
    transform: [
      { translateX: between(way, 0, -small.x) },
      { translateY: between(way, 0, top + insets.top + PAGE_BAR - small.y) },
    ],
  };
}

/** On its way back a page comes to light over the one it stands for. */
function Coming({
  back,
  ready,
  seen,
  children,
}: {
  back: boolean;
  ready: boolean;
  /** For what becomes of it then. */
  seen?: Animated.Value;
  children: ReactNode;
}) {
  const comes = useRef(new Animated.Value(back ? 0 : 1)).current;
  useEffect(() => {
    if (!back || !ready) return;
    Animated.timing(comes, { toValue: 1, duration: COVERS, easing: Easing.linear, useNativeDriver: true }).start();
  }, [back, comes, ready]);
  return (
    <Animated.View
      needsOffscreenAlphaCompositing
      style={[StyleSheet.absoluteFill, { opacity: ready ? (back ? comes : seen ?? 1) : 0 }]}
    >
      {children}
    </Animated.View>
  );
}

/** A page that was scrolled past what flew there. All of it goes back to where that was pressed. */
function LeavingPage({ flight }: { flight: Flight }) {
  const { what, origin, small, picture } = flight;
  const screen = useScreen();
  const paper = usePaper();
  const way = useWay(flight, true, COVERS);
  const goes = useGoing(way, small, 0);
  if (what.kind === 'page') return null;
  const round = origin.round ?? (what.kind === 'cover' ? origin.cover?.round ?? radius.s : HEAD_ROUND);
  /** A cover, or a small picture, is as large as the page for a moment. The words of a card stay as they are. */
  const isPicture = what.kind === 'cover' || origin.thumb !== undefined;
  const filled = filling(screen, small.height / small.width);
  const grows = { opacity: during(way, 0.15, 0.75, 1, 0), transform: onTo(way, small, filled) };
  return (
    <Coming back ready>
      <Window way={way} from={small} to={screen} corners={{ top: [round, 0], foot: [round, 0] }}>
        {what.kind === 'cover' ? (
          <CoverTheme itemId={origin.key} cover={what.uri}>
            <Paper>
              <Glow height={460} />
            </Paper>
          </CoverTheme>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: paper.color }]} />
        )}
        {what.kind === 'article' && !isPicture ? (
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: subjectLook(what.article.subject).ground, opacity: during(way, 0.1, 0.8, 1, 0) },
            ]}
          />
        ) : null}
        {origin.poster ? (
          <Animated.View
            style={[styles.flying, placed(origin.poster.from(small)), { opacity: during(way, 0.15, 0.75, 1, 0) }]}
          >
            {origin.poster.drawn}
          </Animated.View>
        ) : null}
        <Animated.View
          style={[
            styles.face,
            placed(small),
            origin.poster ? { opacity: during(way, 0, 0.4, 1, 0) } : isPicture ? grows : goes,
          ]}
        >
          {origin.poster ? (
            origin.face
          ) : what.kind === 'cover' ? (
            <Cover
              uri={origin.cover?.uri ?? what.uri}
              title={what.title}
              creator={what.creator}
              mediaType={what.mediaType}
              plainToo={what.plainToo}
              width={small.width}
              height={small.height}
              round={0}
              instant
            />
          ) : origin.thumb === 'drawing' ? (
            <SubjectThumb id={what.article.id} subject={what.article.subject} size={small.width} round={0} />
          ) : origin.thumb ? (
            <ArticleThumb article={what.article} size={small.width} round={0} />
          ) : (
            <>
              {origin.face}
              {picture ? (
                <View style={[styles.flying, placed({ ...picture, x: picture.x - small.x, y: picture.y - small.y })]}>
                  <ArticlePicture article={what.article} width={picture.width} height={picture.height} instant />
                </View>
              ) : null}
            </>
          )}
        </Animated.View>
      </Window>
    </Coming>
  );
}

/** In the colours of a cover, or in those of the app. */
const Lit = ({ by, children }: { by?: CoverSource; children: ReactNode }) =>
  by ? (
    <CoverTheme itemId={by.key} cover={by.picture}>
      {children}
    </CoverTheme>
  ) : (
    children
  );

/** The ground of a page, in the colours around it. */
function Paper({ children }: { children: ReactNode }) {
  const { background } = useColors();
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: background }]}>{children}</View>;
}

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  flex: { flex: 1 },
  flying: { position: 'absolute' },
  head: { position: 'absolute', left: 0 },
  picture: { position: 'absolute', overflow: 'hidden' },
  face: { position: 'absolute' },
  ready: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
