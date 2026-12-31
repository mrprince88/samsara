import { FlashList, type FlashListRef } from '@shopify/flash-list';
import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Keyboard,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Contents } from '../data/epub';
import { around, canFind, findIn, rowsOf, rowsWithPlaces, type Find, type FindRow } from '../data/find';
import { radius, space, type, useColors } from '../theme';
import { Icon, IconButton, TextButton, Txt } from './base';
import { glideTo, Touch } from './motion';
import { usePaper, useReadingType } from './reading';
import { say } from './voice';
import { Washed, type Wash } from './Washed';

/** Long enough for the next letter to come, and too short to notice. */
const PAUSE = 120;
const NOTHING: Find[] = [];
const CLOSED: ReadonlySet<number> = new Set();

/** Looks for words in the open book. It lies over the page, and is as it was left when it's opened again. */
export function SearchInside({
  shown,
  onClose,
  texts,
  words,
  contents,
  placeOf,
  onGo,
  hint,
  waiting,
  empty,
}: {
  shown: boolean;
  onClose: () => void;
  /** The paragraphs as they're printed, or null while they're on their way. */
  texts: readonly string[] | null;
  /** The same, ready to be looked through. Only asked for once there's something to look for. */
  words: () => readonly string[];
  /** Its chapters, if it has any. */
  contents: readonly Contents[];
  /** Says where a paragraph is, for a book that has none. */
  placeOf: (block: number) => string;
  onGo: (find: Find) => void;
  /** Said along with it when nothing is found. */
  hint?: string;
  /** Shown while the paragraphs aren't there. */
  waiting?: ReactNode;
  /** Shown before anything is typed. */
  empty?: ReactNode;
}) {
  const colors = useColors();
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState({ term: '', finds: NOTHING });
  const [open, setOpen] = useState(CLOSED);
  const input = useRef<TextInputInstance>(null);
  const list = useRef<FlashListRef<FindRow>>(null);
  const ready = texts !== null;

  const look = useRef(() => {});
  useEffect(() => {
    look.current = () => {
      const finds = ready ? findIn(words(), typed) : NOTHING;
      setFound({ term: typed, finds });
      setOpen(CLOSED);
      list.current?.scrollToOffset({ offset: 0, animated: false });
      if (ready && canFind(typed)) say(finds.length === 0 ? 'Nothing found' : `Found ${finds.length} times`);
    };
  });
  useEffect(() => {
    const timer = setTimeout(() => look.current(), PAUSE);
    return () => clearTimeout(timer);
  }, [typed, ready]);

  const light = useRef(new Animated.Value(0)).current;
  const blank = typed === '';
  const wasBlank = useRef(blank);
  useEffect(() => {
    wasBlank.current = blank;
  }, [blank]);
  useEffect(() => {
    glideTo(light, shown ? 1 : 0, shown ? 200 : 160);
    if (!shown) return Keyboard.dismiss();
    // Whoever comes back to what they found wants to see it, not the keyboard.
    if (wasBlank.current) input.current?.focus();
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close.current();
      return true;
    });
    return () => back.remove();
  }, [shown, light]);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  const { finds, term } = found;
  const rows = useMemo(
    () => (contents.length > 1 ? rowsOf(finds, texts ?? [], contents, open) : rowsWithPlaces(finds, placeOf)),
    [finds, texts, contents, open, placeOf],
  );
  const none = ready && finds.length === 0 && term === typed && canFind(term);
  const side = Math.max(space.l, (width - 640) / 2);
  const { fontFamily } = useReadingType();

  return (
    <Animated.View
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      pointerEvents={shown ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, { backgroundColor: paper.color, opacity: light, paddingTop: insets.top }]}
      testID="search_inside"
    >
      <View style={[styles.top, { paddingHorizontal: side - space.m }]}>
        <View style={[styles.field, { backgroundColor: colors.raised }]}>
          <Icon name="search" size={20} color={colors.muted} />
          <TextInput
            ref={input}
            accessibilityLabel="Find in this book"
            autoCapitalize="none"
            autoCorrect={false}
            cursorColor={colors.primary}
            maxFontSizeMultiplier={1.6}
            onChangeText={setTyped}
            onSubmitEditing={() => Keyboard.dismiss()}
            placeholder="Find in this book"
            placeholderTextColor={colors.muted}
            returnKeyType="search"
            selectionColor={colors.primarySoft}
            style={[type.body, styles.input, { color: colors.text }]}
            testID="inside_input"
            value={typed}
          />
          {typed ? (
            <IconButton
              name="close"
              label="Clear"
              size={19}
              color={colors.muted}
              onPress={() => {
                setTyped('');
                input.current?.focus();
              }}
              testID="inside_clear"
            />
          ) : null}
        </View>
        <TextButton title="Done" onPress={onClose} testID="inside_done" />
      </View>
      {ready ? null : waiting}
      {ready && !typed ? empty : null}
      {none ? (
        <SearchNote title="Not in this book" text={hint ?? 'Try another word, or only the beginning of it.'} />
      ) : null}
      {ready && !none && canFind(typed) ? (
        <FlashList
          ref={list}
          contentContainerStyle={{ paddingHorizontal: side, paddingBottom: insets.bottom + space.xl }}
          data={rows}
          extraData={`${paper.name}${fontFamily}`}
          getItemType={row => row.type}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          keyExtractor={row => row.key}
          renderItem={({ item, index }) => {
            if (item.type === 'chapter')
              return <ChapterRow title={item.title} count={item.count} first={index === 0} />;
            if (item.type === 'more') {
              return (
                <Touch
                  accessibilityRole="button"
                  onPress={() => setOpen(old => new Set(old).add(item.chapter))}
                  style={styles.more}
                  testID="inside_more"
                >
                  <Txt kind="heading" tone="accent">
                    {item.left} more in this chapter
                  </Txt>
                </Touch>
              );
            }
            return (
              <FoundRow
                family={fontFamily}
                find={item.find}
                last={rows[index + 1]?.type !== 'find'}
                onPress={() => onGo(item.find)}
                place={item.place}
                same={item.same}
                text={texts[item.find.block] ?? ''}
              />
            );
          }}
          testID="inside_found"
        />
      ) : null}
    </Animated.View>
  );
}

