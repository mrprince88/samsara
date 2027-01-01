import React, { useRef, type ReactNode } from 'react';
import { StyleSheet, View, type PressableProps, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';
import type { Pressed } from '../state/flight';
import { radius } from '../theme';
import { Press } from './motion';

/** Something to press that a page grows out of: a tile, a row, or the name over a shelf. All that's in it goes along. */
export function Opener({
  onOpen,
  ground,
  round = 0,
  style,
  inside,
  children,
  ...rest
}: Omit<PressableProps, 'onPress' | 'style' | 'children'> & {
  onOpen: (card: Pressed) => void;
  /** The colour it has, if it isn't that of the page, and how round its corners are. */
  ground?: string;
  round?: number;
  /** How it stands on the page. */
  style?: StyleProp<ViewStyle>;
  /** How things stand in it. */
  inside?: StyleProp<ViewStyle>;
  /** How small it gets under a finger. */
  shrink?: number;
  children: ReactNode;
}) {
  const box = useRef<ViewInstance>(null);
  const content = useRef<ViewInstance>(null);
  const face = <View style={[styles.face, inside]}>{children}</View>;
  return (
    <View ref={box} collapsable={false} style={style}>
      <Press
        accessibilityRole="button"
        shrink={0.98}
        {...rest}
        onPress={() => onOpen({ box, content, round, ground, face })}
        style={{ backgroundColor: ground, borderRadius: round }}
      >
        <View ref={content} collapsable={false} style={[inside, { borderRadius: round }]}>
          {children}
        </View>
      </Press>
    </View>
  );
}

/** The same for a button that looks as it does everywhere. */
export function Out({
  onOpen,
  round = radius.pill,
  fixed,
  children,
}: {
  onOpen: (card: Pressed) => void;
  round?: number;
  /** It stands in the bar at the bottom, which isn't there while the page is open, but is when it's closed. */
  fixed?: boolean;
  /** It has to call `open` when it's pressed. */
  children: (open: () => void) => ReactNode;
}) {
  const box = useRef<ViewInstance>(null);
  const content = useRef<ViewInstance>(null);
  return (
    <View ref={box} collapsable={false}>
      <View ref={content} collapsable={false}>
        {children(() => onOpen({ box, content, round, fixed, face: children(() => {}) }))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  face: StyleSheet.absoluteFill,
});
