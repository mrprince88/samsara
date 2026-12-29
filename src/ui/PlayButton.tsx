import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import type { Item } from '../data/types';
import { Player } from '../native';
import { useCurrentTrack, usePlayer } from '../state/player';
import { playNow } from '../state/start';
import { radius, useColors } from '../theme';
import { Press, SwapIcon } from './motion';

/** Plays a recording from wherever it's shown, or pauses it if it's the one that's on. */
export function PlayButton({
  item,
  size,
  quiet,
  testID,
}: {
  item: Item;
  size: number;
  /** For one of many, in a list. */
  quiet?: boolean;
  testID: string;
}) {
  const colors = useColors();
  const current = useCurrentTrack()?.itemId === item.itemId;
  const playing = usePlayer(s => s.playing) && current;
  const [starting, setStarting] = useState(false);
  const color = quiet ? colors.text : colors.onPrimary;
  return (
    <Press
      accessibilityLabel={`${playing ? 'Pause' : 'Play'} ${item.title}`}
      accessibilityRole="button"
      accessibilityState={{ busy: starting }}
      onPress={() => {
        if (playing) return Player.pause();
        setStarting(true);
        playNow(item).finally(() => setStarting(false));
      }}
      shrink={0.88}
      style={[styles.play, { width: size, height: size, backgroundColor: quiet ? colors.raised : colors.primary }]}
      testID={testID}
    >
      {starting ? (
        <ActivityIndicator color={color} />
      ) : (
        <SwapIcon name={playing ? 'pause' : 'play'} size={Math.round(size * 0.46)} color={color} />
      )}
    </Press>
  );
}

const styles = StyleSheet.create({
  play: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
