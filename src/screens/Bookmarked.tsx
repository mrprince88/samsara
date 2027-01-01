import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { HomePart, Nav, Route } from '../nav/types';
import { accountsEnabled, useSignedIn } from '../state/account';
import { useBookmarked, type Bookmarked } from '../state/bookmarked';
import { space } from '../theme';
import { Chip, FullMessage, Notice } from '../ui/base';
import { BookmarkedRow } from '../ui/Bookmarked';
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
              <ScrollView
                accessibilityRole="tablist"
                contentContainerStyle={styles.parts}
                horizontal
                showsHorizontalScrollIndicator={false}
              >
                <Chip title="All" selected={!part} onPress={() => setPart(undefined)} testID="bookmarked_All" />
                {parts.map(name => (
                  <Chip
                    key={name}
                    title={name}
                    selected={name === part}
                    onPress={() => setPart(name)}
                    testID={`bookmarked_${name}`}
                  />
                ))}
              </ScrollView>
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
  parts: { gap: space.s, paddingHorizontal: space.l, paddingBottom: space.m },
  invite: { marginHorizontal: space.l, marginBottom: space.gutter },
});
