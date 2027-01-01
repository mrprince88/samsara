import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clearMessage, useMessage } from '../state/messages';
import { radius, space, useColors } from '../theme';
import { Icon, TextButton, Txt } from './base';
import { glideTo, LIGHTS, settleTo, Touch } from './motion';
import { between } from './place';
import { RowRemoval, useReadFirst } from './voice';

/** Whether something that comes and goes is to be drawn at all, and how much of it is there, from 0 to 1. */
function useComing(visible: boolean, ready = true) {
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const here = useRef(new Animated.Value(0)).current;
  const isComing = visible && ready;
  useEffect(() => {
    if (isComing) glideTo(here, 1);
    else if (!visible) glideTo(here, 0, LEAVES, () => setMounted(false));
  }, [here, isComing, visible]);
  return [mounted, here] as const;
}
const LEAVES = 240;

export function Dialog({
  visible,
  title,
  text,
  confirm,
  onConfirm,
  cancel = 'Cancel',
  onCancel,
  danger,
}: {
  visible: boolean;
  title: string;
  text?: string;
  confirm: string;
  onConfirm: () => void;
  /** Null for a dialog that has to be answered. */
  cancel?: string | null;
  onCancel?: () => void;
  danger?: boolean;
}) {
  const colors = useColors();
  const [mounted, here] = useComing(visible);
  return (
    <Modal animationType="none" onRequestClose={onCancel} statusBarTranslucent transparent visible={mounted}>
      <Animated.View style={[styles.shade, { opacity: here }]} />
      <Touch accessible={false} onPress={onCancel} style={styles.scrim}>
        <Animated.View style={[styles.dialogBox, { opacity: here, transform: [{ scale: between(here, 0.92, 1) }] }]}>
          <Touch accessible={false} style={[styles.dialog, { backgroundColor: colors.surface }]}>
            <SheetTitle>{title}</SheetTitle>
            {text ? <Txt tone="muted">{text}</Txt> : null}
            <View style={styles.dialogActions}>
              {cancel !== null && onCancel ? <TextButton title={cancel} tone="muted" onPress={onCancel} /> : null}
              <TextButton title={confirm} tone={danger ? 'danger' : 'primary'} onPress={onConfirm} />
            </View>
          </Touch>
        </Animated.View>
      </Touch>
    </Modal>
  );
}

/** Room on either side of what's in a sheet. */
export const SHEET_SIDE = 20;

/** What a sheet or a question is about. A screen reader starts here. */
export function SheetTitle({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return (
    <Txt ref={useReadFirst()} accessibilityRole="header" kind="title" style={style}>
      {children}
    </Txt>
  );
}

/** Slides up over a darkening page. Drag it down, press beside it or go back to close it. */
export function Sheet({
  visible,
  onClose,
  tall,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  /** Always at its full height, for a long list that does its own scrolling. */
  tall?: boolean;
  children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // It comes up by its own height, so it can't set out before that's known.
  const [high, setHigh] = useState(0);
  const [mounted, here] = useComing(visible, high > 0);
  const drag = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (visible) drag.setValue(0);
  }, [visible, drag]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.8) close.current();
        else settleTo(drag, 0);
      },
      onPanResponderTerminate: () => settleTo(drag, 0),
    }),
  ).current;

  return (
    <Modal animationType="none" onRequestClose={onClose} statusBarTranslucent transparent visible={mounted}>
      <Animated.View style={[styles.shade, { opacity: here }]} />
      <Touch accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.flex} />
      <Animated.View
        onLayout={e => setHigh(e.nativeEvent.layout.height)}
        style={[
          styles.sheet,
          { backgroundColor: colors.surface, maxHeight: height * 0.8 },
          tall && { height: height * 0.8 },
          {
            opacity: high > 0 ? 1 : 0,
            transform: [{ translateY: Animated.add(drag, between(here, high, 0)) }],
          },
        ]}
      >
        <View {...pan.panHandlers} style={styles.gripTouch}>
          <View style={[styles.grip, { backgroundColor: colors.outline }]} />
        </View>
        {tall ? (
          <View style={styles.tall}>{children}</View>
        ) : (
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: SHEET_SIDE,
              paddingTop: space.xs,
              paddingBottom: insets.bottom + space.l,
            }}
          >
            {children}
          </ScrollView>
        )}
      </Animated.View>
    </Modal>
  );
}

