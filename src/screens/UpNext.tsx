import { useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useEntries, useUpNext } from '../data/lists';
import type { Route } from '../nav/types';
import { FullMessage } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EntryRow } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { PageTop, Screen, useClockShade } from '../ui/screen';

/** What someone wants to get to soon. One that's taken off here stays in its place until the page is left. */
export function UpNextScreen() {
  const bottom = useDockSpace();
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
            <PageTop title="Up next" />
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item }) => <EntryRow entry={item} keeps />}
        showsVerticalScrollIndicator={false}
        testID="up_next_list"
      />
      {shade}
    </Screen>
  );
}
