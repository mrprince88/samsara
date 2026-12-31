import React, { useRef } from 'react';
import { Animated, Image, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import GlideView from '../native/GlideNativeComponent';
import { useColors } from '../theme';
import { voiceColors } from '../theme/voices';
import { Icon, Txt } from './base';
import { useFront } from './Lights';
import { Touch } from './motion';

const Glide = Animated.createAnimatedComponent(GlideView);

/** The same as in scripts/icons.py, which draws the ring's pieces. */
const RIM = 318;
const ANGLE = 18;
const PIECE = 120;
/** What's lit stands out this far above the ring. */
const OUT = 6;
const HUB = RIM + OUT;
/** How far the finger goes from one voice to the next: as far as the names on the ring do. */
const STEP = 88;
const SEEN = 5;

export interface Stop {
  key: string;
  title: string;
  /** Where it's from. */
  accent: string;
  /** Which of the voices' colours is its own. None for the phone's own choice. */
  color: number | null;
  /** It isn't on the phone yet. */
  away: boolean;
}

/** Voices on the rim of a dial that turns under the thumb. The one at the top is the one that reads. */
export function VoiceDial({
  stops,
  start,
  front,
  onFront,
  height,
  width,
}: {
  stops: readonly Stop[];
  /** Which one is at the top to begin with. */
  start: number;
  front: number;
  onFront: (index: number) => void;
  height: number;
  width: number;
}) {
  const colors = useColors();
  const x = useRef(new Animated.Value(start * STEP)).current;
  const pager = useRef<ScrollViewInstance>(null);
  useFront(x, STEP, stops.length, onFront);
  const turnTo = (index: number) => pager.current?.scrollTo({ x: index * STEP, animated: false });

  const { accent } = stops[front];
  let first = front;
  while (first > 0 && stops[first - 1].accent === accent) first--;
  let previous = first - 1;
  while (previous > 0 && stops[previous - 1].accent === stops[previous].accent) previous--;
  const next = stops.findIndex((stop, i) => i > front && stop.accent !== accent);

  return (
    <View style={[styles.cut, { height, width }]}>
      <Glide
        onGlide={Animated.event([{ nativeEvent: { x } }], { useNativeDriver: true })}
        first={start}
        step={STEP}
        style={{ height, width }}
      >
        <View style={[styles.ring, { left: width / 2 - RIM, backgroundColor: colors.raised }]} />
        <View style={[styles.hole, { left: width / 2 - RIM + 78, backgroundColor: colors.surface }]} />
        {stops.map((stop, i) => (
          <OnRing key={stop.key} stop={stop} index={i} x={x} left={(width - PIECE) / 2} />
        ))}
        <ScrollView
          ref={pager}
          contentContainerStyle={{
            width: (stops.length - 1) * STEP + width,
            paddingHorizontal: (width - STEP) / 2,
          }}
          horizontal
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          style={StyleSheet.absoluteFill}
          testID="voice_dial"
        >
          {stops.map((stop, i) => (
            <Touch
              key={stop.key}
              accessibilityLabel={[stop.title, stop.accent, stop.away && 'not on your phone yet']
                .filter(Boolean)
                .join(', ')}
              accessibilityRole="button"
              accessibilityState={{ selected: i === front }}
              onPress={() => turnTo(i)}
              style={{ width: STEP }}
              testID="voice"
            />
          ))}
        </ScrollView>
      </Glide>
      <View pointerEvents="box-none" style={styles.accents}>
        <Turn icon="chevron_left" to={stops[previous]} onPress={() => turnTo(previous)} />
        <Txt kind="item" maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.accent}>
          {accent}
        </Txt>
        <Turn icon="chevron_right" to={stops[next]} onPress={() => turnTo(next)} />
      </View>
    </View>
  );
}

/** Goes on to the voices from another place. */
function Turn({
  icon,
  to,
  onPress,
}: {
  icon: 'chevron_left' | 'chevron_right';
  to: Stop | undefined;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Touch
      accessibilityLabel={to?.accent}
      accessibilityRole="button"
      android_ripple={{ color: colors.border, borderless: true, radius: 24 }}
      disabled={!to}
      onPress={onPress}
      style={[styles.turn, !to && styles.none]}
      testID={icon === 'chevron_left' ? 'accent_before' : 'accent_after'}
    >
      <Icon name={icon} size={22} color={colors.muted} />
    </Touch>
  );
}

const OnRing = React.memo(function OnRing({
  stop,
  index,
  x,
  left,
}: {
  stop: Stop;
  index: number;
  x: Animated.Value;
  left: number;
}) {
  const colors = useColors();
  const own = stop.color === null ? null : voiceColors(colors.dark)[stop.color];
  const color = stop.away ? colors.muted : own?.color ?? colors.text;
  const at = (points: number[], values: number[]) =>
    x.interpolate({ inputRange: points.map(d => (index + d) * STEP), outputRange: values, extrapolate: 'clamp' });
  const lit = at([-0.6, 0, 0.6], [0, 1, 0]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.piece,
        {
          left,
          opacity: at([-SEEN, 1 - SEEN, SEEN - 1, SEEN], [0, 1, 1, 0]),
          transform: [
            {
              rotate: x.interpolate({
                inputRange: [(index - SEEN) * STEP, (index + SEEN) * STEP],
                outputRange: [`${SEEN * ANGLE}deg`, `${-SEEN * ANGLE}deg`],
                extrapolate: 'clamp',
              }),
            },
          ],
        },
      ]}
    >
      <Image
        fadeDuration={0}
        source={require('./drawings/dial_marks.xml')}
        style={styles.drawn}
        tintColor={colors.outline}
      />
      <Animated.View style={{ opacity: lit }}>
        <Image
          fadeDuration={0}
          source={require('./drawings/dial_piece.xml')}
          style={styles.drawn}
          tintColor={stop.away ? colors.outline : own?.color ?? colors.primary}
        />
      </Animated.View>
      <Txt kind="item" maxFontSizeMultiplier={1.15} numberOfLines={1} style={[styles.name, { color }]}>
        {stop.title}
      </Txt>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: lit }]}>
        <Txt
          kind="item"
          maxFontSizeMultiplier={1.15}
          numberOfLines={1}
          style={[styles.name, { color: stop.away ? colors.surface : own?.ink ?? colors.onPrimary }]}
        >
          {stop.title}
        </Txt>
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  cut: { overflow: 'hidden' },
  ring: { position: 'absolute', top: OUT, width: RIM * 2, height: RIM * 2, borderRadius: RIM },
  hole: { position: 'absolute', top: OUT + 78, width: (RIM - 78) * 2, height: (RIM - 78) * 2, borderRadius: RIM - 78 },
  piece: { position: 'absolute', top: 0, width: PIECE, height: PIECE, transformOrigin: [PIECE / 2, HUB, 0] },
  drawn: { position: 'absolute', top: 0, left: 0, width: PIECE, height: PIECE },
  name: { position: 'absolute', top: 33, left: 0, right: 0, textAlign: 'center', fontSize: 16, lineHeight: 24 },
  accents: {
    position: 'absolute',
    top: 148,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  accent: { minWidth: 132, textAlign: 'center' },
  turn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  none: { opacity: 0 },
});
