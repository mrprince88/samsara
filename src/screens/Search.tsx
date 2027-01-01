import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Nav, Route } from '../nav/types';
import { flyHome, isGrowing, useFlight } from '../state/flight';
import { chooseKind, clearSearch, recall, runSearch, setKeyword, useSearch } from '../state/search';
import { space, useLayout } from '../theme';
import { Comes } from '../ui/flight';
import { CloseSearch, FOUND, SEARCH_LIGHT } from '../ui/FoundHead';
import { Layer, Screen, SoftLayer } from '../ui/screen';
import { SearchField } from '../ui/SearchField';
import { usePastSearches } from '../data/library';
import { Found } from './SearchFound';
import { Recent } from './SearchRecent';
import { Start } from './SearchStart';
import { Suggested } from './SearchSuggested';

/** Where a search that's closed leads back to. */
const HOMES = { today: 'TodayTab', read: 'ReadTab', listen: 'ListenTab', watch: 'WatchTab' } as const;

const OUT_OF_SIGHT = 350;

/** One field for books, recordings, comics and articles. */
export function SearchScreen() {
  const navigation = useNavigation<Nav>();
  const params = useRoute<Route<'Search'>>().params;
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const from = useSearch(s => s.from);
  const hasResults = useSearch(s => s.status !== 'idle');
  const typed = useSearch(s => s.keyword.trim());
  const term = useSearch(s => s.term);
  const isTyping = typed !== '' && typed !== term;
  const isBare = !hasResults && !isTyping;
  // What's found may be coming out of something on the page, which has to stay under it until that has covered it.
  const isComing = useFlight(s => isGrowing(s, FOUND));
  const isLeaving = useFlight(s => s.flight?.back === true);
  // Once shown, the start stays under everything else, and is where it was left on the way back.
  const [begun, setBegun] = useState(isBare);
  if (isBare && !begun) setBegun(true);
  // Touching the field brings back what was looked for before. Without any, the start stays.
  const hasRecents = usePastSearches().length > 0;
  const isRecalling = useSearch(s => s.recalling) && isBare && hasRecents;
  const [recalled, setRecalled] = useState(false);
  if (isRecalling && !recalled) setRecalled(true);
  const now = isTyping ? 'typing' : hasResults ? 'found' : isRecalling ? 'recent' : 'start';
  const [before, setBefore] = useState({ shown: now, words: typed });
  if (!isComing && (before.shown !== now || before.words !== typed)) setBefore({ shown: now, words: typed });
  const under = isComing ? before : { shown: now, words: typed };

  // A book's page asked for an author or a subject. From another tab, the way back leads there.
  const asked = params?.at;
  const search = useSearch(s => s.search);
  const [visit, setVisit] = useState(-1);
  const visiting = visit === search;
  useEffect(() => {
    if (!asked || !params?.for) return;
    if (!params.runs) runSearch(params.for, params.by ?? 'any', params.side);
    setVisit(params.away ? useSearch.getState().search : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  // Leaving for another tab ends the visit. Opening a book found here doesn't.
  useEffect(() => {
    const tab = navigation.getParent();
    return tab?.addListener('blur', () => {
      const { routes, index = 0 } = tab.getState();
      if (routes[index].name !== 'SearchTab') setVisit(-1);
    });
  }, [navigation]);

  const kind = useSearch(s => s.kind);
  const back = useCallback(() => {
    // From one kind it's back to a little of everything.
    if (kind !== 'all') flyHome(() => chooseKind('all'));
    else if (visiting && navigation.canGoBack()) flyHome(() => navigation.goBack());
    else flyHome(clearSearch);
  }, [kind, navigation, visiting]);
  useFocusEffect(
    useCallback(() => {
      if (isBare && !isRecalling) return;
      const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
        Keyboard.dismiss();
        if (isRecalling) {
          recall(false);
          return true;
        }
        // Whoever changes their mind about another word is back at what was found for the last one.
        if (isTyping && hasResults) setKeyword(term);
        else if (isTyping) clearSearch();
        else back();
        return true;
      });
      return () => pressed.remove();
    }, [back, hasResults, isBare, isRecalling, isTyping, term]),
  );

  // Whoever closes a search is done with it. It's cleared once it's out of sight.
  const close = () => {
    navigation.navigate('Tabs', { screen: HOMES[from] });
    setTimeout(() => useSearch.getState().search === search && clearSearch(), OUT_OF_SIGHT);
  };
  // Beside the tabs of a wide screen there's nothing to close, and the field isn't among them.
  const top = wide ? (
    <View style={{ paddingTop: insets.top + space.s }}>
      <SearchField style={styles.wideField} />
    </View>
  ) : (
    <CloseSearch onPress={close} />
  );
  // They come and go softly, but not where something else covers them.
  const atOnce = isLeaving || (under.shown !== 'start' && under.shown !== 'recent');
  return (
    <Screen glow={SEARCH_LIGHT}>
      {begun ? (
        <SoftLayer shown={under.shown === 'start'} atOnce={atOnce}>
          <Start close={top} />
        </SoftLayer>
      ) : null}
      {recalled ? (
        <SoftLayer shown={under.shown === 'recent'} atOnce={atOnce}>
          <Recent close={top} />
        </SoftLayer>
      ) : null}
      {under.shown === 'typing' ? (
        <Comes>
          <Suggested typed={under.words} close={top} />
        </Comes>
      ) : null}
      {hasResults ? (
        <Layer shown={!isTyping}>
          <Comes key={search} id={FOUND}>
            <Found close={top} back={back} />
          </Comes>
        </Layer>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wideField: { marginHorizontal: space.l, maxWidth: 640 },
});
