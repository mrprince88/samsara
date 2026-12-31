import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  findNodeHandle,
  Keyboard,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { keepMark, nextId, removeMark, sayMark, settle, useMarksIn, type Mark } from '../data/marks';
import { sentenceAt } from '../data/sentences';
import { Device } from '../native';
import { showMessage } from '../state/messages';
import { setPrefs, usePrefs } from '../state/prefs';
import { radius, space, type, useColors } from '../theme';
import { ON_PEN, PENS, penOf, washOf } from '../theme/marks';
import { Icon, TextButton, Txt } from './base';
import type { IconName } from './icons';
import { glideTo, Press, Touch } from './motion';
import { usePaper, useReadingType } from './reading';
import { say, useReadFirst } from './voice';
import type { Wash } from './Washed';

const NONE: Mark[] = [];

/** Which text of these pages a finger is on, which paragraph that is, and which letter. */
async function spotOf(pages: ViewInstance | null, { nativeEvent }: GestureResponderEvent, held: boolean) {
  const view = pages && findNodeHandle(pages);
  if (!view) return null;
  const [text, block, letter] = await Device.letterAt(view, nativeEvent.pageX, nativeEvent.pageY, held);
  return text === undefined ? null : { text, block, letter };
}

/** A mark with its buttons beside it, and where it is on the screen. */
interface Opened {
  id: number;
  top: number;
  bottom: number;
}

/** Marks sentences in a book, and opens what was marked. */
export function useMarking({
  fileId,
  itemId,
  texts,
  whole = true,
  chapterOf,
  onOpen,
}: {
  fileId: string;
  itemId: string;
  /** All paragraphs of the book. Nothing can be marked before they're there. */
  texts: readonly string[] | null;
  /** False if they aren't all there yet. */
  whole?: boolean;
  /** Where a paragraph is, in words. */
  chapterOf: (block: number) => string;
  /** What lies over the page has to make room for the buttons. */
  onOpen?: () => void;
}) {
  const page = useRef<ViewInstance>(null);
  const kept = useMarksIn(fileId);
  const marks = useMemo(() => (texts && kept.length > 0 ? settle(kept, texts, whole) : kept), [kept, texts, whole]);
  const { dark } = usePaper();
  const washes = useMemo(() => {
    const all = new Map<number, Wash[]>();
    // Without the text there's no telling whether they're still where they were.
    for (const { block, from, to, color } of texts ? marks : NONE) {
      all.set(block, [...(all.get(block) ?? []), { from, to, color: washOf(color, dark) }]);
    }
    return all;
  }, [marks, texts, dark]);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [noted, setNoted] = useState<number | null>(null);
  const byId = (id: number | undefined) => marks.find(mark => mark.id === id) ?? null;
  const open = byId(opened?.id);

  const show = async (text: number, { id, from, to }: Mark) => {
    const [top = 0, bottom = 0] = await Device.heightsOf(text, from, to);
    onOpen?.();
    setOpened({ id, top, bottom });
  };

  const add = (block: number, from: number, to: number): Mark => {
    const quote = texts![block].slice(from, to);
    const color = usePrefs.getState().markColor;
    const mark = { id: nextId(), fileId, itemId, block, from, to, quote, note: '', color, chapter: chapterOf(block) };
    keepMark(mark);
    say(`Marked in ${penOf(color).name}`);
    return mark;
  };

  /** Marks the sentence under the finger. One right beside the mark that's open joins it. */
  const hold = async (event: GestureResponderEvent) => {
    const spot = await spotOf(page.current, event, true);
    if (!spot) return;
    const text = texts?.[spot.block];
    if (text === undefined) return showMessage('The rest of the book is on its way. Try again in a moment.');
    const sentence = sentenceAt(text, spot.letter);
    if (!sentence) return;
    const [from, to] = sentence;
    const here = marks.find(mark => mark.block === spot.block && mark.from < to && mark.to > from);
    if (here) return show(spot.text, here);
    if (open?.block === spot.block) {
      const [start, end] = [Math.min(from, open.from), Math.max(to, open.to)];
      const between = from > open.to ? text.slice(open.to, from) : text.slice(to, open.from);
      if (!between.trim()) {
        const longer = { ...open, from: start, to: end, quote: text.slice(start, end) };
        keepMark(longer);
        return show(spot.text, longer);
      }
    }
    return show(spot.text, add(spot.block, from, to));
  };

  /** Opens the mark under the finger. If there's none, `otherwise` says what a press does there. */
  const press = async (event: GestureResponderEvent, otherwise: () => void) => {
    if (opened) return setOpened(null);
    if (marks.length === 0) return otherwise();
    const spot = await spotOf(page.current, event, false);
    const here =
      spot && marks.find(({ block, from, to }) => block === spot.block && from <= spot.letter && spot.letter < to);
    if (here) return show(spot.text, here);
    return otherwise();
  };

  /** Marks a whole paragraph, for those who can't hold a sentence. */
  const markAll = (block: number) => {
    const text = texts?.[block];
    if (!text) return;
    const { id } = marks.find(mark => mark.block === block) ?? add(block, 0, text.length);
    setOpened({ id, top: 0, bottom: 0 });
  };

  return {
    /** For the view around the pages. */
    page,
    marks,
    washes,
    open: open && opened ? { ...opened, mark: open } : null,
    noted: byId(noted ?? undefined),
    hold,
    press,
    markAll,
    close: () => setOpened(null),
    note: (mark: Mark | null) => {
      setOpened(null);
      setNoted(mark?.id ?? null);
    },
  };
}

