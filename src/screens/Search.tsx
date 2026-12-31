import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Nav, Route } from '../nav/types';
import { chooseKind, clearSearch, runSearch, setKeyword, useSearch } from '../state/search';
import { space, useLayout } from '../theme';
import { IconButton } from '../ui/base';
import { Layer, Screen } from '../ui/screen';
import { SearchField } from '../ui/SearchField';
import { Found } from './SearchFound';
import { Start } from './SearchStart';
import { Suggested } from './SearchSuggested';

/** Where a search that's closed leads back to. */
const HOMES = { read: 'ReadTab', listen: 'ListenTab', articles: 'ArticlesTab' } as const;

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
  // Once shown, the start stays under everything else, and is where it was left on the way back.
  const [begun, setBegun] = useState(isBare);
  if (isBare && !begun) setBegun(true);

  // A book's page asked for an author or a subject. From another tab, the way back leads there.
  const asked = params?.at;
  const search = useSearch(s => s.search);
  const [visit, setVisit] = useState(-1);
  const visiting = visit === search;
  useEffect(() => {
    if (!asked || !params?.for) return;
    runSearch(params.for, params.by ?? 'any', params.side);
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
    if (kind !== 'all') chooseKind('all');
    else if (visiting && navigation.canGoBack()) navigation.goBack();
    else clearSearch();
  }, [kind, navigation, visiting]);
  useFocusEffect(
    useCallback(() => {
      if (isBare || (visiting && !isTyping && kind === 'all')) return;
      const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
        Keyboard.dismiss();
        // Whoever changes their mind about another word is back at what was found for the last one.
        if (isTyping && hasResults) setKeyword(term);
        else if (isTyping) clearSearch();
        else back();
        return true;
      });
      return () => pressed.remove();
    }, [back, hasResults, isBare, isTyping, kind, term, visiting]),
  );

  // Whoever closes a search is done with it. It's cleared once it's out of sight.
  const close = () => {
    navigation.navigate('Tabs', { screen: HOMES[from] });
    setTimeout(() => useSearch.getState().search === search && clearSearch(), OUT_OF_SIGHT);
  };
  const top = (
    <View style={{ paddingTop: insets.top + space.s }}>
      {/* Beside the tabs of a wide screen there's nothing to close, and the field isn't among them. */}
      {wide ? (
        <SearchField style={styles.wideField} />
      ) : (
        <IconButton name="close" label="Close search" filled onPress={close} testID="search_close" />
      )}
    </View>
  );
  return (
    <Screen glow={440}>
      {begun ? (
        <Layer shown={isBare}>
          <Start close={top} />
        </Layer>
      ) : null}
      {hasResults ? (
        <Layer shown={!isTyping}>
          <Found close={top} back={back} />
        </Layer>
      ) : null}
      {isTyping ? (
        <Layer shown>
          <Suggested typed={typed} close={top} />
        </Layer>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wideField: { marginHorizontal: space.l, maxWidth: 640 },
});
