import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, useColors } from '../theme';
import { Icon, Txt } from './base';

/** Says that something is on one of the curated lists, where it stands among what isn't. */
export function CuratedBadge({ ink, style }: { ink?: string; style?: StyleProp<ViewStyle> }) {
  const { text } = useColors();
  const color = ink ?? text;
  return (
    <View
      accessible
      accessibilityLabel="From the curated lists"
      style={[styles.badge, { backgroundColor: `${color}24` }, style]}
      testID="curated_badge"
    >
      <Icon name="curated" size={16} color={color} />
      <Txt kind="small" maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.word, { color }]}>
        Curated
      </Txt>
    </View>
  );
}

/** Its sign alone, before a line of small letters. What's pressed there says it in words. */
export const CuratedSign = ({ color }: { color?: string }) => {
  const { accent } = useColors();
  return <Icon name="curated" size={16} color={color ?? accent} />;
};

/** A line of small letters with the sign before it. */
export const SignedLine = ({
  signed,
  style,
  children,
}: {
  signed?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactElement;
}) =>
  signed ? (
    <View style={[styles.line, style]}>
      <CuratedSign />
      <View style={styles.words}>{children}</View>
    </View>
  ) : (
    <View style={style}>{children}</View>
  );

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    minHeight: 26,
    paddingLeft: 7,
    paddingRight: 10,
    borderRadius: radius.pill,
  },
  word: { fontWeight: '600' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  words: { flexShrink: 1 },
});
