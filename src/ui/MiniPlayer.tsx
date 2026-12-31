import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, PanResponder, StyleSheet, useWindowDimensions, View } from 'react-native';
import { sayMinutes } from '../data/place';
import { navigationRef } from '../nav/actions';
import { Player } from '../native';
import { useCurrentTrack, usePlayer, usePosition, type Track } from '../state/player';
import { radius, space, useColors, useLayout } from '../theme';
import { IconButton, Txt } from './base';
import { Cover } from './Cover';
import { PLAYER_BAR } from './dock';
import { isStill, springTo, Touch } from './motion';

const openPlayer = () => navigationRef.navigate('Player');

/** Tap or swipe up to open the player; swipe it aside to stop. */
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
  const risen = useRef(new Animated.Value(isStill() ? 1 : 0)).current;
  useEffect(() => springTo(risen, 1, 8, 12), [risen]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 || g.dy < -12,
      onPanResponderMove: (_, g) => x.setValue(Math.abs(g.dx) > Math.abs(g.dy) ? g.dx : 0),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -30 && Math.abs(g.dy) > Math.abs(g.dx)) openPlayer();
        if (Math.abs(g.dx) > width * 0.35) {
          Animated.timing(x, {
            toValue: Math.sign(g.dx) * width,
            duration: 160,
            useNativeDriver: true,
          }).start(() => Player.stop());
        } else {
          Animated.spring(x, {
            toValue: 0,
            bounciness: 0,
            useNativeDriver: true,
          }).start();
        }
      },
    }),
  ).current;

  if (!track) return null;
  return (
    <Animated.View
      {...pan.panHandlers}
      style={[
        styles.bar,
        { backgroundColor: colors.surface, borderColor: colors.border },
        {
          opacity: Animated.multiply(risen, x.interpolate({ inputRange: [-width, 0, width], outputRange: [0, 1, 0] })),
          transform: [
            { translateX: x },
            { translateY: risen.interpolate({ inputRange: [0, 1], outputRange: [PLAYER_BAR, 0] }) },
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
        <Cover uri={track.cover} width={46} height={46} mediaType="audio" round={11} />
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
      </Touch>
      {wide ? <IconButton name="previous" label="Previous part" onPress={() => Player.previous()} /> : null}
      {buffering ? (
        <ActivityIndicator color={colors.text} style={styles.spinner} />
      ) : (
        <IconButton
          name={playing ? 'pause' : 'play'}
          label={playing ? 'Pause' : 'Play'}
          size={28}
          onPress={() => (playing ? Player.pause() : Player.play())}
          testID="mini_play_pause"
        />
      )}
      {wide ? <IconButton name="next" label="Next part" onPress={() => Player.next()} /> : null}
      <Place />
    </Animated.View>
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
  bar: {
    minHeight: PLAYER_BAR,
    marginHorizontal: space.m,
    borderRadius: radius.l,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 6,
  },
  press: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingLeft: 9 },
  names: { flex: 1, paddingVertical: space.s, gap: 1 },
  spinner: { width: 48 },
  track: { position: 'absolute', left: space.l, right: space.l, bottom: 0, height: 2.5, borderRadius: 2 },
  line: { height: 2.5, borderRadius: 2 },
});