/** Something to say in place of what was found. It stands at the top, clear of the keyboard. */
export function SearchNote({
  title,
  text,
  action,
  onAction,
}: {
  title: string;
  text: string;
  action?: string;
  onAction?: () => void;
}) {
  const { width } = useWindowDimensions();
  return (
    <View style={[styles.words, { paddingHorizontal: Math.max(space.l, (width - 640) / 2) }]} testID="inside_note">
      <Txt accessibilityLiveRegion="polite" style={[type.title, styles.name]}>
        {title}
      </Txt>
      <Txt tone="muted">{text}</Txt>
      {action && onAction ? (
        <View style={styles.again}>
          <TextButton title={action} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

function ChapterRow({ title, count, first }: { title: string; count: number; first: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={`${title}, ${count === 1 ? 'once' : `${count} times`}`}
      accessibilityRole="header"
      style={[styles.chapter, first && styles.first]}
      testID="inside_chapter"
    >
      <Txt numberOfLines={2} style={[type.title, styles.name, styles.flex]}>
        {title}
      </Txt>
      <Txt kind="label" tone="muted">
        {count}
      </Txt>
    </View>
  );
}

function FoundRow({
  family,
  find,
  last,
  onPress,
  place,
  same,
  text,
}: {
  family: string;
  find: Find;
  /** The last one of its chapter has no line under it. */
  last: boolean;
  onPress: () => void;
  place?: string;
  /** Then the place isn't written again. */
  same?: boolean;
  text: string;
}) {
  const colors = useColors();
  const { ink } = usePaper();
  const [before, words, after] = around(text, find);
  const from = before.length;
  return (
    <Touch
      accessibilityLabel={[place, `${before}${words}${after}`].filter(Boolean).join(', ')}
      accessibilityRole="button"
      android_ripple={{ color: colors.border }}
      onPress={onPress}
      style={[styles.find, { borderColor: last ? 'transparent' : colors.border }]}
      testID="inside_find"
    >
      {place && !same ? (
        <Txt kind="small" tone="muted">
          {place}
        </Txt>
      ) : null}
      <Txt numberOfLines={2} style={[styles.text, { fontFamily: family, color: ink }]}>
        <Washed
          text={`${before}${words}${after}`}
          washes={[{ from, to: from + words.length, color: litOf(colors.primary, true) }]}
        />
      </Txt>
    </Touch>
  );
}

/** What was found stands on some of the cover's colour. In a list there are many, so less of it. */
const litOf = (color: string, soft: boolean) => `#${soft ? '3D' : '58'}${color.slice(1)}`;

/** What's marked in a book, and what was found in it last. */
export function useLit(marked: ReadonlyMap<number, readonly Wash[]>, lit: Find | null) {
  const { primary } = useColors();
  return useMemo((): ReadonlyMap<number, readonly Wash[]> => {
    if (!lit) return marked;
    const wash = { from: lit.from, to: lit.to, color: litOf(primary, false) };
    return new Map(marked).set(lit.block, [...(marked.get(lit.block) ?? []), wash]);
  }, [marked, lit, primary]);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 64 },
  field: {
    flex: 1,
    height: 48,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
    paddingLeft: space.gutter,
  },
  input: { flex: 1, minHeight: 48, paddingVertical: 0, paddingHorizontal: 0, lineHeight: undefined },
  chapter: { flexDirection: 'row', alignItems: 'baseline', gap: space.m, paddingTop: space.l, paddingBottom: space.xs },
  first: { paddingTop: space.s },
  name: { fontSize: 17, lineHeight: 23, letterSpacing: -0.2 },
  find: { paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 48, gap: 2 },
  text: { fontSize: 16.5, lineHeight: 24 },
  words: { paddingTop: space.m, gap: space.xs },
  again: { alignSelf: 'flex-start', marginLeft: -space.m },
  more: { minHeight: 48, justifyContent: 'center' },
});
