import React, { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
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
import {
  holds,
  keepHighlight,
  nextId,
  overlap,
  partIn,
  plainQuote,
  quoteOf,
  removeHighlight,
  sayHighlight,
  settle,
  spanning,
  useHighlightsIn,
  type Highlight,
  type Stretch,
} from '../data/highlights';
import { Device, SelectView } from '../native';
import { showMessage } from '../state/messages';
import { setPrefs, usePrefs } from '../state/prefs';
import { radius, space, type, useColors } from '../theme';
import { forView, litOf, ON_PEN, PENS, penOf, washOf } from '../theme/pens';
import { Icon, TextButton, Txt } from './base';
import type { IconName } from './icons';
import { glideTo, LIGHTS, Press, Touch } from './motion';
import { usePaper, useReadingType } from './reading';
import { say, useReadFirst, useScreenReader } from './voice';
import type { Wash } from './Washed';

const NONE: Highlight[] = [];

type SelectProps = ComponentProps<typeof SelectView>;
type Choose = Parameters<NonNullable<SelectProps['onChoose']>>[0];
type Placed = Parameters<NonNullable<SelectProps['onPlace']>>[0];

/** What's chosen on the page, if anything. */
interface Chosen {
  /** What the page said last. It takes no notice of answers to anything before that. */
  time: number;
  stretch: Stretch | null;
  /** The highlight that's open, if it's one. */
  id: number | null;
}

const sayStretch = ({ block, from, lastBlock, to }: Stretch) => `${block} ${from} ${lastBlock} ${to}`;

/** Chooses words in a book, and highlights them. */
export function useHighlighting({
  fileId,
  itemId,
  texts,
  whole = true,
  chapterOf,
  onOpen,
}: {
  fileId: string;
  itemId: string;
  /** All paragraphs of the book. Nothing can be highlighted before they're there. */
  texts: readonly string[] | null;
  /** False if they aren't all there yet. */
  whole?: boolean;
  /** Where a paragraph is, in words. */
  chapterOf: (block: number) => string;
  /** What lies over the page has to make room for the buttons. */
  onOpen?: () => void;
}) {
  const page = useRef<ViewInstance>(null);
  const kept = useHighlightsIn(fileId);
  const highlights = useMemo(
    () => (texts && kept.length > 0 ? settle(kept, texts, whole) : kept),
    [kept, texts, whole],
  );
  const { dark } = usePaper();
  const { primary } = useColors();
  const reader = useScreenReader();
  const [{ time, stretch, id }, setChosen] = useState<Chosen>({ time: 0, stretch: null, id: null });
  const [place, setPlace] = useState<{ top: number; bottom: number } | null>(null);
  const [noted, setNoted] = useState<number | null>(null);
  const open = (id !== null && highlights.find(one => one.id === id)) || null;

  const washes = useMemo(() => {
    const all = new Map<number, Wash[]>();
    // Without the text there's no telling whether they're still where they were. The open one is drawn by its handles.
    for (const one of texts ? highlights : NONE) {
      if (one.id === id || one.block < 0) continue;
      for (let block = one.block; block <= one.lastBlock; block++) {
        const [from, to] = partIn(one, block, texts![block]?.length ?? 0);
        if (from < to) all.set(block, [...(all.get(block) ?? []), { from, to, color: washOf(one.color, dark) }]);
      }
    }
    return all;
  }, [highlights, texts, dark, id]);

  const choose = (chosen: Stretch | null, one: number | null = null, at = time) => {
    setChosen({ time: at, stretch: chosen, id: one });
    if (!chosen) setPlace(null);
  };
  const close = () => choose(null);

  /** Keeps a highlight. One that touches others becomes one with them, and has all of their notes. */
  const put = (wanted: Stretch, color: number, itself: Highlight | null): Highlight => {
    const others = highlights.filter(one => one.id !== itself?.id && overlap(one, wanted));
    const all = others.reduce(spanning, wanted);
    const { id: kind } = itself ?? others[0] ?? { id: nextId() };
    const highlight = {
      id: kind,
      fileId,
      itemId,
      ...all,
      quote: quoteOf(texts!, all),
      note: [...(itself ? [itself] : []), ...others].flatMap(one => one.note || []).join('\n\n'),
      color,
      chapter: chapterOf(all.block),
    };
    others.forEach(one => one.id !== kind && removeHighlight(one.id));
    keepHighlight(highlight);
    return highlight;
  };

  const onChoose = ({ nativeEvent }: Choose) => {
    const { time: now, block, from, lastBlock, to, held, done } = nativeEvent;
    const wanted = { block, from, lastBlock, to };
    if (!texts?.[block] || !texts[lastBlock]) {
      if (!done) showMessage('The rest of the book is on its way. Try again in a moment.');
      return choose(null, null, now);
    }
    if (!done) onOpen?.();
    if (held) {
      // Holding a word that's highlighted opens the highlight, as pressing it does.
      const here = done && highlights.find(one => holds(one, wanted));
      return here ? choose(here, here.id, now) : choose(wanted, null, now);
    }
    if (!open) return choose(wanted, null, now);
    const longer = put(wanted, open.color, open);
    choose(longer, longer.id, now);
  };

  const onPlace = ({ nativeEvent: { state, top, bottom } }: Placed) => {
    setPlace(state === 'here' ? { top, bottom } : null);
    // Nobody remembers what was chosen on a page they've left.
    if (state === 'gone') close();
  };

  /** Opens the highlight under the finger. If there's none, `otherwise` says what a press does there. */
  const press = async ({ nativeEvent }: GestureResponderEvent, otherwise: () => void) => {
    if (stretch) return close();
    const view = highlights.length > 0 && page.current && findNodeHandle(page.current);
    if (!view) return otherwise();
    const [block, letter] = await Device.letterAt(view, nativeEvent.pageX, nativeEvent.pageY);
    const spot = { block, from: letter, lastBlock: block, to: letter + 1 };
    const here = block === undefined ? undefined : highlights.find(one => holds(one, spot));
    if (!here) return otherwise();
    onOpen?.();
    choose(here, here.id);
  };

  /** Highlights a whole paragraph, for those who can't hold a word. */
  const paintAll = (block: number) => {
    const text = texts?.[block];
    if (!text) return;
    const all = { block, from: 0, lastBlock: block, to: text.length };
    const color = usePrefs.getState().highlightColor;
    const here = highlights.find(one => overlap(one, all)) ?? put(all, color, null);
    say(`Highlighted in ${penOf(here.color).name}`);
    choose(here, here.id);
  };

  useEffect(() => {
    if (!stretch) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  });

  return {
    highlights,
    washes,
    press,
    paintAll,
    close,
    /** What's chosen, if anything. */
    stretch,
    /** For the `SelectView` around the pages. */
    page: {
      ref: page,
      active: !reader,
      chosen: stretch ? `${time} ${sayStretch(stretch)}` : `${time}`,
      handle: primary,
      wash: open ? forView(washOf(open.color, dark)) : 'transparent',
      tint: forView(litOf(primary, false)),
      onChoose,
      onPlace,
    },
    /** For the buttons, once they can stand beside it. */
    bar:
      stretch && place && texts
        ? {
            place,
            open,
            quote: open?.quote ?? quoteOf(texts, stretch),
            paint: (color: number) => {
              put(stretch, color, open);
              setPrefs({ highlightColor: color });
              say(`Highlighted in ${penOf(color).name}`);
              close();
            },
            write: () => {
              setNoted((open ?? put(stretch, usePrefs.getState().highlightColor, null)).id);
              close();
            },
            remove: () => {
              if (open) dropHighlight(open);
              close();
            },
            close,
          }
        : null,
    noted: highlights.find(one => one.id === noted) ?? null,
    closeNote: () => setNoted(null),
  };
}

/** Deletes a highlight, and gives it back to whoever didn't mean it. */
export function dropHighlight(one: Highlight) {
  removeHighlight(one.id);
  showMessage(one.note ? 'Highlight and note deleted' : 'Highlight deleted', {
    title: 'Undo',
    onPress: () => keepHighlight(one),
  });
}

/** Room between the handles and the buttons. */
const GAP = 8;
/** How high the buttons are, and a note above them. */
const PENS_HIGH = 56;
const TOOLS_HIGH = 64;
const NOTE = 56;

/** Pens and buttons beside what's chosen. They stand above the words, or below them if there's no room. */
export function HighlightBar({
  bar: { place, open, quote, paint, write, remove, close },
  title,
  author,
}: {
  bar: NonNullable<ReturnType<typeof useHighlighting>['bar']>;
  title: string;
  author?: string | null;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => glideTo(shown, 1, LIGHTS), [shown]);
  const { top, bottom } = place;
  const note = open?.note;
  const larger = (Math.min(fontScale, LARGEST) - 1) * 18;
  const room = PENS_HIGH + TOOLS_HIGH + larger + space.s * 2 + GAP + (note ? NOTE + larger * 2 : 0);
  const over = top - room > insets.top + GAP;
  const under = bottom + room < height - insets.bottom - GAP;
  // Where the words fill the screen, the buttons lie over the middle of them, clear of both handles.
  const where = over ? { bottom: height - top + GAP } : under ? { top: bottom + GAP } : { top: (height - room) / 2 };
  const wide = Math.min(width - space.gutter * 2, 348);
  return (
    <Animated.View
      style={[
        styles.bar,
        where,
        {
          left: (width - wide) / 2,
          width: wide,
          backgroundColor: colors.raised,
          boxShadow: `0px 8px 28px #000000${colors.dark ? '80' : '30'}`,
          opacity: shown,
          transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [over ? 8 : -8, 0] }) }],
        },
      ]}
      testID="highlight_bar"
    >
      {note ? (
        <Touch
          accessibilityHint="Changes the note"
          accessibilityRole="button"
          onPress={write}
          style={styles.note}
          testID="highlight_note_shown"
        >
          <Txt kind="label" maxFontSizeMultiplier={LARGEST} numberOfLines={2}>
            {note}
          </Txt>
        </Touch>
      ) : null}
      <View style={styles.pens}>
        {PENS.map(({ name, color }, i) => {
          const chosen = open?.color === i;
          return (
            <Press
              key={name}
              accessibilityLabel={open ? name : `Highlight in ${name}`}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen }}
              onPress={() => paint(i)}
              shrink={0.86}
              style={styles.hold}
              testID={`highlight_pen_${i}`}
            >
              <View style={[styles.pen, { backgroundColor: color }]}>
                {chosen ? <Icon name="check" size={20} color={ON_PEN} /> : null}
              </View>
            </Press>
          );
        })}
      </View>
      <View style={styles.tools}>
        <Tool icon="pen" label={note ? 'Edit note' : 'Note'} onPress={write} />
        <Tool
          icon="copy"
          label="Copy"
          onPress={() => {
            Device.copyText(plainQuote(quote));
            // Since Android 13 the phone says so itself.
            if (Number(Platform.Version) < 33) showMessage('Copied');
            close();
          }}
        />
        <Tool
          icon="share"
          label="Share"
          onPress={() => {
            Share.share({ message: sayHighlight({ quote, note: note ?? '' }, title, author) });
            close();
          }}
        />
        {open ? <Tool icon="trash" label="Delete" color={colors.danger} onPress={remove} /> : null}
      </View>
    </Animated.View>
  );
}

