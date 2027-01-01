import React, { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { sayMinutes } from '../data/place';
import { Player } from '../native';
import { useCurrentTrack, usePlayer, usePosition, type Track } from '../state/player';
import { addBar, endPull, openPlayer, pullUp } from '../state/rising';
import { radius, space, useColors, useLayout } from '../theme';
import { IconButton, Txt } from './base';
import { Cover } from './Cover';
import { PLAYER_BAR } from './dock';
import { glideTo, isStill, settleTo, Touch } from './motion';
import { placeOf } from './place';

/** The sizes of what's in the bar, which the player's parts set out from. */
export const BAR = { edge: 9, cover: 46, end: 6, button: 48, sign: 28, line: 2.5, round: 11 } as const;

/** Tap it or pull it up, and it grows into the player. Swipe it aside to stop. */
export function MiniPlayer() {
  const track = useCurrentTrack();
  if (!track) return null;
  return <Bar key={track.itemId} />;
}

function Bar() {
  const colors = useColors();
  const { wide } = useLayout();
  const { width } = useWindowDimensions();
  const track = useCurrentTrack();
  const playing = usePlayer(s => s.playing);
  const buffering = usePlayer(s => s.buffering);
  const x = useRef(new Animated.Value(0)).current;
  const here = useRef(new Animated.Value(isStill() ? 1 : 0)).current;
  useEffect(() => glideTo(here, 1), [here]);
  const box = useRef<ViewInstance>(null);
  useEffect(() => addBar({ box, colors }), [colors]);

  /** Whether it's pulled up rather than to a side, and how far up it can go then. */
  const isUp = useRef(false);
  const pull = useRef<number | null>(null);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => {
        // Only known here: the way it has come so far is forgotten once it's the bar's.
        isUp.current = g.dy < -12 && Math.abs(g.dy) > Math.abs(g.dx);
        return isUp.current || Math.abs(g.dx) > 12;
      },
      // It may have grown out from under the finger, which is still pulling it.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        pull.current = isUp.current ? placeOf(box.current)?.y ?? null : null;
      },
      onPanResponderMove: (_, g) => {
        if (pull.current) pullUp(-g.dy / pull.current);
        else x.setValue(g.dx);
      },
      onPanResponderTerminate: () => {
        if (pull.current) endPull(false);
        x.setValue(0);
      },
      onPanResponderRelease: (_, g) => {
        if (pull.current) return endPull(-g.dy > pull.current * 0.3 || g.vy < -0.4);
        if (Math.abs(g.dx) > width * 0.35) {
          settleTo(x, Math.sign(g.dx) * width, () => Player.stop());
        } else settleTo(x, 0);
      },
    }),
  ).current;

  if (!track) return null;
  return (
    <View ref={box} collapsable={false} style={styles.place}>
      <Animated.View
        {...pan.panHandlers}
        style={[
          styles.bar,
          { backgroundColor: colors.surface, borderColor: colors.border },
          {
            opacity: Animated.multiply(here, x.interpolate({ inputRange: [-width, 0, width], outputRange: [0, 1, 0] })),
            transform: [
              { translateX: x },
              { translateY: here.interpolate({ inputRange: [0, 1], outputRange: [PLAYER_BAR, 0] }) },
            ],
          },
        ]}
        testID="mini_player"
      >
        <Touch
          accessibilityActions={[{ name: 'dismiss', label: 'Stop' }]}
          accessibilityLabel={`${
            track.title === track.album ? track.title : `${track.title}, ${track.album}`
          }. Open player`}
          accessibilityRole="button"
          onAccessibilityAction={() => Player.stop()}
          onPress={openPlayer}
          style={styles.press}
        >
          <Cover uri={track.cover} width={BAR.cover} height={BAR.cover} mediaType="audio" round={BAR.round} />
          <BarNames track={track} />
        </Touch>
        {wide ? <IconButton name="previous" label="Previous part" onPress={() => Player.previous()} /> : null}
        {buffering ? (
          <ActivityIndicator color={colors.text} style={styles.spinner} />
        ) : (
          <IconButton
            name={playing ? 'pause' : 'play'}
            label={playing ? 'Pause' : 'Play'}
            size={BAR.sign}
            onPress={() => (playing ? Player.pause() : Player.play())}
            testID="mini_play_pause"
          />
        )}
        {wide ? <IconButton name="next" label="Next part" onPress={() => Player.next()} /> : null}
        <Place />
      </Animated.View>
    </View>
  );
}

/** What the bar says. */
export function BarNames({ track }: { track: Track }) {
  return (
    <View style={styles.names}>
      <Txt kind="item" maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {track.title}
      </Txt>
      {track.aloud ? (
        <Left track={track} />
      ) : (
        <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} tone="muted">
          {track.album}
        </Txt>
      )}
    </View>
  );
}

/** What the phone reads aloud, and how long that goes on. */
function Left({ track }: { track: Track }) {
  const parts = usePlayer(s => s.queue.tracks.length);
  const speed = usePlayer(s => s.speed);
  const position = usePosition(5000);
  const minutes = Math.max(0, track.seconds - position / 1000) / 60 / speed;
  return (
    <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} tone="muted" testID="mini_left">
      {[parts > 1 ? track.album : track.artist, `${sayMinutes(minutes)} left`].filter(Boolean).join(' · ')}
    </Txt>
  );
}

/** Kept apart so the clock redraws this line and nothing else. */
function Place() {
  const colors = useColors();
  const position = usePosition(1000);
  const track = useCurrentTrack();
  const duration = usePlayer(s => s.durationMs) || (track?.seconds ?? 0) * 1000;
  const part = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <View pointerEvents="none" style={[styles.track, { backgroundColor: `${colors.text}26` }]}>
      <View style={[styles.line, { width: `${part * 100}%`, backgroundColor: colors.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  place: { marginHorizontal: space.m },
  bar: {
    minHeight: PLAYER_BAR,
    borderRadius: radius.l,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: BAR.end,
  },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: BAR.edge },
  names: { flex: 1, paddingVertical: space.s, gap: 1 },
  spinner: { width: 48 },
  track: { position: 'absolute', left: space.l, right: space.l, bottom: 0, height: BAR.line, borderRadius: 2 },
  line: { height: BAR.line, borderRadius: 2 },
});