export function MessageHost({ bottom }: { bottom: number }) {
  const colors = useColors();
  const now = useMessage(s => s.message);
  // It's still there to be seen while it goes.
  const [message, setMessage] = useState(now);
  if (now && now !== message) setMessage(now);
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!now) return glideTo(shown, 0, LIGHTS, () => setMessage(null));
    shown.setValue(0);
    glideTo(shown, 1, LIGHTS);
  }, [now, shown]);
  useEffect(() => {
    if (!now) return;
    const timer = setTimeout(clearMessage, now.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [now]);
  if (!message) return null;
  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[
        styles.message,
        { bottom, backgroundColor: colors.text, opacity: shown },
        {
          transform: [
            {
              translateY: between(shown, 16, 0),
            },
          ],
        },
      ]}
    >
      <Txt kind="label" style={[styles.flex, { color: colors.background }]}>
        {message.text}
      </Txt>
      {message.action ? (
        <Touch
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => {
            clearMessage();
            message.action?.onPress();
          }}
        >
          <Txt kind="heading" style={[styles.messageAction, { color: colors.background }]}>
            {message.action.title}
          </Txt>
        </Touch>
      ) : null}
    </Animated.View>
  );
}

/** Drag a row left to delete it. A row that calls `useRowRemoval` offers screen readers the same thing. */
export function SwipeAway({ onDelete, children }: { onDelete: () => void; children: ReactNode }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const x = useRef(new Animated.Value(0)).current;
  const remove = useRef(onDelete);
  useEffect(() => {
    remove.current = onDelete;
  });

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dx < -14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
      onPanResponderRelease: (_, g) => {
        if (g.dx < -width * 0.35 || g.vx < -0.8) {
          settleTo(x, -width, () => {
            remove.current();
            x.setValue(0);
          });
        } else settleTo(x, 0);
      },
      onPanResponderTerminate: () => settleTo(x, 0),
    }),
  ).current;

  return (
    <View>
      <Animated.View
        style={[
          styles.behind,
          { opacity: x.interpolate({ inputRange: [-72, -28], outputRange: [1, 0], extrapolate: 'clamp' }) },
        ]}
      >
        <Icon name="trash" color={colors.danger} />
      </Animated.View>
      <Animated.View {...pan.panHandlers} style={{ transform: [{ translateX: x }] }}>
        <RowRemoval value={onDelete}>{children}</RowRemoval>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  tall: { flex: 1, paddingHorizontal: SHEET_SIDE, paddingTop: space.xs },
  flex: { flex: 1 },
  scrim: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.l,
  },
  dialogBox: { width: '100%', maxWidth: 420 },
  dialog: {
    borderRadius: radius.xl,
    padding: space.l,
    gap: space.m,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.xs,
    marginTop: space.s,
    marginRight: -space.s,
  },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: '#00000099' },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, overflow: 'hidden' },
  gripTouch: { height: 32, alignItems: 'center', justifyContent: 'center' },
  grip: { width: 40, height: 4, borderRadius: 2 },
  message: {
    position: 'absolute',
    left: space.gutter,
    right: space.gutter,
    minHeight: 48,
    paddingHorizontal: space.gutter,
    paddingVertical: space.m,
    borderRadius: radius.l,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
  },
  messageAction: { textDecorationLine: 'underline' },
  behind: {
    ...StyleSheet.absoluteFill,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingRight: space.l,
  },
});
