import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { HomePart, Nav, Route } from '../nav/types';
import { accountsEnabled, useSignedIn } from '../state/account';
import { useBookmarkedList, type Bookmarked } from '../state/bookmarked';
import { useCompletedList } from '../state/completed';
import { space } from '../theme';
import { FullMessage, Notice } from '../ui/base';
import { BookmarkedRow, isMixed } from '../ui/Bookmarked';
import { ChipBar } from '../ui/ChipBar';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import { NamedPage } from '../ui/NamedPage';
import { PageTop, useClockShade } from '../ui/screen';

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

/** Everything someone is done with. What's taken off here may be picked for them again. */
export const CompletedScreen = () => (
  <Marked
    completed
    title="Completed"
    all={useCompletedList()}
    nothing={
      <FullMessage
        quiet
        icon="done"
        title="Nothing completed yet"
        text="Press the tick on anything you’ve read, heard or watched. It won’t be picked for you again."
      />
    }
  />
);

/**
 * Everything with a bookmark on it, on one page for the whole app. It opens with what belongs to the part someone came
 * from.
 */
export function BookmarkedScreen() {
  const navigation = useNavigation<Nav>();
  const from = useRoute<Route<'Bookmarked'>>().params?.part;
  const signedIn = useSignedIn();
  const all = useBookmarkedList();
  return (
    <Marked
      title="Bookmarked"
      all={all}
      from={from}
      note={
        accountsEnabled && !signedIn && all.length > 0 ? (
          <Notice
            icon="user"
            onPress={() => navigation.navigate('Login')}
            style={styles.invite}
            text="Log in to keep your bookmarks on every device."
          />
        ) : null
      }
      nothing={
        <FullMessage
          quiet
          icon="bookmark"
          title="Nothing bookmarked yet"
          text="Press the bookmark on anything you want to come back to, and find it here."
        />
      }
    />
  );
}

/** What someone has marked, with a button for each part of the app that it's from. */
function Marked({
  title,
  all,
  from,
  note,
  nothing,
  completed,
}: {
  title: string;
  all: Bookmarked[];
  /** The part it opens with. */
  from?: HomePart;
  note?: React.ReactNode;
  nothing: React.ReactElement;
  completed?: boolean;
}) {
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const [part, setPart] = useState(() => (from && all.some(one => one.part === from) ? from : undefined));
  const parts = PARTS.filter(name => all.some(one => one.part === name));
  const choices = [
    { of: null, title: 'All', testID: 'bookmarked_All' },
    ...parts.map(name => ({ of: name, title: name, testID: `bookmarked_${name}` })),
  ];
  const shown = part ? all.filter(one => one.part === part) : all;
  const even = isMixed(shown);
  return (
    <NamedPage id={title} title={title}>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={shown}
        keyExtractor={({ id }) => id}
        getItemType={({ type }) => type}
        ListEmptyComponent={nothing}
        ListHeaderComponent={
          <View>
            <Glow height={420} />
            <PageTop title={title} />
            {parts.length > 1 ? (
              <ChipBar choices={choices} chosen={part ?? null} onChoose={of => setPart(of ?? undefined)} />
            ) : null}
            {note}
          </View>
        }
        onScroll={onScroll}
        renderItem={({ item }) => <BookmarkedRow one={item} completed={completed} even={even} />}
        showsVerticalScrollIndicator={false}
        testID="bookmarked_list"
      />
      {shade}
    </NamedPage>
  );
}

const styles = StyleSheet.create({
  invite: { marginHorizontal: space.l, marginBottom: space.gutter },
});
