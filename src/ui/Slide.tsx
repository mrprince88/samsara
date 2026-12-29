import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { PanResponder, View, type StyleProp, type ViewInstance, type ViewStyle } from 'react-native';

/** Something to slide a finger along, with `count` places to stop at. */
export function Slide({
  count,
  at,
  label,
  words,
  edge = 0,
  onMove,
  onDone,
  style,
  testID,
  children,
}: {
  count: number;
  at: number;
  label: string;
  /** What a screen reader says for where it is. */
  words: string;
  /** How far in from its sides the first and the last place are. */
  edge?: number;
  /** While the finger is still down. */
  onMove?: (at: number) => void;
  onDone: (at: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children: (step: number) => ReactNode;
}) {
  const box = useRef<ViewInstance>(null);
  const [width, setWidth] = useState(0);
  const latest = useRef({ count, edge, at, onMove, onDone });
  useEffect(() => {
    latest.current = { count, edge, at, onMove, onDone };
  });
  const pan = useRef(
    (() => {
      let left = 0;
      let across = 1;
      let aim = 0;
      const find = (x: number) => {
        const now = latest.current;
        const part = (x - left - now.edge) / Math.max(1, across - now.edge * 2);
        return Math.max(0, Math.min(now.count - 1, Math.round(part * (now.count - 1))));
      };
      const move = (x: number) => {
        const to = find(x);
        if (to === aim) return;
        aim = to;
        latest.current.onMove?.(to);
      };
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_, g) => {
          const rect = box.current?.getBoundingClientRect();
          left = rect?.x ?? 0;
          across = rect?.width ?? 1;
          aim = latest.current.at;
          move(g.x0);
        },
        onPanResponderMove: (_, g) => move(g.moveX),
        onPanResponderRelease: () => latest.current.onDone(aim),
        onPanResponderTerminate: () => latest.current.onDone(aim),
      });
    })(),
  ).current;
  return (
    <View
      ref={box}
      {...pan.panHandlers}
      accessible
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityLabel={label}
      accessibilityRole="adjustable"
      accessibilityValue={{ text: words }}
      onAccessibilityAction={e => {
        const to = at + (e.nativeEvent.actionName === 'increment' ? 1 : -1);
        if (to >= 0 && to < count) onDone(to);
      }}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      style={style}
      testID={testID}
    >
      {width > 0 ? children(count > 1 ? (width - edge * 2) / (count - 1) : 0) : null}
    </View>
  );
}
