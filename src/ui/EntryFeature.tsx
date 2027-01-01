import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { entriesLeft, useDone } from '../data/completed';
import { lightOf, nuvioLink, playsAt, scoreOf, wholePage } from '../data/entryLook';
import type { Placed } from '../data/lists';
import { useFrontWhen } from '../state/book';
import { useHasNuvio } from '../state/nuvio';
import { space, useColors, useLayout } from '../theme';
import { Button, Icon, Txt } from './base';
import { bookmarkIcon, bookmarkLabel } from './BookmarkButton';
import { usePane } from './dock';
import { keepEntry, OnCard, openLink } from './entry';
import { showEntry } from './flight';
import { Glow } from './Glow';
import { DrawnCover } from './Jacket';
import { TOP_LIGHT, useFront } from './Lights';
import { isStill, Touch } from './motion';
import { frameOf, placeWithin, useFrame, type Frame } from './posterFrame';

/** Those with a picture, in any order, but not with the one first that was last. */
function shuffled(entries: readonly Placed[], last?: string): string[] {
  const open = entries.filter(({ cover }) => cover !== null).map(({ id }) => id);
  for (let i = open.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [open[i], open[j]] = [open[j], open[i]];
  }
  if (open.length > 1 && open[0] === last) open.push(open.shift()!);
  return open;
}

const POSTER = 1.5;
const WIDE = 9 / 16;
const BUTTON = 52;
/** Between the buttons and the words over them. */
const OVER_BUTTONS = 18;
/** How far the buttons reach out under a poster. */
const UNDER = 28;

/** Where everything stands: over the whole page on a phone, and side by side on a tablet. */
function usePlaces(isWide: boolean) {
  const { height } = useWindowDimensions();
  const pane = usePane();
  const { fontScale } = useLayout();
  const larger = Math.min(fontScale, 1.4);
  if (pane >= 600) {
    const tall = Math.round(Math.max(220, Math.min(height * 0.5, 400)));
    const width = Math.round(isWide ? Math.min(tall / WIDE, pane * 0.44) : tall / POSTER);
    const pictured = isWide ? Math.round(width * WIDE) : tall;
    return {
      pane,
      beside: true,
      under: false,
      height: Math.max(pictured, 220),
      picture: { left: space.l, top: 0, width, height: pictured, borderRadius: 22 },
      words: { left: space.l * 2 + width, right: space.l },
    };
  }
  const width = pane;
  const words = { left: space.l, right: space.l };
  if (isWide) {
    const pictured = Math.round(width * WIDE);
    const picture = { left: 0, top: 0, width, height: pictured, borderRadius: 0 };
    // Its words stand under a still and not on it, as many stills have words of their own.
    const room = 14 + Math.round((2 * 28 + 6 + 20) * larger) + OVER_BUTTONS + BUTTON;
    return { pane, beside: false, under: false, height: pictured + room, picture, words };
  }
  // The shelf under it has to show, or nobody would know that there's more.
  const pictured = Math.round(Math.min(width * POSTER, Math.max(height * 0.66, 380)));
  const picture = { left: 0, top: 0, width, height: pictured, borderRadius: 0 };
  return { pane, beside: false, under: true, height: pictured + UNDER, picture, words };
}

/** The light ends behind the picture, as that turns into the plain page at its foot. */
const BEHIND = 320;

/** A picture that lets the page through from one side on, so that what stands over it can be read. */
const wash = (from: 'top' | 'bottom', page: string, stops: string): ViewStyle => ({
  backgroundImage: `linear-gradient(${from === 'top' ? 180 : 0}deg, ${stops.replace(/#/g, page)})`,
});
/** Closed as far as the name of the app reaches, as most posters have lettering up there. */
const OVER_TOP = '#FF 0%, #FF 54%, #80 70%, #00 86%';
/** How far that reaches under the clock. */
const SHADED = 232;
/** As long as it's closed there's nothing to see of a picture, so that begins shortly before it opens. */
const CLOSED = 0.5;
/** How much of a poster is behind that: faces are further down, and the names of actors aren't missed. */
const BEFORE = 0.1;
/** It opens soon, as white lies on a picture like fog. */
const OVER_FOOT = '#FF 0%, #FF 34%, #E6 45%, #66 60%, #1F 74%, #00 86%';
/** How much of a poster shows over that, and where the page lies over it altogether. */
const SEEN = 0.85;
const COVERED = 0.79;
const WIDE_FOOT = '#FF 0%, #80 45%, #00 100%';

/**
 * One thing to watch at a time, as large as the page is wide. Going on to the next, its picture comes up through the last
 * one, and only the words move.
 */
