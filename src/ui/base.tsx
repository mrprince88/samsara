import React, { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Animated,
  PixelRatio,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextInstance,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { radius, space, type, useColors } from '../theme';
import { Icon } from './icon';
import type { IconName } from './icons';
import { Fluttering } from './Mark';
import { Burst, glideTo, Press, SwapIcon, Touch, useBreath } from './motion';
import { say } from './voice';

export { Icon };

export function Txt({
  kind = 'body',
  tone = 'text',
  style,
  ...rest
}: TextProps & {
  kind?: keyof typeof type;
  tone?: 'text' | 'muted' | 'primary' | 'onPrimary' | 'accent' | 'danger';
  ref?: Ref<TextInstance>;
}) {
  const colors = useColors();
  // Android enlarges line heights less than letters, which would cut the tails off g and y in large text.
  const large = PixelRatio.getFontScale() > 1.2;
  return (
    <Text
      // A long word may not fit under a cover any more.
      android_hyphenationFrequency={large ? 'normal' : 'none'}
      {...rest}
      style={[type[kind], large && styles.naturalLines, { color: colors[tone] }, style]}
    />
  );
}

export function IconButton({
  name,
  label,
  onPress,
  onLongPress,
  color,
  size = 24,
  disabled,
  selected,
  filled,
  testID,
  children,
}: {
  name: IconName;
  /** Spoken by screen readers. */
  label: string;
  onPress: (event: GestureResponderEvent) => void;
  onLongPress?: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  selected?: boolean;
  /** On a disc, for a button that floats over a picture or a glow. */
  filled?: boolean;
  testID?: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onLongPress={onLongPress}
      onPress={onPress}
      shrink={0.82}
      style={[styles.iconButton, filled && styles.filled, disabled && styles.disabled]}
      testID={testID}
    >
      {filled ? <View style={[styles.disc, { backgroundColor: colors.dark ? '#00000059' : '#FFFFFF99' }]} /> : null}
      <SwapIcon name={name} size={size} color={color ?? colors.text} />
      {children}
    </Press>
  );
}

export function Button({
  title,
  icon,
  onPress,
  quiet,
  loading,
  disabled,
  selected,
  inBar,
  accessibilityHint,
  style,
  testID,
}: {
  title: string;
  icon?: IconName;
  onPress: () => void;
  accessibilityHint?: string;
  /** For anything that isn't the main thing to do here. */
  quiet?: boolean;
  /** For a button that switches something on. */
  selected?: boolean;
  /** For one in a bar, which doesn't grow with the letters: two lines of the largest still fit in it. */
  inBar?: boolean;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const colors = useColors();
  const front = !quiet ? colors.onPrimary : selected ? colors.onPrimarySoft : colors.text;
  const back = !quiet ? colors.primary : selected ? colors.primarySoft : colors.raised;
  return (
    <Press
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading, selected }}
      disabled={disabled || loading}
      onPress={onPress}
      shrink={0.97}
      style={[
        styles.button,
        quiet && styles.quietButton,
        { backgroundColor: back },
        disabled && styles.disabled,
        style,
      ]}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator color={front} size="small" />
      ) : (
        icon && (
          <View>
            <Burst on={Boolean(selected)} colors={[colors.primary, colors.accent, colors.text]} />
            <SwapIcon name={icon} size={quiet ? 20 : 22} color={front} />
          </View>
        )
      )}
      <Txt
        kind="heading"
        maxFontSizeMultiplier={inBar ? 1.3 : undefined}
        style={[styles.shrink, styles.centred, { color: front }]}
      >
        {title}
      </Txt>
    </Press>
  );
}

export function TextButton({
  title,
  onPress,
  tone = 'primary',
  testID,
}: {
  title: string;
  onPress: () => void;
  tone?: 'primary' | 'danger' | 'muted';
  testID?: string;
}) {
  const colors = useColors();
  return (
    <Touch
      accessibilityRole="button"
      android_ripple={{ color: colors.border }}
      onPress={onPress}
      style={styles.textButton}
      testID={testID}
    >
      <Txt kind="heading" tone={tone}>
        {title}
      </Txt>
    </Touch>
  );
}

