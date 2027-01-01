import { useFocusEffect, useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { textOf } from '../data/twins';
import { sayMinutes } from '../data/place';
import { formatClock, sayClock } from '../data/text';
import { Player } from '../native';
import { openItem, openSearch } from '../nav/actions';
import type { Nav } from '../nav/types';
import { useLowMessages } from '../state/messages';
import { useCurrentTrack, usePlayer, usePosition, type Track } from '../state/player';
import { setPrefs, usePrefs } from '../state/prefs';
import { openAloud, readFromHere } from '../state/together';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { IconButton, Txt } from '../ui/base';
import { Chapters, ChaptersSheet, usePartsName } from '../ui/Chapters';
import { Cover } from '../ui/Cover';
import { PAGE_BAR } from '../ui/flight';
import { FromHere } from '../ui/FromHere';
import { Press, springTo, SwapIcon, useBreath } from '../ui/motion';
import { SHEET_SIDE } from '../ui/overlay';
import { PlaySettings } from '../ui/PlaySettings';
import { Screen } from '../ui/screen';
import { useReadFirst } from '../ui/voice';

/** A message would be over the play button otherwise. */
function useMessagesBelow() {
  useFocusEffect(
    useCallback(() => {
      useLowMessages.setState({ low: true });
      return () => useLowMessages.setState({ low: false });
    }, []),
  );
}

export function PlayerScreen() {
  useMessagesBelow();
  const navigation = useNavigation<Nav>();
  const track = useCurrentTrack();
  const { height } = useWindowDimensions();
  const { wide } = useLayout();
  const loaded = track !== undefined;
  useEffect(() => {
    if (!loaded) navigation.goBack();
  }, [loaded, navigation]);
  if (!track) return null;
  return (
    <CoverTheme itemId={track.itemId} cover={track.cover} dark>
      <Screen glow={height * 0.82}>
        {wide ? null : <Light />}
        <Head title={track.album} twice={track.album === track.title} />
        <Layout />
      </Screen>
    </CoverTheme>
  );
}

/** The same bar as over a book: two round buttons, and what it's called between them, if that isn't `twice` in sight. */
function Head({ title, twice }: { title: string; twice: boolean }) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const parts = usePlayer(s => s.queue.tracks.length);
  const partsName = usePartsName();
  const [listing, setListing] = useState(false);
  const first = useReadFirst(title);
  return (
    <View style={[styles.head, { paddingTop: insets.top, minHeight: insets.top + PAGE_BAR }]}>
      <IconButton
        name="chevron_down"
        label="Close player"
        filled
        onPress={() => navigation.goBack()}
        testID="player_close"
      />
      <Txt
        ref={first}
        accessibilityRole="header"
        kind="item"
        maxFontSizeMultiplier={1.4}
        numberOfLines={1}
        style={[styles.flex, styles.center, twice && styles.unseen]}
      >
        {title}
      </Txt>
      {parts > 1 && !wide ? (
        <IconButton name="list" label={partsName} filled onPress={() => setListing(true)} testID="player_chapters" />
      ) : (
        <View style={styles.noButton} />
      )}
      <ChaptersSheet visible={listing} onClose={() => setListing(false)} />
    </View>
  );
}

function Layout() {
  const { wide } = useLayout();
  const insets = useSafeAreaInsets();
  const parts = usePlayer(s => s.queue.tracks.length);
  const playing = (
    <ScrollView
      contentContainerStyle={[styles.playing, { paddingBottom: insets.bottom + space.gutter }]}
      showsVerticalScrollIndicator={false}
      style={styles.flex}
    >
      <NowPlaying />
    </ScrollView>
  );
  if (!wide || parts < 2) return playing;
  return (
    <View style={styles.panes}>
      <ResizablePane>
        <View style={styles.chapters}>
          <Chapters scrolls />
        </View>
      </ResizablePane>
      {playing}
    </View>
  );
}

