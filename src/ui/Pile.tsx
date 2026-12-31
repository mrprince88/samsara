import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useColors } from '../theme';
import { edgesOf } from '../theme/colors';
import { colorOfLook, useLook } from '../theme/looks';
import { glideTo, isStill } from './motion';

/** How far each edge stands out above the one before it. */
const STEP = 5;
/** How much of it is under the cover, so that nothing shows between them at its round corners. */
const UNDER = 24;

/** Room above a cover that lies on a pile. */
export const PILE = STEP * 2;

/** What a cover lies on when there are more behind it: the tops of the next two, in its own colours. */
export function Pile({
  uri,
  width,
  round,
  large,
  hidden,
}: {
  uri: string;
  width: number;
  round: number;
  large?: boolean;
  /** The cover isn't there yet. They come up from behind it when it is. */
  hidden?: boolean;
}) {
  const { dark } = useColors();
  const look = useLook(uri);
  const edges = edgesOf(look ? colorOfLook(look, uri) : null, dark);
  const step = large ? STEP * 1.4 : STEP;
  const up = useRef(new Animated.Value(hidden === undefined || isStill() ? 1 : 0)).current;
  useEffect(() => {
    if (hidden === false) glideTo(up, 1, 320);
  }, [hidden, up]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {[1, 0].map(i => {
        const rise = step * (i + 1);
        const inset = Math.round(width * 0.055 * (i + 1));
        return (
          <Animated.View
            key={i}
            style={[
              styles.edge,
              {
                top: -rise,
                left: inset,
                right: inset,
                height: rise + UNDER,
                borderTopLeftRadius: round,
                borderTopRightRadius: round,
                backgroundColor: edges[i],
                transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [rise, 0] }) }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: 'absolute' },
});
