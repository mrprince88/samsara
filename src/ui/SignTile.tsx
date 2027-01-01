import React from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, space, useColors, useLayout } from '../theme';
import type { Subject } from '../theme/subjects';
import { Txt } from './base';
import { usePane } from './dock';
import { Press } from './motion';
import { Sign } from './SubjectArt';

/** Side by side: two in a row, three on a small tablet and four where there's room for them. */
export const SignTiles = ({ children }: { children: React.ReactNode }) => <View style={styles.tiles}>{children}</View>;

/** Around each of them. */
const GAP = 6;
const EDGE = space.l - GAP;
const SIGN = 118;
/** How far the tile's foot cuts into the sign. */
const BELOW = 28;
const LARGEST = 1.3;
const NAME = 20;
/** How wide a letter of a name is, for its size. */
const LETTER = 0.56;

/** What there is on a subject, or in a part of a list. Its sign stands under the words and never behind them. */
export function SignTile({
  name,
  count,
  subject,
  lines = 1,
  onPress,
  testID,
}: {
  name: string;
  count: string;
  subject: Subject;
  /** How many its name may take. Tiles that stand together have to agree on it. */
  lines?: number;
  onPress: () => void;
  testID: string;
}) {
  const colors = useColors();
  const { fontScale } = useLayout();
  const pane = usePane();
  const row = pane >= 900 ? 4 : pane >= 560 ? 3 : 2;
  // No word of it may be broken in two, so a long one makes the letters a little smaller.
  const longest = Math.max(...name.split(/\s+/).map(word => word.length));
  const fitting = ((pane - 2 * EDGE) / row - 2 * GAP - 2 * space.gutter) / (longest * LETTER);
  const size = Math.min(NAME * Math.min(fontScale, LARGEST), fitting);
  const words = (lines * 25 + 18) * Math.min(fontScale, LARGEST);
  return (
    <View style={{ width: `${100 / row}%`, padding: GAP }}>
      <Press
        accessibilityLabel={`${name}, ${count}`}
        accessibilityRole="button"
        onPress={onPress}
        shrink={0.97}
        style={[
          styles.tile,
          { height: Math.round(space.gutter + words + SIGN - BELOW - 4), backgroundColor: colors.surface },
        ]}
        testID={testID}
      >
        <View style={styles.sign}>
          <Sign subject={subject} size={SIGN} />
        </View>
        <Txt
          // A long name is set a little smaller rather than cut off.
          adjustsFontSizeToFit
          allowFontScaling={false}
          kind="title"
          minimumFontScale={0.75}
          numberOfLines={lines}
          style={{ fontSize: size, lineHeight: Math.round(size * 1.25) }}
        >
          {name}
        </Txt>
        <Txt kind="label" maxFontSizeMultiplier={LARGEST} tone="muted">
          {count}
        </Txt>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: EDGE, paddingVertical: GAP },
  tile: { borderRadius: radius.l, overflow: 'hidden', padding: space.gutter },
  sign: { position: 'absolute', right: -20, bottom: -BELOW },
});
