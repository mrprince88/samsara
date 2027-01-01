import React, { useRef, useState, type ReactElement } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { clearPastSearches, forgetSearch, usePastSearches } from '../data/library';
import type { LookupField, PastSearch } from '../data/types';
import { radius, space, useColors } from '../theme';
import { Icon, IconButton, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EASE, isStill, MOVES, Press } from '../ui/motion';
import { growSearch } from '../ui/FoundHead';
import { Opener } from '../ui/Opener';
import { useClockShade } from '../ui/screen';
import { SearchTop } from '../ui/SearchTop';

const ONLY_IN: Record<LookupField, string> = { title: 'Title', author: 'Author', subject: 'Kind of book' };

/** What was looked for before, for whoever has just touched the field. The tiles under it stay where they are. */
export function Recent({ close }: { close: ReactElement }) {
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade('recent');
  const now = usePastSearches();
  // Once they've all been cleared, the list still has to be there while it fades.
  const [recents, setRecents] = useState(now);
  if (now.length > 0 && now !== recents) setRecents(now);
  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        showsVerticalScrollIndicator={false}
        testID="past_searches"
      >
        <SearchTop close={close}>
          <Txt accessibilityRole="header" kind="page">
            Search
          </Txt>
        </SearchTop>
        <View style={styles.rows}>
          <View style={styles.head}>
            <Txt accessibilityRole="header" kind="label" tone="muted">
              Recent
            </Txt>
            <Press
              accessibilityLabel="Clear recent searches"
              accessibilityRole="button"
              onPress={clearPastSearches}
              style={styles.clear}
              testID="forget_searches"
            >
              <Txt kind="label" tone="accent" style={styles.clearWords}>
                Clear all
              </Txt>
            </Press>
          </View>
          {recents.map(past => (
            <Row key={past.term} past={past} />
          ))}
        </View>
      </ScrollView>
      {shade}
    </>
  );
}

function Row({ past: { term, filters } }: { past: PastSearch }) {
  const colors = useColors();
  const height = useRef(0);
  const [left] = useState(() => new Animated.Value(1));
  const [leaving, setLeaving] = useState(0);
  const only = filters.length === 1 ? filters[0] : null;
  const line = only ? ONLY_IN[only] : null;
  // The ones below move up to its place as it goes.
  const forget = () => {
    if (isStill()) return forgetSearch(term);
    setLeaving(height.current);
    Animated.timing(left, { toValue: 0, duration: MOVES, easing: EASE, useNativeDriver: false }).start(() =>
      forgetSearch(term),
    );
  };
  return (
    <Animated.View
      onLayout={({ nativeEvent }) => {
        if (!leaving) height.current = nativeEvent.layout.height;
      }}
      style={[styles.line, leaving > 0 && { opacity: left, height: Animated.multiply(left, leaving) }]}
    >
      <Opener
        accessibilityLabel={[term, line, 'searched before'].filter(Boolean).join(', ')}
        inside={styles.row}
        onOpen={card => growSearch(term, only ?? 'any', card)}
        style={styles.flex}
        testID="past_search"
      >
        <View style={[styles.disc, { backgroundColor: colors.dark ? '#FFFFFF1A' : '#00000012' }]}>
          <Icon name="clock" size={20} color={colors.text} />
        </View>
        <View style={styles.words}>
          <Txt kind="heading" numberOfLines={1}>
            {term}
          </Txt>
          {line ? (
            <Txt kind="label" numberOfLines={1} tone="muted">
              {line}
            </Txt>
          ) : null}
        </View>
      </Opener>
      <IconButton
        name="close"
        label={`Forget ${term}`}
        size={18}
        color={colors.muted}
        onPress={forget}
        testID="forget_search"
      />
    </Animated.View>
  );
}

const DISC = 42;

const styles = StyleSheet.create({
  rows: { paddingTop: space.s, paddingLeft: space.l, paddingRight: space.m, maxWidth: 760 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clear: { minHeight: 48, justifyContent: 'center', paddingHorizontal: space.m },
  clearWords: { fontWeight: '600' },
  line: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  flex: { flex: 1 },
  row: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 14 },
  words: { flex: 1, gap: 2 },
  disc: { width: DISC, height: DISC, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
