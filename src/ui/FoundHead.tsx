import React, { useRef, type ReactElement } from 'react';
import { ScrollView, StyleSheet, type ScrollViewInstance, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LookupField, SearchSide } from '../data/types';
import { currentTab, openSearch, warmSearch, whereNow } from '../nav/actions';
import type { Pressed } from '../state/flight';
import { useHasLists } from '../state/lists';
import { chooseKind, runSearch, useSearch, type Kind, type LookIn } from '../state/search';
import { space, useLayout } from '../theme';
import { Chip, IconButton, Txt } from './base';
import { growPlace } from './flight';
import { Glow } from './Glow';
import { besideButtons, SearchTop } from './SearchTop';

/** How far down the light of the search page reaches. */
export const SEARCH_LIGHT = 440;

const KINDS: readonly { kind: Kind | 'all'; title: string }[] = [
  { kind: 'all', title: 'All' },
  { kind: 'curated', title: 'Curated' },
  { kind: 'read', title: 'Books' },
  { kind: 'listen', title: 'Audiobooks' },
  { kind: 'comics', title: 'Comics' },
  { kind: 'articles', title: 'Articles' },
];

const nothing = () => {};

/** The way out of a search. */
export function CloseSearch({ onPress = nothing }: { onPress?: () => void }) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: top + space.s }}>
      <IconButton name="close" label="Close search" filled onPress={onPress} testID="search_close" />
    </View>
  );
}

/** What was looked for, and a button for each kind of thing that may have been found. */
export function FoundHead({
  name,
  kind,
  close = <CloseSearch />,
  back = nothing,
  onKind = nothing,
}: {
  name: string;
  kind: Kind | 'all';
  close?: ReactElement;
  back?: () => void;
  onKind?: (kind: Kind | 'all') => void;
}) {
  const { fontScale } = useLayout();
  const hasLists = useHasLists();
  const kinds = useRef<ScrollViewInstance>(null);
  return (
    <>
      <SearchTop close={close} flush>
        <View style={styles.found}>
          <IconButton name="back" label="Back" filled onPress={back} testID="search_back" />
          <Txt
            accessibilityRole="header"
            kind="page"
            numberOfLines={2}
            style={[styles.term, { paddingTop: besideButtons(fontScale) }]}
          >
            {name}
          </Txt>
        </View>
      </SearchTop>
      <ScrollView
        ref={kinds}
        // The last ones reach over the edge of a phone.
        onContentSizeChange={() => {
          if (kind === 'comics' || kind === 'articles') kinds.current?.scrollToEnd({ animated: false });
        }}
        accessibilityLabel="What to show"
        accessibilityRole="tablist"
        contentContainerStyle={styles.kinds}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
      >
        {KINDS.filter(option => hasLists || option.kind !== 'curated').map(option => (
          <Chip
            key={option.kind}
            title={option.title}
            selected={kind === option.kind}
            onPress={() => onKind(option.kind)}
            testID={`kind_${option.kind}`}
          />
        ))}
      </ScrollView>
    </>
  );
}

const pageOf = (name: string, kind: Kind | 'all', isTab?: boolean) =>
  ({
    kind: 'page',
    isTab,
    head: (
      <>
        <Glow height={SEARCH_LIGHT} />
        <FoundHead name={name} kind={kind} />
      </>
    ),
  } as const);

/** Which search it is, and what's shown of it. */
const whichSearch = () => {
  const { search, kind } = useSearch.getState();
  return `${search}/${kind}`;
};

export const FOUND = 'found';
export const FOUND_KIND = 'found/kind';

/** Looks for something, and has what's found come out of what was pressed. `name`: how the page calls it. */
export function growSearch(words: string, by: LookIn, card: Pressed, name = words) {
  growPlace(FOUND, card, pageOf(name, 'all'), () => runSearch(words, by), whichSearch);
}

/** The same from another tab. It's looked for at once, though its page comes a little later. */
export function growSearchFrom(words: string, by: LookupField, side: SearchSide, card: Pressed) {
  if (currentTab() === 'SearchTab') {
    return growPlace(FOUND, card, pageOf(words, 'all', true), () => openSearch(words, by, side), whereFound);
  }
  growPlace(FOUND, card, pageOf(words, 'all', true), () => openSearch(words, by, side, true), whereFound, warmSearch);
  runSearch(words, by, side);
}
const whereFound = () => `${whereNow()}/${whichSearch()}`;

/** All of one kind, out of the name over a few of them. */
export const growKind = (kind: Kind, name: string, card: Pressed) =>
  growPlace(FOUND_KIND, card, pageOf(name, kind), () => chooseKind(kind), whichSearch);

const styles = StyleSheet.create({
  found: { flexDirection: 'row', gap: space.s, marginLeft: space.m - space.l },
  term: { flex: 1, marginRight: 52 },
  kinds: { gap: space.s, paddingHorizontal: space.l, paddingVertical: space.gutter },
});
