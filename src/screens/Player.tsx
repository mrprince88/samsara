import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useEffect, useRef, useState } from 'react';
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
import { formatClock, sayClock } from '../data/text';
import { Player } from '../native';
import { openItem, openSearch } from '../nav/actions';
import type { Nav } from '../nav/types';
import { useCurrentTrack, usePlayer, usePosition, type Track } from '../state/player';
import { setPrefs, usePrefs } from '../state/prefs';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { Chip, Icon, IconButton, TextButton, Txt } from '../ui/base';
import { Bars } from '../ui/Bars';
import { Cover } from '../ui/Cover';
import { PAGE_BAR } from '../ui/flight';
import type { IconName } from '../ui/icons';
import { Press, springTo, SwapIcon, useBreath } from '../ui/motion';
import { Sheet, SheetTitle } from '../ui/overlay';
import { Screen, TopBar } from '../ui/screen';

export function PlayerScreen() {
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
        <TopBar
          title={track.album}
          left={
            <IconButton
              name="chevron_down"
              label="Close player"
              onPress={() => navigation.goBack()}
              testID="player_close"
            />
          }
        />
        <Layout />
      </Screen>
    </CoverTheme>
  );
}

function Layout() {
  const { wide } = useLayout();
  if (!wide) return <Queue header={<NowPlaying />} />;
  return (
    <View style={styles.panes}>
      <ResizablePane>
        <Queue />
      </ResizablePane>
      <ScrollView style={styles.flex}>
        <NowPlaying />
      </ScrollView>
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

function Queue({ header }: { header?: React.ReactElement }) {
  const insets = useSafeAreaInsets();
  const tracks = usePlayer(s => s.queue.tracks);
  const index = usePlayer(s => s.index);
  return (
    <FlashList
      contentContainerStyle={{ paddingBottom: insets.bottom + space.l }}
      data={tracks}
      extraData={index}
      keyExtractor={t => t.id}
      ListHeaderComponent={header}
      renderItem={({ item, index: i }) => <QueueRow track={item} index={i} current={i === index} />}
      testID="player_queue"
    />
  );
}

function QueueRow({ track, index, current }: { track: Track; index: number; current: boolean }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={[
        `${current ? 'Now playing, part' : 'Part'} ${track.number ?? index + 1}`,
        track.title,
        track.seconds > 0 ? sayClock(track.seconds) : '',
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityRole="button"
      onPress={() => Player.skipTo(index)}
      shrink={0.98}
      style={[styles.queueRow, current && { backgroundColor: colors.primarySoft }]}
      testID="queue_row"
    >
      <View style={styles.queueMark}>
        {current ? (
          <Bars color={colors.onPrimarySoft} />
        ) : (
          <Txt kind="label" tone="muted" maxFontSizeMultiplier={1.4}>
            {track.number ?? index + 1}
          </Txt>
        )}
      </View>
      <View style={styles.queueText}>
        <Txt kind="item" numberOfLines={2} style={current && { color: colors.onPrimarySoft }}>
          {track.title}
        </Txt>
        {track.seconds > 0 ? (
          <Txt kind="small" tone={current ? undefined : 'muted'} style={current && { color: colors.onPrimarySoft }}>
            {formatClock(track.seconds)}
          </Txt>
        ) : null}
      </View>
    </Press>
  );
}

/** Three bars that dance while the book plays, and rest when it's paused. */
function NowPlaying() {
  const track = useCurrentTrack();
  const count = usePlayer(s => s.queue.tracks.length);
  if (!track) return null;
  return (
    <View>
      <Artwork />
      <View style={styles.names}>
        <Press
          accessibilityHint="Opens the book"
          accessibilityRole="button"
          onPress={() => openItem(track.itemId)}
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
            accessibilityHint={track.episode ? 'Opens the show' : 'Searches for more by them'}
            onPress={() => (track.episode ? openItem(track.itemId) : openSearch(track.artist, 'author', 'listen'))}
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
      <Extras />
      {count > 1 ? (
        <Txt accessibilityRole="header" kind="title" style={styles.queueTitle}>
          {track.episode ? 'Episodes' : `${count} parts`}
        </Txt>
      ) : null}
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
  return Math.round(Math.min(wide ? 380 : width - 72, height * 0.37));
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
            { transform: [{ scaleY: held.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }] },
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
            { left: part * width - 9, backgroundColor: colors.accent },
            { transform: [{ scale: held.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] },
          ]}
        />
      </View>
      <View importantForAccessibility="no-hide-descendants" style={styles.times}>
        <Txt kind="label" tone="muted" style={styles.clock} testID="player_position">
          {formatClock(shown / 1000)}
        </Txt>
        <Txt kind="label" tone="muted" style={styles.clock}>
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
        size={38}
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
          <SwapIcon name={playing ? 'pause' : 'play'} size={40} color={colors.onPrimary} />
        )}
      </Press>
      <IconButton
        name="forward"
        size={38}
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

const REPEAT = [
  { icon: 'repeat', label: 'Repeat is off', short: 'Repeat' },
  { icon: 'repeat', label: 'Repeating the book', short: 'All' },
  { icon: 'repeat_one', label: 'Repeating this track', short: 'Track' },
] as const;

const QUICK_SPEEDS = [0.5, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 5];
const TIMERS = [5, 15, 30, 60, 90, 120];
const round1 = (n: number) => Math.round(n * 10) / 10;

function Extras() {
  const repeat = usePlayer(s => s.repeat);
  const speed = usePlayer(s => s.speed);
  const sleepAt = usePlayer(s => s.sleepAt);
  const [sheet, setSheet] = useState<'speed' | 'timer' | null>(null);
  const setSpeed = (value: number) => Player.setSpeed(round1(Math.max(0.5, Math.min(5, value))));
  return (
    <View style={styles.extras}>
      <Extra
        icon={REPEAT[repeat].icon}
        text={REPEAT[repeat].short}
        label={REPEAT[repeat].label}
        on={repeat > 0}
        onPress={() => Player.setRepeat((repeat + 1) % 3)}
        testID="player_repeat"
      />
      <Extra
        value={`${speed}×`}
        text="Speed"
        label={speed === 1 ? 'Speed, normal' : `Speed, ${speed} times normal`}
        on={speed !== 1}
        onPress={() => setSheet('speed')}
        testID="player_speed"
      />
      <Extra
        icon="clock"
        text={sleepAt > 0 ? <MinutesLeft until={sleepAt} /> : 'Sleep timer'}
        label={sleepAt > 0 ? 'Sleep timer is running' : 'Sleep timer'}
        on={sleepAt > 0}
        onPress={() => setSheet('timer')}
        testID="player_timer"
      />

      <Sheet visible={sheet === 'speed'} onClose={() => setSheet(null)}>
        <SheetTitle>Speed</SheetTitle>
        <View style={styles.stepper}>
          <TextButton title="Slower" onPress={() => setSpeed(speed - 0.1)} testID="speed_down" />
          <Txt kind="display">{speed.toFixed(1)}×</Txt>
          <TextButton title="Faster" onPress={() => setSpeed(speed + 0.1)} testID="speed_up" />
        </View>
        <View style={styles.options}>
          {QUICK_SPEEDS.map(value => (
            <Chip
              key={value}
              title={`${value}×`}
              selected={speed === value}
              onPress={() => setSpeed(value)}
              testID={`speed_${value}`}
            />
          ))}
        </View>
      </Sheet>

      <Sheet visible={sheet === 'timer'} onClose={() => setSheet(null)}>
        <SheetTitle>Stop playing in</SheetTitle>
        {sleepAt > 0 ? <TimeLeft until={sleepAt} /> : null}
        <View style={[styles.options, styles.timerOptions]}>
          {TIMERS.map(minutes => (
            <Chip
              key={minutes}
              large
              title={minutes < 60 ? `${minutes} min` : `${minutes / 60} h`}
              onPress={() => {
                Player.setSleepTimer(minutes);
                setSheet(null);
              }}
              testID={`timer_${minutes}`}
            />
          ))}
        </View>
        {sleepAt > 0 ? (
          <TextButton
            title="Turn timer off"
            tone="danger"
            onPress={() => {
              Player.setSleepTimer(0);
              setSheet(null);
            }}
            testID="timer_off"
          />
        ) : null}
      </Sheet>
    </View>
  );
}

/** A setting with its name under it, tinted while it's doing something. */
function Extra({
  icon,
  value,
  text,
  label,
  on,
  onPress,
  testID,
}: {
  icon?: IconName;
  value?: string;
  text: React.ReactNode;
  label: string;
  on: boolean;
  onPress: () => void;
  testID: string;
}) {
  const colors = useColors();
  const color = on ? colors.onPrimarySoft : colors.text;
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.extra, { backgroundColor: on ? colors.primarySoft : colors.surface }]}
      testID={testID}
    >
      {icon ? (
        <Icon name={icon} size={22} color={color} />
      ) : (
        <Txt kind="heading" maxFontSizeMultiplier={1.4} style={{ color }}>
          {value}
        </Txt>
      )}
      <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} style={{ color }}>
        {text}
      </Txt>
    </Press>
  );
}

