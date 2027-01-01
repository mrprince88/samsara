import { useNavigation } from '@react-navigation/native';
import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { useNextOf, type EntryKind } from '../data/lists';
import type { Nav } from '../nav/types';
import { EntryShelf } from './entry';

/** What someone put a bookmark on, in the part of the app where it belongs. It isn't there as long as there's nothing. */
export function NextShelf({ kinds, style }: { kinds: readonly EntryKind[]; style?: StyleProp<ViewStyle> }) {
  const navigation = useNavigation<Nav>();
  const entries = useNextOf(kinds);
  return (
    <EntryShelf
      plain
      name="Up next"
      count={String(entries.length)}
      entries={entries}
      onAll={() => navigation.navigate('UpNext', { kinds })}
      style={style}
      testID="next_shelf"
    />
  );
}