/** Takes a mark away, and gives it back to whoever didn't mean it. */
export function dropMark(mark: Mark) {
  removeMark(mark.id);
  showMessage(mark.note ? 'Mark and note removed' : 'Mark removed', { title: 'Undo', onPress: () => keepMark(mark) });
}

/** Room between the words and the buttons. */
const GAP = 10;
/** How high the buttons are, and a note above them. */
const HIGH = 60;
const NOTE = 64;

/** Pens and buttons beside what's marked. It stands above the words, or below them if there's no room. */
export function MarkBar({
  at,
  title,
  author,
  onClose,
  onNote,
}: {
  at: { mark: Mark; top: number; bottom: number };
  title: string;
  author?: string | null;
  onClose: () => void;
  onNote: (mark: Mark) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { mark, top, bottom } = at;
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => glideTo(shown, 1, 180), [shown]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  });
  const room = HIGH + GAP + (mark.note ? NOTE : 0);
  const over = top - room > insets.top + GAP;
  const under = bottom > 0 && bottom + room < height - insets.bottom - GAP;
  const place = over
    ? { bottom: height - top + GAP }
    : under
    ? { top: bottom + GAP }
    : { bottom: insets.bottom + space.gutter };
  const wide = Math.min(width - space.m * 2, 400);
  return (
    <Animated.View
      style={[
        styles.bar,
        place,
        {
          left: (width - wide) / 2,
          width: wide,
          backgroundColor: colors.raised,
          boxShadow: `0px 8px 28px #000000${colors.dark ? '80' : '30'}`,
          opacity: shown,
          transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [over ? 8 : -8, 0] }) }],
        },
      ]}
      testID="mark_bar"
    >
      {mark.note ? (
        <Touch
          accessibilityHint="Changes the note"
          accessibilityRole="button"
          onPress={() => onNote(mark)}
          style={styles.note}
          testID="mark_note_shown"
        >
          <Txt kind="label" numberOfLines={2}>
            {mark.note}
          </Txt>
        </Touch>
      ) : null}
      <View style={styles.tools}>
        {PENS.map(({ name, color }, i) => {
          const chosen = i === mark.color;
          return (
            <Press
              key={name}
              accessibilityHint={chosen ? 'Takes the mark away' : undefined}
              accessibilityLabel={name}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              onPress={() => {
                if (chosen) {
                  dropMark(mark);
                  onClose();
                } else {
                  keepMark({ ...mark, color: i });
                  setPrefs({ markColor: i });
                }
              }}
              shrink={0.86}
              style={styles.tool}
              testID={`mark_pen_${i}`}
            >
              <View style={[styles.pen, { backgroundColor: color }]}>
                {chosen ? <Icon name="check" size={18} color={ON_PEN} /> : null}
              </View>
            </Press>
          );
        })}
        <View style={[styles.line, { backgroundColor: colors.outline }]} />
        <Tool
          icon="pen"
          label={mark.note ? 'Change the note' : 'Write a note'}
          color={mark.note ? colors.accent : colors.text}
          onPress={() => onNote(mark)}
        />
        <Tool
          icon="copy"
          label="Copy"
          color={colors.text}
          onPress={() => {
            Device.copyText(mark.quote);
            // Since Android 13 the phone says so itself.
            if (Number(Platform.Version) < 33) showMessage('Copied');
            onClose();
          }}
        />
        <Tool
          icon="share"
          label="Share"
          color={colors.text}
          onPress={() => {
            Share.share({ message: sayMark(mark, title, author) });
            onClose();
          }}
        />
      </View>
    </Animated.View>
  );
}