/** Drag its right edge to resize it; the width is remembered. */
function ResizablePane({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [paneWidth, setPaneWidth] = useState(() => usePrefs.getState().playerQueueWidth);
  const limit = (w: number) => Math.max(width * 0.28, Math.min(width * 0.55, w));
  const start = useRef(0);
  const latest = useRef({ limit, paneWidth });
  useEffect(() => {
    latest.current = { limit, paneWidth };
  });
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        start.current = latest.current.limit(latest.current.paneWidth);
      },
      onPanResponderMove: (_, g) => setPaneWidth(latest.current.limit(start.current + g.dx)),
      onPanResponderRelease: () => setPrefs({ playerQueueWidth: latest.current.paneWidth }),
    }),
  ).current;
  return (
    <View style={{ width: limit(paneWidth) }}>
      {children}
      <View {...pan.panHandlers} style={styles.dividerTouch}>
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
      </View>
    </View>
  );
}

function NowPlaying() {
  const track = useCurrentTrack();
  const article = usePlayer(s => s.queue.aloud?.kind === 'article');
  if (!track) return null;
  return (
    <>
      <Artwork />
      <View style={styles.names}>
        <Press
          accessibilityHint={track.aloud ? 'Opens the page' : 'Opens the book'}
          accessibilityRole="button"
          onPress={() => (track.aloud ? openAloud() : openItem(track.itemId))}
          shrink={0.98}
          style={styles.name}
          testID="player_title"
        >
          <Txt kind="title" numberOfLines={2} style={[styles.center, styles.trackTitle]}>
            {track.title}
          </Txt>
        </Press>
        {track.artist ? (
          <Press
            accessibilityRole="button"
            accessibilityHint={
              article ? 'Opens the article' : track.episode ? 'Opens the show' : 'Searches for more by them'
            }
            onPress={() =>
              article
                ? openAloud()
                : track.episode
                ? openItem(track.itemId)
                : openSearch(track.artist, 'author', track.aloud ? 'read' : 'listen')
            }
            style={styles.name}
            testID="player_artist"
          >
            <Txt kind="heading" tone="primary" numberOfLines={1} style={styles.center}>
              {track.artist}
            </Txt>
          </Press>
        ) : null}
      </View>
      <SeekBar />
      <Controls />
      <View style={styles.settings}>
        <PlaySettings />
        <ToText track={track} />
      </View>
    </>
  );
}

/** From listening to reading, at the same place. Only where there's a text of the very same book. */
function ToText({ track }: { track: Track }) {
  const text = track.aloud ? null : textOf(track.itemId);
  if (!track.aloud && !text) return null;
  return (
    <View style={styles.toText}>
      {text ? (
        <FromHere
          icon="book"
          title="Read from here"
          text={track.title}
          onPress={readFromHere}
          testID="read_from_here"
        />
      ) : (
        <FromHere
          icon="book"
          title="Follow along"
          text="See the page while it’s read to you"
          onPress={openAloud}
          testID="follow_along"
        />
      )}
    </View>
  );
}

/** Light from behind the cover, that swells and fades while the book plays. It lies behind the whole page. */
function Light() {
  const { accent, primary } = useColors();
  const insets = useSafeAreaInsets();
  const cover = useArtworkSize();
  const size = cover * 2;
  const playing = usePlayer(s => s.playing);
  const breath = useBreath(playing, 2800);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.light,
        {
          width: size,
          height: size,
          marginLeft: -size / 2,
          top: insets.top + PAGE_BAR + space.s + (cover - size) / 2,
          backgroundImage: `radial-gradient(circle closest-side, ${accent}73 0%, ${primary}33 60%, ${primary}00 100%)`,
          opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
          transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1.08] }) }],
        },
      ]}
    />
  );
}

/** As large as leaves the controls on the screen. */
function useArtworkSize() {
  const { width, wide } = useLayout();
  const { height } = useWindowDimensions();
  return Math.round(Math.min(wide ? 380 : width - 72, height * 0.34));
}

