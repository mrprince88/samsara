import { useIsFocused } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type ViewStyle,
} from 'react-native';
import type { SearchSide } from '../data/types';
import { Device } from '../native';
import { showMessage } from '../state/messages';
import { clearSearch, runSearch, setKeyword, useSearch } from '../state/search';
import { radius, space, type, useColors } from '../theme';
import { Icon, IconButton, Txt } from './base';
import { TAB_BAR } from './dock';
import { glideTo, useStill } from './motion';
import { useScreenReader } from './voice';

const IDEAS: Record<SearchSide, readonly string[]> = {
  read: ['Title or author', '“Dostoevsky”', '“ghost stories”', '“Tolstoy”', '“old maps”', '“Persuasion”'],
  listen: ['Title or author', '“Sherlock Holmes”', '“fairy tales”', '“Poe”', '“Greek myths”', '“Dracula”'],
  articles: ['A word or a name', '“Jane Austen”', '“memory”', '“the sea”', '“Aeon”', '“language”'],
};
const NAMES: Record<SearchSide, string> = {
  read: 'Search books',
  listen: 'Search audiobooks',
  articles: 'Search articles',
};

/** The field, to type in or to speak to. */
export function SearchField({
  tight,
  style,
}: {
  /** There's little room, so the words get all of it. */
  tight?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const keyword = useSearch(s => s.keyword);
  const side = useSearch(s => s.side);
  const search = useSearch(s => s.search);
  const input = useRef<TextInputInstance>(null);
  // The keyboard steps aside for what was found, wherever the search was started.
  useEffect(() => input.current?.blur(), [search]);

  const listen = async () => {
    try {
      const heard = await Device.listen();
      if (heard) runSearch(heard);
    } catch {
      showMessage("This device can't take dictation.");
    }
  };

  return (
    <View style={[styles.field, { backgroundColor: colors.raised, borderColor: colors.border }, style]}>
      {tight ? null : <Icon name="search" size={22} color={colors.text} />}
      <View style={styles.flex}>
        {keyword ? null : <Ideas key={side} ideas={IDEAS[side]} />}
        <TextInput
          ref={input}
          accessibilityHint={side === 'articles' ? 'Titles, subjects, publishers' : 'Titles, authors, subjects'}
          accessibilityLabel={NAMES[side]}
          autoCapitalize="none"
          autoCorrect={false}
          cursorColor={colors.primary}
          maxFontSizeMultiplier={1.6}
          onChangeText={setKeyword}
          onSubmitEditing={() => runSearch(keyword)}
          returnKeyType="search"
          selectionColor={colors.primarySoft}
          style={[type.body, styles.input, { color: colors.text }]}
          testID="search_input"
          value={keyword}
        />
      </View>
      {keyword ? (
        <IconButton
          name="close"
          label="Clear search"
          size={21}
          color={colors.muted}
          onPress={() => {
            clearSearch();
            input.current?.focus();
          }}
          testID="search_clear"
        />
      ) : (
        <IconButton name="mic" label="Search by voice" size={22} onPress={listen} testID="search_mic" />
      )}
    </View>
  );
}

/**
 * What the empty field says: one idea after another, unless things have been asked to keep still. On a narrow phone only
 * those that fit, as half an idea is none.
 */
function Ideas({ ideas }: { ideas: readonly string[] }) {
  const [at, setAt] = useState(0);
  const [room, setRoom] = useState(0);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const focused = useIsFocused();
  const still = useStill();
  const reader = useScreenReader();
  const turn = useRef(new Animated.Value(1)).current;
  const isMeasured = room > 0 && ideas.every(idea => widths[idea] > 0);
  const [first, ...others] = ideas;
  const fits = (idea: string) => widths[idea] <= room;
  const shown = isMeasured ? [fits(first) ? first : 'Search', ...others.filter(fits)] : [];
  const { length } = shown;
  useEffect(() => {
    if (still || reader || !focused || length < 2) return;
    const timer = setInterval(() => {
      glideTo(turn, 2, 220, () => {
        setAt(n => n + 1);
        turn.setValue(0);
        glideTo(turn, 1, 320);
      });
    }, 3400);
    return () => clearInterval(timer);
  }, [focused, length, reader, still, turn]);
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent }) => setRoom(nativeEvent.layout.width)}
      pointerEvents="none"
      style={styles.ideas}
    >
      <View style={styles.measured}>
        {ideas.map(idea => (
          <Txt
            key={idea}
            maxFontSizeMultiplier={1.6}
            numberOfLines={1}
            onLayout={({ nativeEvent }) => {
              const width = Math.ceil(nativeEvent.layout.width);
              setWidths(known => (known[idea] === width ? known : { ...known, [idea]: width }));
            }}
          >
            {idea}
          </Txt>
        ))}
      </View>
      <Animated.View
        style={{
          opacity: turn.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }),
          transform: [{ translateY: turn.interpolate({ inputRange: [0, 1, 2], outputRange: [12, 0, -12] }) }],
        }}
      >
        <Txt maxFontSizeMultiplier={1.6} numberOfLines={1} tone="muted">
          {shown[at % length]}
        </Txt>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: {
    height: TAB_BAR,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 6,
    gap: space.s,
  },
  ideas: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  // Out of sight, and wide enough for all of them in one line.
  measured: { position: 'absolute', width: 2000, flexDirection: 'row', opacity: 0 },
  input: { minHeight: 48, paddingVertical: 0, paddingHorizontal: 0, lineHeight: undefined },
});