export function Chip({
  title,
  onPress,
  selected,
  empty,
  label,
  onLayout,
  testID,
}: {
  title: string;
  /** There's nothing behind it. */
  empty?: boolean;
  /** What a screen reader says, where that isn't the title. */
  label?: string;
  /** Says where in its row it begins. */
  onLayout?: (x: number) => void;
  onPress?: () => void;
  /** Leave out for a chip that isn't a switch. */
  selected?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  // Seen through, or a grey page's light has just the same grey.
  const ground = colors.dark ? '#FFFFFF17' : colors.raised;
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={selected === undefined ? undefined : { selected, disabled: empty }}
      disabled={!onPress || empty}
      // Drawn at 40, and pressed at 48.
      hitSlop={4}
      onLayout={onLayout && (e => onLayout(e.nativeEvent.layout.x))}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? colors.primary : ground }, empty && styles.empty]}
      testID={testID}
    >
      <Txt kind="label" style={[styles.chipText, { color: selected ? colors.onPrimary : colors.text }]}>
        {title}
      </Txt>
    </Press>
  );
}

export function Notice({
  text,
  icon,
  onPress,
  style,
}: {
  text: string;
  icon?: IconName;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  return (
    <Press
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
      onPress={onPress}
      shrink={0.98}
      style={[styles.notice, { backgroundColor: colors.surface }, style]}
    >
      {icon && (
        <View style={[styles.noticeIcon, { backgroundColor: colors.primarySoft }]}>
          <Icon name={icon} size={20} color={colors.onPrimarySoft} />
        </View>
      )}
      <Txt kind="label" style={styles.flex}>
        {text}
      </Txt>
      {onPress && <Icon name="chevron_right" size={18} color={colors.muted} />}
    </Press>
  );
}

/** Stands in for something on its way, in its shape. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const breath = useBreath(true);
  return (
    <Animated.View
      style={[
        styles.skeleton,
        { backgroundColor: colors.raised },
        style,
        { opacity: breath.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.9] }) },
      ]}
    />
  );
}

export function Loading({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View accessibilityLabel="Loading" accessible style={[styles.centered, style]}>
      <Fluttering />
    </View>
  );
}

export function FullMessage({
  icon,
  title,
  text,
  action,
  onAction,
  second,
  onSecond,
  quiet = false,
}: {
  icon: IconName;
  title: string;
  text?: string;
  action?: string;
  onAction?: () => void;
  /** Another way out, under the first. */
  second?: string;
  onSecond?: () => void;
  /** What the page always says when it's empty, rather than something that just happened. */
  quiet?: boolean;
}) {
  const colors = useColors();
  useEffect(() => {
    if (!quiet) say(text ? `${title}. ${text}` : title);
  }, [quiet, title, text]);
  return (
    <View style={styles.centered}>
      <View style={[styles.messageIcon, { backgroundColor: colors.primarySoft }]}>
        <Icon name={icon} size={34} color={colors.onPrimarySoft} />
      </View>
      <Txt accessibilityRole="header" kind="title" style={styles.messageTitle}>
        {title}
      </Txt>
      {text ? (
        <Txt tone="muted" style={styles.messageText}>
          {text}
        </Txt>
      ) : null}
      {action && onAction ? <Button title={action} onPress={onAction} style={styles.messageAction} /> : null}
      {second && onSecond ? <TextButton title={second} onPress={onSecond} /> : null}
    </View>
  );
}

/** A few choices side by side. The mark slides to the one that's made. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  tabs,
  onCard,
}: {
  options: readonly { value: T; title: string; testID?: string }[];
  value: T;
  onChange: (value: T) => void;
  /** What the choice is about, for screen readers. */
  label: string;
  /** Each choice shows a different page. */
  tabs?: boolean;
  /** It lies on something that already has its background. */
  onCard?: boolean;
}) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const index = options.findIndex(option => option.value === value);
  const at = useRef(new Animated.Value(index)).current;
  useEffect(() => glideTo(at, index), [at, index]);
  const each = width / options.length;
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole={tabs ? 'tablist' : 'radiogroup'}
      onLayout={e => setWidth(e.nativeEvent.layout.width - SEGMENT_EDGE * 2)}
      style={[styles.segments, { backgroundColor: onCard ? colors.raised : colors.surface }]}
    >
      {width > 0 ? (
        <Animated.View
          style={[
            styles.segmentMark,
            { width: each, backgroundColor: colors.primary, transform: [{ translateX: Animated.multiply(at, each) }] },
          ]}
        />
      ) : null}
      {options.map((option, i) => {
        const chosen = i === index;
        return (
          <Touch
            key={option.value}
            accessibilityRole={tabs ? 'tab' : 'radio'}
            accessibilityState={tabs ? { selected: chosen } : { checked: chosen }}
            onPress={() => onChange(option.value)}
            style={styles.segment}
            testID={option.testID}
          >
            <Txt kind="heading" style={[styles.centerText, { color: chosen ? colors.onPrimary : colors.text }]}>
              {option.title}
            </Txt>
          </Touch>
        );
      })}
    </View>
  );
}