/** Swiping the artwork moves between tracks. It steps forward while the book plays, and back when it's paused. */
function Artwork() {
  const size = useArtworkSize();
  const { width } = useLayout();
  const playing = usePlayer(s => s.playing || s.buffering);
  const forward = useRef(new Animated.Value(playing ? 1 : 0)).current;
  useEffect(() => springTo(forward, playing ? 1 : 0, 10, 8), [forward, playing]);
  const scale = forward.interpolate({ inputRange: [0, 1], outputRange: [0.84, 1] });
  const [page, setPage] = useState(0);
  const pager = useRef<ScrollViewInstance>(null);
  const tracks = usePlayer(s => s.queue.tracks);
  const index = usePlayer(s => s.index);

  // Three pages at most: the one playing, and a neighbour on each side to swipe to.
  const first = Math.max(0, index - 1);
  const pages = tracks.slice(first, index + 2);
  useEffect(() => {
    if (page > 0) pager.current?.scrollTo({ x: (index - first) * page, animated: false });
  }, [index, first, page]);

  return (
    <ScrollView
      ref={pager}
      horizontal
      // Next and Previous do the same without having to see it.
      importantForAccessibility="no-hide-descendants"
      onLayout={e => setPage(e.nativeEvent.layout.width)}
      onMomentumScrollEnd={e => {
        const target = first + Math.round(e.nativeEvent.contentOffset.x / page);
        if (page > 0 && target !== index) Player.skipTo(target);
      }}
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      style={styles.artwork}
    >
      {pages.map(track => (
        <View key={track.id} style={[styles.artworkPage, { width: page || width }]}>
          <Animated.View style={{ transform: [{ scale }] }}>
            <Cover
              uri={track.cover}
              width={size}
              height={size}
              mediaType="audio"
              title={track.album}
              creator={track.artist}
              round={radius.xl}
              shadow
            />
          </Animated.View>
        </View>
      ))}
    </ScrollView>
  );
}

