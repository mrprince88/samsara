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
import { glideTo, springTo, Touch } from './motion';
import { RowRemoval, useReadFirst } from './voice';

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
  return (
    <Modal animationType="fade" onRequestClose={onCancel} statusBarTranslucent transparent visible={visible}>
      <Touch accessible={false} onPress={onCancel} style={styles.scrim}>
        <Touch accessible={false} style={[styles.dialog, { backgroundColor: colors.surface }]}>
          <SheetTitle>{title}</SheetTitle>
          {text ? <Txt tone="muted">{text}</Txt> : null}
          <View style={styles.dialogActions}>
            {cancel !== null && onCancel ? <TextButton title={cancel} tone="muted" onPress={onCancel} /> : null}
            <TextButton title={confirm} tone={danger ? 'danger' : 'primary'} onPress={onConfirm} />
          </View>
        </Touch>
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
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const hidden = useRef(new Animated.Value(1)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (visible) {
      drag.setValue(0);
      springTo(hidden, 0, 3, 14);
    } else {
      glideTo(hidden, 1, 200, () => setMounted(false));
    }
  }, [visible, hidden, drag]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 90 || g.vy > 0.8) close.current();
        else springTo(drag, 0, 0, 20);
      },
      onPanResponderTerminate: () => springTo(drag, 0, 0, 20),
    }),
  ).current;

  return (
    <Modal animationType="none" onRequestClose={onClose} statusBarTranslucent transparent visible={mounted}>
      <Animated.View
        style={[styles.shade, { opacity: hidden.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
      />
      <Touch accessibilityLabel="Close" accessibilityRole="button" onPress={onClose} style={styles.flex} />
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: colors.surface, maxHeight: height * 0.8 },
          tall && { height: height * 0.8 },
          {
            transform: [
              {
                translateY: Animated.add(
                  drag,
                  hidden.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.8] }),
                ),
              },
            ],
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
  const message = useMessage(s => s.message);
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!message) return;
    shown.setValue(0);
    Animated.timing(shown, {
      toValue: 1,
      duration: 160,
      useNativeDriver: true,
    }).start();
    const timer = setTimeout(clearMessage, message.action ? 6000 : 3500);
    return () => clearTimeout(timer);
  }, [message, shown]);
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
              translateY: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [16, 0],
              }),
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
          Animated.timing(x, {
            toValue: -width,
            duration: 160,
            useNativeDriver: true,
          }).start(() => {
            remove.current();
            x.setValue(0);
          });
        } else {
          Animated.spring(x, {
            toValue: 0,
            bounciness: 0,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, {
          toValue: 0,
          bounciness: 0,
          useNativeDriver: true,
        }).start();
      },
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
    backgroundColor: '#00000080',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.l,
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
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