/** Shows whether something is on. The row it stands in is what's pressed. */
export function Toggle({ on }: { on: boolean }) {
  const colors = useColors();
  const at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => glideTo(at, on ? 1 : 0, 220), [at, on]);
  return (
    <View
      style={[
        styles.toggle,
        { backgroundColor: on ? colors.primary : colors.raised, borderColor: on ? colors.primary : colors.outline },
      ]}
    >
      <Animated.View
        style={[
          styles.knob,
          { backgroundColor: on ? colors.onPrimary : colors.outline },
          { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] },
        ]}
      />
    </View>
  );
}

/** How far through something you are. Always goes with words that say the same. */
export function Progress({ value }: { value: number }) {
  const colors = useColors();
  // A little of it always shows.
  const part = Math.max(0.02, Math.min(1, value));
  const filled = useRef(new Animated.Value(0)).current;
  useEffect(() => glideTo(filled, part, 700), [filled, part]);
  return (
    <View style={[styles.track, { backgroundColor: colors.dark ? '#FFFFFF26' : '#0000001F' }]}>
      <Animated.View style={[styles.fill, { backgroundColor: colors.accent, transform: [{ scaleX: filled }] }]} />
    </View>
  );
}

/** A ring that fills clockwise, made of two half circles turning behind a mask. */
export function ProgressRing({ value, size = 30, color }: { value: number; size?: number; color: string }) {
  const turn = Math.max(0, Math.min(1, value)) * 360;
  const half = size / 2;
  const arc = {
    width: size,
    height: size,
    borderRadius: half,
    borderWidth: 2,
    borderColor: color,
  };
  const side = (left: boolean, angle: number) => (
    <View style={[styles.halfRing, { width: half, height: size, left: left ? 0 : half }]}>
      <View
        style={{
          width: size,
          height: size,
          left: left ? 0 : -half,
          transform: [{ rotate: `${angle}deg` }],
        }}
      >
        <View style={[styles.halfRing, { width: half, height: size, left: left ? half : 0 }]}>
          <View style={[arc, { left: left ? -half : 0 }]} />
        </View>
      </View>
    </View>
  );
  return (
    <View pointerEvents="none" style={[styles.ring, { width: size, height: size }]}>
      {side(false, Math.min(180, turn))}
      {side(true, Math.max(0, turn - 180))}
    </View>
  );
}

const SEGMENT_EDGE = 4;

const styles = StyleSheet.create({
  naturalLines: { lineHeight: undefined },
  flex: { flex: 1 },
  disabled: { opacity: 0.45 },
  shrink: { flexShrink: 1 },
  centerText: { textAlign: 'center' },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  filled: { borderRadius: radius.pill },
  disc: { position: 'absolute', width: 42, height: 42, borderRadius: radius.pill },
  centred: { textAlign: 'center' },
  button: {
    minHeight: 58,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  quietButton: { minHeight: 50, paddingHorizontal: space.gutter },
  textButton: {
    minHeight: 48,
    paddingHorizontal: space.m,
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  empty: { opacity: 0.4 },
  chip: {
    minHeight: 40,
    paddingHorizontal: space.gutter,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipText: { fontWeight: '500' },
  notice: {
    padding: 14,
    paddingRight: space.gutter,
    borderRadius: radius.l,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  noticeIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skeleton: { borderRadius: radius.m },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  messageIcon: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageTitle: { marginTop: space.l, textAlign: 'center' },
  messageText: { marginTop: space.s, textAlign: 'center', maxWidth: 320 },
  messageAction: { marginTop: space.l },
  segments: { flexDirection: 'row', borderRadius: radius.pill, padding: SEGMENT_EDGE },
  segmentMark: {
    position: 'absolute',
    left: SEGMENT_EDGE,
    top: SEGMENT_EDGE,
    bottom: SEGMENT_EDGE,
    borderRadius: radius.pill,
  },
  segment: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    paddingVertical: space.s,
  },
  toggle: { width: 52, height: 32, borderRadius: radius.pill, borderWidth: 2, padding: 4 },
  knob: { width: 20, height: 20, borderRadius: radius.pill },
  track: { height: 5, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, transformOrigin: 'left' },
  ring: { position: 'absolute' },
  halfRing: { position: 'absolute', overflow: 'hidden' },
});
