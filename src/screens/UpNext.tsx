import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEntries, useUpNext } from '../data/lists';
import type { Route } from '../nav/types';
import { space } from '../theme';
import { FullMessage, IconButton, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EntryRow } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { Screen, useClockShade } from '../ui/screen';
import { useReadFirst } from '../ui/voice';

/** What someone wants to get to soon. One that's ticked off here stays in its place until the page is left. */
export function UpNextScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const first = useReadFirst('next');
  const { shade, onScroll } = useClockShade();
  const kinds = useRoute<Route<'UpNext'>>().params?.kinds;
  const all = useUpNext();
  const now = useMemo(() => (kinds ? all.filter(({ kind }) => kinds.includes(kind)) : all), [all, kinds]);
  const [before] = useState(() => now.map(({ id }) => id));
  const ids = useMemo(
    () => [...new Set([...now.map(({ id }) => id).filter(id => !before.includes(id)), ...before])],
    [before, now],
  );
  const entries = useEntries(ids);
  return (
    <Screen>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={entries}
        keyExtractor={entry => entry.id}
        ListEmptyComponent={
          <FullMessage
            quiet
            icon="bookmark"
            title="Nothing up next"
            text="Press the bookmark on a book, a film or an essay to find it here."
          />
        }
        ListHeaderComponent={
          <View>
            <Glow height={420} />
            <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
              <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
              <Txt ref={first} accessibilityRole="header" kind="page" style={styles.flex}>
                Up next
              </Txt>
            </View>
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item }) => <EntryRow entry={item} ticks />}
        showsVerticalScrollIndicator={false}
        testID="up_next_list"
      />
      {shade}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingBottom: space.m },
});
