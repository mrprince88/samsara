import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useCounts, type EntryKind } from '../data/lists';
import { useStarted } from '../data/library';
import type { ListenPart, Nav, ReadPart, WatchPart } from '../nav/types';
import { useBookmarked } from '../state/bookmarked';
import { COMIC_KINDS, DOCUMENTARIES, ESSAYS, FILMS, ONLY_BOOKS, PODCASTS, SHOWS, TALKS } from '../state/lists';
import { radius, space, useColors } from '../theme';
import { Chip, Icon, IconButton, Txt } from '../ui/base';
import { BookmarkedShelf } from '../ui/Bookmarked';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import type { IconName } from '../ui/icons';
import { Press } from '../ui/motion';
import { PageTop, Screen, useClockShade } from '../ui/screen';
import { MINE } from '../ui/Shelf';

interface Group {
  name: string;
  icon: IconName;
  kinds: readonly EntryKind[];
  /** Where they all are. */
  open: (navigation: Nav) => void;
}

const read = (part: ReadPart) => (navigation: Nav) =>
  navigation.navigate('Tabs', {
    screen: 'ReadTab',
    params: { screen: 'Read', params: { part, at: Date.now(), curated: true }, pop: true },
  });
const listen = (part: ListenPart) => (navigation: Nav) =>
  navigation.navigate('Tabs', {
    screen: 'ListenTab',
    params: { screen: 'Listen', params: { part, at: Date.now() }, pop: true },
  });
const watch = (part: WatchPart) => (navigation: Nav) =>
  navigation.navigate('Tabs', {
    screen: 'WatchTab',
    params: { screen: 'Watch', params: { part, at: Date.now() }, pop: true },
  });

const GROUPS: readonly Group[] = [
  { name: 'Books', icon: 'book', kinds: ONLY_BOOKS, open: navigation => navigation.navigate('Lists', { books: true }) },
  { name: 'Comics', icon: 'book', kinds: COMIC_KINDS, open: read('Comics') },
  { name: 'Essays', icon: 'article', kinds: ESSAYS, open: read('Articles') },
  { name: 'Podcasts', icon: 'audio', kinds: PODCASTS, open: listen('Podcasts') },
  { name: 'Films', icon: 'watch', kinds: FILMS, open: watch('Films') },
  { name: 'Shows', icon: 'watch', kinds: SHOWS, open: watch('Shows') },
  { name: 'Documentaries', icon: 'watch', kinds: DOCUMENTARIES, open: watch('Documentaries') },
  { name: 'Talks', icon: 'watch', kinds: TALKS, open: watch('Talks') },
];

/** What's bookmarked, what's begun, and the curated lists. */
export function YoursScreen() {
  const navigation = useNavigation<Nav>();
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const bookmarked = useBookmarked();
  const counts = useCounts();
  const reading = useStarted('read');
  const listening = useStarted('listen');
  const started = reading.length + listening.length;
  const openMine = (side: 'read' | 'listen') => navigation.navigate('Mine', { side });
  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="yours"
      >
        <Glow height={460} />
        <PageTop
          title="Yours"
          right={
            <IconButton
              name="gear"
              label="Settings"
              filled
              onPress={() => navigation.navigate('Profile')}
              testID="settings"
            />
          }
        />
        <View style={styles.numbers}>
          <Number count={bookmarked.length} name="Bookmarked" onPress={() => navigation.navigate('Bookmarked')} />
          <Number count={started} name="Started" onPress={() => openMine(reading.length > 0 ? 'read' : 'listen')} />
        </View>
        <BookmarkedShelf style={styles.shelf} />
        <View style={styles.chips}>
          <Chip title={MINE.read} onPress={() => openMine('read')} testID="yours_read" />
          <Chip title={MINE.listen} onPress={() => openMine('listen')} testID="yours_listen" />
          <Chip title="Highlights" onPress={() => navigation.navigate('Highlights')} testID="yours_highlights" />
        </View>
        <Txt accessibilityRole="header" kind="title" style={styles.name}>
          Curated lists
        </Txt>
        {GROUPS.map(({ name, icon, kinds, open }) => {
          const count = kinds.reduce((sum, kind) => sum + (counts.get(kind) ?? 0), 0);
          if (count === 0) return null;
          return (
            <Press
              key={name}
              accessibilityLabel={`${name}, ${count}`}
              accessibilityRole="button"
              onPress={() => open(navigation)}
              shrink={0.98}
              style={styles.group}
              testID="yours_group"
            >
              <Icon name={icon} size={23} />
              <Txt kind="heading" style={styles.flex}>
                {name}
              </Txt>
              <Txt kind="label" tone="muted">
                {count.toLocaleString('en')}
              </Txt>
            </Press>
          );
        })}
      </ScrollView>
      {shade}
    </Screen>
  );
}

function Number({ count, name, onPress }: { count: number; name: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={`${name}: ${count}`}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.number, { backgroundColor: colors.dark ? '#FFFFFF17' : '#0000000F' }]}
      testID={`number_${name}`}
    >
      <Txt kind="display" maxFontSizeMultiplier={1.4}>
        {count}
      </Txt>
      <Txt adjustsFontSizeToFit kind="label" maxFontSizeMultiplier={1.4} numberOfLines={1}>
        {name}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  numbers: { flexDirection: 'row', gap: 10, paddingHorizontal: space.l, paddingTop: space.xs },
  number: { flex: 1, borderRadius: radius.l, padding: 16, gap: 2 },
  shelf: { paddingTop: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingHorizontal: space.l, paddingTop: 22 },
  name: { paddingHorizontal: space.l, paddingTop: 28, paddingBottom: 6 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 56, paddingHorizontal: space.l },
});