function SeekBar() {
  const colors = useColors();
  const position = usePosition(500);
  const track = useCurrentTrack();
  const buffered = usePlayer(s => s.bufferedMs);
  const speed = usePlayer(s => s.speed);
  const duration = usePlayer(s => s.durationMs) || (track?.seconds ?? 0) * 1000;
  const [width, setWidth] = useState(1);
  const [dragging, setDragging] = useState<number | null>(null);
  const held = useRef(new Animated.Value(0)).current;
  const latest = useRef({ width, duration, grabbed: 0 });
  useEffect(() => {
    latest.current.width = width;
    latest.current.duration = duration;
  });

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        latest.current.grabbed = e.nativeEvent.locationX;
        springTo(held, 1, 8, 24);
        setDragging(clamp(e.nativeEvent.locationX / latest.current.width));
      },
      onPanResponderMove: (_, g) => setDragging(clamp((latest.current.grabbed + g.dx) / latest.current.width)),
      onPanResponderRelease: (_, g) => {
        Player.seekTo(clamp((latest.current.grabbed + g.dx) / latest.current.width) * latest.current.duration);
        springTo(held, 0, 4, 20);
        // The player's own position takes over once it has moved.
        setTimeout(() => setDragging(null), 250);
      },
      onPanResponderTerminate: () => {
        springTo(held, 0, 4, 20);
        setDragging(null);
      },
    }),
  ).current;

  const part = dragging ?? (duration > 0 ? clamp(position / duration) : 0);
  const shown = dragging === null ? position : dragging * duration;
  return (
    <View style={styles.seek}>
      <View
        {...pan.panHandlers}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityLabel="Position"
        accessibilityRole="adjustable"
        accessibilityValue={{
          text: `${sayClock(shown / 1000)} of ${sayClock(duration / 1000)}`,
        }}
        accessible
        onAccessibilityAction={e => Player.seekBy(e.nativeEvent.actionName === 'increment' ? 10_000 : -10_000)}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        style={styles.seekTouch}
        testID="seek_bar"
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.seekTrack,
            { backgroundColor: `${colors.text}2E` },
            { transform: [{ scaleY: held.interpolate({ inputRange: [0, 1], outputRange: [1, 2] }) }] },
          ]}
        >
          <View
            style={[
              styles.seekPart,
              {
                width: `${duration > 0 ? clamp(buffered / duration) * 100 : 0}%`,
                backgroundColor: `${colors.text}38`,
              },
            ]}
          />
          <View style={[styles.seekPart, { width: `${part * 100}%`, backgroundColor: colors.accent }]} />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.thumb,
            { left: part * width - 6, backgroundColor: colors.accent },
            { transform: [{ scale: held.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] },
          ]}
        />
      </View>
      <View importantForAccessibility="no-hide-descendants" style={styles.times}>
        <Txt kind="label" maxFontSizeMultiplier={1.5} tone="muted" style={styles.clock} testID="player_position">
          {formatClock(shown / 1000)}
        </Txt>
        {duration > 0 ? (
          <Txt kind="label" maxFontSizeMultiplier={1.5} tone="muted" testID="player_left">
            {sayMinutes(Math.max(0, duration - shown) / 60_000 / speed)} left
          </Txt>
        ) : null}
        <Txt kind="label" maxFontSizeMultiplier={1.5} tone="muted" style={[styles.clock, styles.length]}>
          {formatClock(duration / 1000)}
        </Txt>
      </View>
    </View>
  );
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function Controls() {
  const colors = useColors();
  const playing = usePlayer(s => s.playing);
  const buffering = usePlayer(s => s.buffering);
  return (
    <View style={styles.controls}>
      <IconButton
        name="previous"
        size={28}
        label="Previous part"
        onPress={() => Player.previous()}
        testID="player_previous"
      />
      <IconButton
        name="rewind"
        size={40}
        label="Back 10 seconds"
        onPress={() => Player.seekBy(-10_000)}
        testID="player_rewind"
      >
        <Txt allowFontScaling={false} style={styles.ten}>
          10
        </Txt>
      </IconButton>
      <Press
        accessibilityLabel={playing || buffering ? 'Pause' : 'Play'}
        accessibilityRole="button"
        onPress={() => (playing || buffering ? Player.pause() : Player.play())}
        shrink={0.88}
        style={[styles.play, { backgroundColor: colors.primary }]}
        testID="player_play_pause"
      >
        {buffering ? (
          <ActivityIndicator color={colors.onPrimary} />
        ) : (
          <SwapIcon name={playing ? 'pause' : 'play'} size={42} color={colors.onPrimary} />
        )}
      </Press>
      <IconButton
        name="forward"
        size={40}
        label="Forward 10 seconds"
        onPress={() => Player.seekBy(10_000)}
        testID="player_forward"
      >
        <Txt allowFontScaling={false} style={styles.ten}>
          10
        </Txt>
      </IconButton>
      <IconButton name="next" size={28} label="Next part" onPress={() => Player.next()} testID="player_next" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  panes: { flex: 1, flexDirection: 'row' },
  dividerTouch: {
    position: 'absolute',
    right: -14,
    top: 0,
    bottom: 0,
    width: 28,
    alignItems: 'center',
  },
  divider: { width: 2, flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.m, gap: space.xs },
  chapters: { flex: 1, paddingHorizontal: SHEET_SIDE },
  noButton: { width: 48 },
  unseen: { opacity: 0 },
  // What room there is goes between the cover, the names, the line, the buttons and the settings.
  playing: { flexGrow: 1, justifyContent: 'space-between', width: '100%', maxWidth: 640, alignSelf: 'center' },
  settings: { gap: space.s, marginTop: 20 },
  light: { position: 'absolute', left: '50%' },
  // The cover's shadow is longer than the room under it, and a list that scrolls cuts off what's outside.
  artwork: { flexGrow: 0, marginBottom: -32 },
  // The room under it is for its shadow, which the pager would cut off.
  artworkPage: { alignItems: 'center', paddingTop: space.s, paddingBottom: 66 },
  names: { paddingHorizontal: space.l, marginTop: -space.s },
  name: { minHeight: 48, justifyContent: 'center' },
  trackTitle: { fontSize: 24, lineHeight: 30, fontWeight: '800' },
  seek: { paddingHorizontal: space.gutter, marginTop: -space.m },
  seekTouch: { height: 48, justifyContent: 'center' },
  seekTrack: { height: 3, borderRadius: 2, overflow: 'hidden' },
  seekPart: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  thumb: { position: 'absolute', width: 12, height: 12, borderRadius: 6 },
  // As wide as each other, however long they are, so that what's between them is right over the Play button.
  clock: { flex: 1, fontVariant: ['tabular-nums'] },
  length: { textAlign: 'right' },
  times: { flexDirection: 'row', marginTop: -space.s },
  // Everything on the page keeps to the same two edges: here it's the outer signs that do, and not their buttons.
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  play: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center' },
  ten: {
    position: 'absolute',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    top: 19,
  },
  toText: { paddingHorizontal: space.gutter },
});
