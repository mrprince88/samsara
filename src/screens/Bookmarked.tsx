import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { HomePart, Nav, Route } from '../nav/types';
import { accountsEnabled, useSignedIn } from '../state/account';
import { useBookmarked, type Bookmarked } from '../state/bookmarked';
import { space } from '../theme';
import { FullMessage, Notice } from '../ui/base';
import { BookmarkedRow } from '../ui/Bookmarked';
import { ChipBar } from '../ui/ChipBar';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import { PageTop, Screen, useClockShade } from '../ui/screen';

/** In the order of the tabs. */
const PARTS: readonly HomePart[] = [
  'Books',
  'Comics',
  'Articles',
  'Audiobooks',
  'Radio',
  'Podcasts',
  'Films',
  'Shows',
  'Documentaries',
  'Talks',
];

/**
 * Everything with a bookmark on it, on one page for the whole app. It opens with what belongs to the part someone came
 * from. What loses its bookmark here stays in its place until the page is left, so that it can have it back.
 */
export function BookmarkedScreen() {
  const navigation = useNavigation<Nav>();
  const from = useRoute<Route<'Bookmarked'>>().params?.part;
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const signedIn = useSignedIn();
  const now = useBookmarked();
  const [before] = useState(now);
  const known = new Set(before.map(({ id }) => id));
  const all: Bookmarked[] = [...now.filter(({ id }) => !known.has(id)), ...before];
  const [part, setPart] = useState(() => (from && now.some(one => one.part === from) ? from : undefined));
  const parts = PARTS.filter(name => all.some(one => one.part === name));
  const choices = [
    { of: null, title: 'All', testID: 'bookmarked_All' },
    ...parts.map(name => ({ of: name, title: name, testID: `bookmarked_${name}` })),
  ];
  return (
    <Screen>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={part ? all.filter(one => one.part === part) : all}
        keyExtractor={({ id }) => id}
        getItemType={({ type }) => type}
        ListEmptyComponent={
          <FullMessage
            quiet
            icon="bookmark"
            title="Nothing bookmarked yet"
            text="Press the bookmark on anything you want to come back to, and find it here."
          />
        }
        ListHeaderComponent={
          <View>
            <Glow height={420} />
            <PageTop title="Bookmarked" />
            {parts.length > 1 ? (
              <ChipBar choices={choices} chosen={part ?? null} onChoose={of => setPart(of ?? undefined)} />
            ) : null}
            {accountsEnabled && !signedIn && all.length > 0 ? (
              <Notice
                icon="user"
                onPress={() => navigation.navigate('Login')}
                style={styles.invite}
                text="Log in to keep your bookmarks on every device."
              />
            ) : null}
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item }) => <BookmarkedRow one={item} />}
        showsVerticalScrollIndicator={false}
        testID="bookmarked_list"
      />
      {shade}
    </Screen>
  );
}

const styles = StyleSheet.create({
  invite: { marginHorizontal: space.l, marginBottom: space.gutter },
});