export function EntryFeature({
  entries,
  shown,
  top,
  wide = false,
}: {
  entries: readonly Placed[];
  /** It's the part of the home that's open. */
  shown: boolean;
  /** What stands over it. */
  top: React.ReactNode;
  /** Its pictures are stills and not posters. */
  wide?: boolean;
}) {
  const { background } = useColors();
  const insets = useSafeAreaInsets();
  const hasNuvio = useHasNuvio();
  const { pane, beside, under, height, picture, words } = usePlaces(wide);
  // The order stays as it is until the page is built again.
  const [ids, setIds] = useState(() => shuffled(entries));
  const done = useDone();
  const byId = useMemo(() => new Map(entriesLeft(done, entries).map(entry => [entry.id, entry])), [done, entries]);
  const held = useMemo(() => ids.flatMap(id => byId.get(id) ?? []), [byId, ids]);
  const x = useRef(new Animated.Value(0)).current;
  const pager = useRef<ScrollViewInstance>(null);
  const poster = useRef<ViewInstance>(null);
  const pictured = useRef<ViewInstance>(null);
  const [front, setFront] = useState(0);
  const now = useFront(x, pane, held.length, setFront);
  const entry = held[Math.min(front, held.length - 1)] as Placed | undefined;
  const light = entry ? lightOf(entry) : undefined;
  useFrontWhen(shown, light?.key, light?.picture);

  // Turning the phone changes how far it is from one to the next.
  useEffect(() => {
    x.setValue(now.current * pane);
    pager.current?.scrollTo({ x: now.current * pane, animated: false });
  }, [now, pane, x]);

  const another = () => {
    const next = now.current + 1;
    if (next < held.length) return pager.current?.scrollTo({ x: next * pane, animated: !isStill() });
    setIds(shuffled(entries, entry?.id));
    pager.current?.scrollTo({ x: 0, animated: false });
  };

  if (!entry)
    return (
      <View>
        <Glow height={TOP_LIGHT} />
        {top}
      </View>
    );
  const plays = playsAt(entry);
  const inNuvio = hasNuvio ? nuvioLink(entry) : null;
  const link = inNuvio ? { name: 'Nuvio', url: inNuvio } : plays ?? entry.links[0];
  const begins = under ? Math.round((insets.top + SHADED) * CLOSED - picture.width * POSTER * BEFORE) : 0;
  // Only the one in front and those on either side of it are built.
  const roomy: Room = {
    width: picture.width,
    shape: wide ? WIDE : POSTER,
    top: begins,
    seen: beside ? picture.height : picture.height * SEEN - begins,
    covered: under ? picture.height * COVERED - begins : undefined,
  };
  const washes = (
    <>
      {under ? (
        <View style={[styles.overTop, { height: insets.top + SHADED }, wash('top', background, OVER_TOP)]} />
      ) : null}
      {beside ? null : (
        <View
          style={[under ? styles.foot : styles.wideFoot, wash('bottom', background, under ? OVER_FOOT : WIDE_FOOT)]}
        />
      )}
    </>
  );
  const named = (one: Placed) => (
    <View style={[styles.words, words]}>
      <Txt
        kind="display"
        maxFontSizeMultiplier={1.4}
        numberOfLines={beside || isLong(one) ? 3 : 2}
        style={wide || isLong(one) ? styles.longer : styles.title}
      >
        {one.title}
      </Txt>
      <Note entry={one} />
    </View>
  );
  const header = under ? (
    <View pointerEvents="box-none" style={styles.top}>
      {top}
    </View>
  ) : null;
  const buttons = (
    <View style={[styles.buttons, words]}>
      <Button
        inBar
        icon="shuffle"
        title={pane < 350 ? 'Another' : 'Pick another'}
        onPress={another}
        style={styles.another}
        testID="pick_one"
      />
      {link ? (
        <OnCard
          icon={plays || inNuvio ? 'play' : 'browser'}
          label={`${entry.title} on ${link.name}`}
          onPage
          onPress={() => openLink(link.url)}
          size={BUTTON}
          testID="feature_link"
        />
      ) : null}
      <OnCard
        icon={bookmarkIcon(entry.kept)}
        label={bookmarkLabel(entry.kept, entry.title)}
        onPage
        selected={entry.kept}
        onPress={() => keepEntry(entry)}
        size={BUTTON}
        testID="feature_next"
      />
    </View>
  );
  /** The picture shrinks into the cover on its page, and all that stands over it goes little by little. */
  const open = (one: Placed) => {
    const framed = frameOf(one.cover!);
    if (!framed) return showEntry(one);
    const place = pictureIn(roomy, framed);
    showEntry(one, under ? poster : pictured, {
      frame: pictured,
      poster: {
        from: ({ x: left, y }) => ({ ...place, x: left + place.left, y: y + place.top }),
        drawn: <Pictured uri={one.cover!} place={{ ...place, left: 0, top: 0 }} />,
      },
      face: (
        <>
          <View style={[styles.picture, picture]}>{washes}</View>
          {under ? (
            <View style={{ height }}>
              {named(one)}
              {header}
              {buttons}
            </View>
          ) : null}
        </>
      ),
    });
  };
  const near = held.map((one, i) => ({ one, i })).slice(Math.max(0, front - 1), front + 2);
  return (
    <View>
      <Glow height={beside ? TOP_LIGHT : BEHIND} />
      {under ? null : top}
      <View style={[{ height }, beside && styles.beside]}>
        <View ref={poster} collapsable={false} style={StyleSheet.absoluteFill}>
          <View ref={pictured} collapsable={false} pointerEvents="none" style={[styles.picture, picture]}>
            {near.map(({ one, i }) => (
              <Animated.View
                key={one.id}
                style={[
                  StyleSheet.absoluteFill,
                  i > 0 && {
                    opacity: x.interpolate({
                      inputRange: [(i - 1) * pane, i * pane],
                      outputRange: [0, 1],
                      extrapolate: 'clamp',
                    }),
                  },
                ]}
              >
                <Picture uri={one.cover!} {...roomy} />
              </Animated.View>
            ))}
            {washes}
          </View>
          <Animated.ScrollView
            ref={pager}
            contentContainerStyle={{ width: held.length * pane }}
            horizontal
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
            overScrollMode="never"
            pagingEnabled
            scrollEventThrottle={16}
            showsHorizontalScrollIndicator={false}
            style={StyleSheet.absoluteFill}
            testID="feature"
          >
            {near.map(({ one, i }) => (
              <Touch
                key={one.id}
                accessibilityLabel={`${one.title}, ${noteOf(one).replace('★', '')}`}
                accessibilityRole="button"
                importantForAccessibility={i === front ? 'yes' : 'no-hide-descendants'}
                onPress={() => open(one)}
                style={[styles.page, { left: i * pane, width: pane }]}
                testID={i === front ? 'feature_card' : undefined}
              >
                {named(one)}
              </Touch>
            ))}
          </Animated.ScrollView>
        </View>
        {header}
        {buttons}
      </View>
    </View>
  );
}