function Tool({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      shrink={0.86}
      style={styles.tool}
      testID={`mark_${icon}`}
    >
      <Icon name={icon} size={22} color={color} />
    </Press>
  );
}

/** What was marked, in the letters of the book, with its colour beside it. */
export function Quote({ mark, lines, children }: { mark: Mark; lines?: number; children?: ReactNode }) {
  const { fontFamily } = useReadingType();
  return (
    <View style={styles.quote}>
      <View style={[styles.edge, { backgroundColor: penOf(mark.color).color }]} />
      <View style={styles.flex}>
        <Txt numberOfLines={lines} style={[styles.words, { fontFamily }]}>
          {mark.quote.replace(/\s+/g, ' ')}
        </Txt>
        {children}
      </View>
    </View>
  );
}

/** Covers the page while a note is written. Whichever way someone leaves it, what they wrote is kept. */
export function NotePage({ mark, onClose }: { mark: Mark; onClose: () => void }) {
  const colors = useColors();
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [note, setNote] = useState(mark.note);
  const [keys, setKeys] = useState(0);
  const heading = useReadFirst();
  const done = () => {
    Keyboard.dismiss();
    if (note.trim() !== mark.note) keepMark({ ...mark, note: note.trim() });
    onClose();
  };
  const latest = useRef(done);
  useEffect(() => {
    latest.current = done;
  });
  useEffect(() => {
    const listening = [
      BackHandler.addEventListener('hardwareBackPress', () => {
        latest.current();
        return true;
      }),
      Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => setKeys(height - endCoordinates.screenY)),
      Keyboard.addListener('keyboardDidHide', () => setKeys(0)),
    ];
    return () => listening.forEach(one => one.remove());
  }, [height]);
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => glideTo(shown, 1, 200), [shown]);
  const side = Math.max(space.l, (width - 640) / 2);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: paper.color, opacity: shown, paddingTop: insets.top }]}
      testID="note_page"
    >
      <View style={[styles.top, { paddingLeft: side, paddingRight: side - space.m }]}>
        <Txt ref={heading} accessibilityRole="header" kind="title" style={styles.flex}>
          Note
        </Txt>
        <TextButton title="Done" onPress={done} testID="note_done" />
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: side,
          paddingTop: space.m,
          paddingBottom: Math.max(keys, insets.bottom) + space.l,
          gap: space.l,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Quote mark={mark} lines={5} />
        <TextInput
          accessibilityLabel="Your note"
          autoFocus
          cursorColor={colors.primary}
          multiline
          onChangeText={setNote}
          placeholder="What do you think of it?"
          placeholderTextColor={colors.muted}
          scrollEnabled={false}
          selectionColor={colors.primarySoft}
          style={[type.body, styles.input, { color: colors.text }]}
          testID="note_input"
          value={note}
        />
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bar: { position: 'absolute', borderRadius: 30 },
  tools: { flexDirection: 'row', alignItems: 'center', minHeight: HIGH, paddingHorizontal: space.s },
  tool: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
  pen: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  line: { width: 1, height: 26, marginHorizontal: space.xs },
  note: { paddingHorizontal: space.l - 4, paddingTop: space.gutter, paddingBottom: space.xs, minHeight: 48 },
  quote: { flexDirection: 'row', gap: 14 },
  edge: { width: 5, borderRadius: 3 },
  words: { fontSize: 16.5, lineHeight: 24 },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  input: { minHeight: 160, padding: 0, textAlignVertical: 'top', fontSize: 18, lineHeight: 27 },
});
