import React, { useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, type LayoutRectangle } from 'react-native';
import { useFlight } from '../state/flight';
import { space, useColors, useLayout } from '../theme';
import { Txt } from './base';
import { glideTo, Touch } from './motion';

/** How high they are. */
export const PARTS_HEIGHT = 48;

/** Where to scroll to for one of them, with some of the one before it still to be seen. */
const before = ({ x, width }: LayoutRectangle) => Math.max(0, x - width);

/** They're large already. Any larger, the last of four would be out of sight, and nothing would say that it's there. */
const MOST = 1.15;

const isSame = (a: LayoutRectangle | undefined, b: LayoutRectangle) => a?.x === b.x && a.width === b.width;

/** Where they were, and which one was open last, by what they're parts of. */
let measured: { fontScale: number; places: Record<string, LayoutRectangle> } = { fontScale: 0, places: {} };
const open: Record<string, string> = {};

/** The parts of a home under the name of the app. The mark under the one that's open moves to the next. */
export function PartNames<T extends string>({
  names,
  part,
  label,
  onChoose,
}: {
  names: readonly T[];
  part: T;
  /** What they're parts of, for screen readers. */
  label: string;
  onChoose: (part: T) => void;
}) {
  const colors = useColors();
  const row = useRef<React.ElementRef<typeof ScrollView>>(null);
  const { fontScale } = useLayout();
  const [places, setPlaces] = useState(() => (measured.fontScale === fontScale ? measured.places : {}));
  useEffect(() => {
    measured = { fontScale, places };
  }, [fontScale, places]);
  const place = places[part] as LayoutRectangle | undefined;
  const index = names.indexOf(part);

  // On a small phone they don't all fit, and the one that's open has to be seen whole.
  const left = place && before(place);
  const isMoved = useRef(false);
  useEffect(() => {
    if (left === undefined) return;
    row.current?.scrollTo({ x: left, animated: isMoved.current });
    isMoved.current = true;
  }, [left]);

  // Each part has these names over it. The mark of one that's only just been built sets out from where the last one was.
  const [at] = useState(() => new Animated.Value(Math.max(0, names.indexOf((open[label] ?? part) as T))));
  useEffect(() => {
    open[label] = part;
    // Under something that flies there nobody sees it move.
    if (useFlight.getState().flight) at.setValue(index);
    else glideTo(at, index);
  }, [at, index, label, part]);
  const inputRange = names.map((_, i) => i);
  const isMeasured = names.length > 1 && names.every(name => places[name]);

  return (
    <ScrollView
      ref={row}
      accessibilityLabel={label}
      accessibilityRole="tablist"
      contentContainerStyle={styles.parts}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
    >
      {names.map(name => {
        const chosen = name === part;
        return (
          <Touch
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: chosen }}
            hitSlop={{ left: 8, right: 8 }}
            onLayout={({ nativeEvent: { layout } }) =>
              setPlaces(known => (isSame(known[name], layout) ? known : { ...known, [name]: layout }))
            }
            onPress={() => onChoose(name)}
            style={styles.part}
            testID={`part_${name}`}
          >
            <Txt kind="title" maxFontSizeMultiplier={MOST} tone={chosen ? 'text' : 'muted'} style={styles.name}>
              {name}
            </Txt>
          </Touch>
        );
      })}
      {place && isMeasured ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.mark,
            {
              width: place.width,
              backgroundColor: colors.accent,
              transform: [
                { translateX: at.interpolate({ inputRange, outputRange: names.map(name => places[name].x) }) },
                {
                  scaleX: at.interpolate({
                    inputRange,
                    outputRange: names.map(name => places[name].width / place.width),
                  }),
                },
              ],
            },
          ]}
        />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 0, height: PARTS_HEIGHT },
  parts: { gap: 20, paddingHorizontal: space.l },
  part: { height: PARTS_HEIGHT, justifyContent: 'center' },
  name: { fontSize: 20 },
  mark: { position: 'absolute', left: 0, bottom: 3, height: 3, borderRadius: 2, transformOrigin: 'left' },
});