/** Beyond this the words under the buttons would run into each other. */
const LARGEST = 1.4;

function Tool({ icon, label, color, onPress }: { icon: IconName; label: string; color?: string; onPress: () => void }) {
  const { text } = useColors();
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      shrink={0.9}
      style={styles.tool}
      testID={`highlight_${icon}`}
    >
      <Icon name={icon} size={22} color={color ?? text} />
      <Txt kind="small" maxFontSizeMultiplier={LARGEST} numberOfLines={1} style={{ color: color ?? text }}>
        {label}
      </Txt>
    </Press>
  );
}

/** What was highlighted, in the letters of the book, with its colour beside it. */
export function Quote({ of, lines, children }: { of: Highlight; lines?: number; children?: ReactNode }) {
  const { fontFamily } = useReadingType();
  return (
    <View style={styles.quote}>
      <View style={[styles.edge, { backgroundColor: penOf(of.color).color }]} />
      <View style={styles.flex}>
        <Txt numberOfLines={lines} style={[styles.words, { fontFamily }]}>
          {plainQuote(of.quote)}
        </Txt>
        {children}
      </View>
    </View>
  );
}

/** Covers the page while a note is written. Whichever way someone leaves it, what they wrote is kept. */
export function NotePage({ on, onClose }: { on: Highlight; onClose: () => void }) {
  const colors = useColors();
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [note, setNote] = useState(on.note);
  const [keys, setKeys] = useState(0);
  const heading = useReadFirst();
  const done = () => {
    Keyboard.dismiss();
    if (note.trim() !== on.note) keepHighlight({ ...on, note: note.trim() });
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
  useEffect(() => glideTo(shown, 1, LIGHTS), [shown]);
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
        <Quote of={on} lines={5} />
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
  bar: { position: 'absolute', borderRadius: radius.l, paddingVertical: space.s },
  pens: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    height: PENS_HIGH,
    paddingHorizontal: space.s,
  },
  hold: { width: 56, height: 52, alignItems: 'center', justifyContent: 'center' },
  pen: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', minHeight: TOOLS_HIGH, paddingHorizontal: space.s },
  tool: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 5 },
  note: { paddingHorizontal: space.l - 4, paddingVertical: space.s, minHeight: 48 },
  quote: { flexDirection: 'row', gap: 14 },
  edge: { width: 5, borderRadius: 3 },
  words: { fontSize: 16.5, lineHeight: 24 },
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 64 },
  input: { minHeight: 160, padding: 0, textAlignVertical: 'top', fontSize: 18, lineHeight: 27 },
});
