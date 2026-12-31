import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { radius, space, useColors } from '../theme';
import { Icon, Txt } from './base';
import type { IconName } from './icons';
import { Press } from './motion';

/** The way from reading to listening, or back, that says where someone will land. */
export function FromHere({
  icon,
  title,
  text,
  raised,
  plays,
  busy = false,
  onPress,
  testID,
}: {
  icon: IconName;
  title: string;
  text: string;
  /** It lies on something that's raised already. */
  raised?: boolean;
  /** Something starts to play, rather than to open. */
  plays?: boolean;
  /** It was pressed, and what it leads to is on its way. */
  busy?: boolean;
  onPress: () => void | Promise<unknown>;
  testID: string;
}) {
  const colors = useColors();
  const [pressed, setWaiting] = useState(false);
  const waiting = pressed || busy;
  return (
    <Press
      accessibilityLabel={`${title}. ${text}`}
      accessibilityRole="button"
      accessibilityState={{ busy: waiting }}
      disabled={waiting}
      onPress={() => {
        const done = onPress();
        if (!done) return;
        setWaiting(true);
        done.finally(() => setWaiting(false));
      }}
      shrink={0.98}
      style={[styles.row, { backgroundColor: raised ? colors.raised : colors.surface }]}
      testID={testID}
    >
      <Icon name={icon} size={24} color={colors.accent} />
      <View style={styles.words}>
        <Txt kind="item" maxFontSizeMultiplier={1.4} numberOfLines={1}>
          {title}
        </Txt>
        <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} tone="muted">
          {text}
        </Txt>
      </View>
      {plays ? (
        <View style={[styles.play, { backgroundColor: colors.primary }]}>
          {waiting ? (
            <ActivityIndicator color={colors.onPrimary} />
          ) : (
            <Icon name="play" size={21} color={colors.onPrimary} />
          )}
        </View>
      ) : waiting ? (
        <ActivityIndicator color={colors.muted} />
      ) : (
        <Icon name="chevron_right" size={20} color={colors.muted} />
      )}
    </Press>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingLeft: space.gutter,
    paddingRight: 10,
    paddingVertical: space.s,
    borderRadius: radius.l,
  },
  words: { flex: 1, gap: 1 },
  play: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