/** Too long for two lines of large letters. */
const isLong = ({ title }: Placed) => title.length > 36;

/** What's said of one under its name. */
const noteOf = (entry: Placed) =>
  [entry.year ?? entry.creator, entry.section, scoreOf(entry) && `★ ${scoreOf(entry)}`].filter(Boolean).join(' · ');

function Note({ entry }: { entry: Placed }) {
  const { dark } = useColors();
  const score = scoreOf(entry);
  return (
    <View style={styles.note}>
      <Txt kind="label" maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.shrink}>
        {[entry.year ?? entry.creator, entry.section].filter(Boolean).join(' · ')}
      </Txt>
      {score ? (
        <>
          <Txt kind="label">·</Txt>
          <Icon name="star" size={16} color={dark ? '#FFC44D' : '#B26A00'} />
          <Txt kind="label" maxFontSizeMultiplier={1.4}>
            {score}
          </Txt>
        </>
      ) : null}
    </View>
  );
}

/**
 * Its frame, if it has one, is out of sight. The small one is often on the phone already, and there when the large one
 * isn't to be had.
 */
function Picture({ uri, ...room }: { uri: string } & Room) {
  const frame = useFrame(uri);
  // It would grow in front of everyone.
  return frame ? <Pictured uri={uri} place={pictureIn(room, frame)} /> : null;
}

interface Room {
  width: number;
  shape: number;
  /** Where it begins, and how much of it shows from there on. */
  top: number;
  seen: number;
  /** Where nothing shows of it any more, if that's before its end. Left out, all of it is to be seen. */
  covered?: number;
}

function pictureIn({ width, shape, top, seen, covered }: Room, frame: Frame) {
  if (shape <= 1) return { left: 0, top, width, height: width * shape };
  const place = placeWithin(width, shape, seen, covered ? frame : { ...frame, scene: 0 }, covered);
  return { ...place, top: top + place.top };
}

function Pictured({ uri, place }: { uri: string; place: ReturnType<typeof pictureIn> }) {
  const large = wholePage(uri);
  const [failed, setFailed] = useState(false);
  const style = [styles.large, place];
  return (
    <>
      {failed ? (
        <View style={style}>
          <DrawnCover uri={uri} audio={false} width={Math.ceil(place.width)} height={Math.ceil(place.height)} />
        </View>
      ) : (
        <Image onError={() => setFailed(true)} resizeMethod="resize" source={{ uri }} style={style} />
      )}
      {large === uri ? null : (
        <Image resizeMethod="resize" source={{ uri: large }} style={style} testID="feature_picture" />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  picture: { position: 'absolute', overflow: 'hidden' },
  large: { position: 'absolute' },
  beside: { marginTop: space.m },
  overTop: { position: 'absolute', left: 0, right: 0, top: 0 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '60%' },
  wideFoot: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '28%' },
  page: { position: 'absolute', top: 0, bottom: 0 },
  words: { position: 'absolute', bottom: BUTTON + OVER_BUTTONS, gap: 6 },
  title: { fontSize: 32, lineHeight: 35, letterSpacing: -0.7 },
  // What someone called a talk is often a whole sentence.
  longer: { fontSize: 24, lineHeight: 28, letterSpacing: -0.4 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  top: { position: 'absolute', left: 0, right: 0, top: 0 },
  buttons: { position: 'absolute', bottom: 0, flexDirection: 'row', gap: 9 },
  // Its words are in the middle anyway, and on a small phone they need all of it.
  another: { flex: 1, maxWidth: 360, minHeight: BUTTON, paddingHorizontal: space.s },
});