function TimeLeft({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Txt tone="muted" testID="timer_left">
      {formatClock((until - now) / 1000)} left
    </Txt>
  );
}

/** Counts in minutes: enough to know, and nothing on screen has to keep moving. */
function MinutesLeft({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return `${Math.max(1, Math.ceil((until - now) / 60_000))} min left`;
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
  light: { position: 'absolute', left: '50%' },
  // The cover's shadow is longer than the room under it, and a list that scrolls cuts off what's outside.
  artwork: { flexGrow: 0, marginBottom: -26 },
  // The room under it is for its shadow, which the pager would cut off.
  artworkPage: { alignItems: 'center', paddingTop: space.s, paddingBottom: 66 },
  names: { paddingHorizontal: space.l, marginTop: -space.s },
  name: { minHeight: 48, justifyContent: 'center' },
  trackTitle: { fontSize: 24, lineHeight: 30, fontWeight: '800' },
  seek: { paddingHorizontal: space.l, marginTop: space.xs },
  seekTouch: { height: 48, justifyContent: 'center' },
  seekTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  seekPart: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  thumb: { position: 'absolute', width: 18, height: 18, borderRadius: 9 },
  clock: { fontVariant: ['tabular-nums'] },
  times: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -space.s,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.m,
    marginTop: space.s,
  },
  play: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ten: {
    position: 'absolute',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    top: 19,
  },
  extras: {
    flexDirection: 'row',
    gap: space.s,
    marginTop: space.l,
    marginBottom: space.l,
    paddingHorizontal: space.gutter,
  },
  extra: {
    flex: 1,
    minHeight: 64,
    borderRadius: radius.l,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    padding: space.xs,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.gutter,
    marginVertical: space.m,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  timerOptions: { marginVertical: space.gutter },
  queueTitle: { paddingHorizontal: space.gutter, marginTop: space.s, marginBottom: space.s },
  queueRow: {
    minHeight: 60,
    marginHorizontal: space.s,
    borderRadius: radius.m,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.s,
    paddingVertical: space.s,
  },
  queueMark: { width: 32, alignItems: 'center' },
  queueText: { flex: 1, gap: 2 },
});
