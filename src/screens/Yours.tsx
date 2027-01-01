import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useCounts, type EntryKind } from '../data/lists';
import { useHighlightCount } from '../data/highlights';
import { openPart } from '../nav/actions';
import type { HomePart, Nav, OwnPart } from '../nav/types';
import { useBookmarked } from '../state/bookmarked';
import { useCompleted } from '../state/completed';
import { useKept } from '../state/kept';
import { COMIC_KINDS, DOCUMENTARIES, ESSAYS, FILMS, ONLY_BOOKS, PODCASTS, SHOWS, TALKS } from '../state/lists';
import { radius, space, useColors } from '../theme';
import { Icon, IconButton, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { Glow } from '../ui/Glow';
import type { IconName } from '../ui/icons';
import { Press } from '../ui/motion';
import { PageTop, Screen, useClockShade } from '../ui/screen';
import { MINE } from '../ui/Shelf';

interface Group {
  /** Its part of the app, which it opens. */
  name: HomePart;
  icon: IconName;
  kinds: readonly EntryKind[];
}

const GROUPS: readonly Group[] = [
  { name: 'Books', icon: 'book', kinds: ONLY_BOOKS },
  { name: 'Comics', icon: 'book', kinds: COMIC_KINDS },
  { name: 'Articles', icon: 'article', kinds: ESSAYS },
  { name: 'Podcasts', icon: 'audio', kinds: PODCASTS },
  { name: 'Films', icon: 'watch', kinds: FILMS },
  { name: 'Shows', icon: 'watch', kinds: SHOWS },
  { name: 'Documentaries', icon: 'watch', kinds: DOCUMENTARIES },
  { name: 'Talks', icon: 'watch', kinds: TALKS },
];

/** What's bookmarked, begun, completed or on the phone, and the curated lists. Each has one way in. */
export function YoursScreen() {
  const navigation = useNavigation<Nav>();
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade();
  const counts = useCounts();
  const mine = (part: OwnPart, count: number) => ({
    name: MINE[part],
    count,
    open: () => navigation.navigate('Mine', { part }),
  });
  const bookmarked = useBookmarked().length;
  const books = useKept('Books').length;
  const comics = useKept('Comics').length;
  const audiobooks = useKept('Audiobooks').length;
  const radio = useKept('Radio').length;
  const completed = useCompleted().length;
  const highlights = useHighlightCount();
  const tiles = [
    { name: 'Bookmarked', count: bookmarked, open: () => navigation.navigate('Bookmarked') },
    mine('Books', books),
    ...(comics > 0 ? [mine('Comics', comics)] : []),
    mine('Audiobooks', audiobooks),
    ...(radio > 0 ? [mine('Radio', radio)] : []),
    { name: 'Completed', count: completed, open: () => navigation.navigate('Completed') },
    { name: 'Highlights', count: highlights, open: () => navigation.navigate('Highlights') },
  ];
  /** Books and comics stand beside the archive's, so the curated ones have a page of their own. */
  const openCurated = (name: HomePart) => {
    if (name === 'Books') navigation.navigate('CuratedBooks');
    else if (name === 'Comics') navigation.navigate('CuratedComics');
    else openPart(name, true);
  };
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
          {tiles.map(({ name, count, open }, i) => (
            // With an odd one, the first is as wide as two.
            <Number key={name} count={count} name={name} onPress={open} wide={i === 0 && tiles.length % 2 === 1} />
          ))}
        </View>
        <Txt accessibilityRole="header" kind="title" style={styles.name}>
          Curated lists
        </Txt>
        {GROUPS.map(({ name, icon, kinds }) => {
          const count = kinds.reduce((sum, kind) => sum + (counts.get(kind) ?? 0), 0);
          if (count === 0) return null;
          return (
            <Press
              key={name}
              accessibilityLabel={`${name}, ${count}`}
              accessibilityRole="button"
              onPress={() => openCurated(name)}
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

function Number({ count, name, onPress, wide }: { count: number; name: string; onPress: () => void; wide: boolean }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={`${name}: ${count}`}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.number, wide && styles.wide, { backgroundColor: colors.dark ? '#FFFFFF17' : '#0000000F' }]}
      testID={`number_${name}`}
    >
      <Txt kind="display" maxFontSizeMultiplier={1.4}>
        {count}
      </Txt>
      <Txt kind="label" maxFontSizeMultiplier={1.4} numberOfLines={2}>
        {name}
      </Txt>
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: space.l, paddingTop: space.xs },
  number: { flexGrow: 1, flexBasis: '40%', borderRadius: radius.l, padding: 16, gap: 2 },
  wide: { flexBasis: '100%' },
  name: { paddingHorizontal: space.l, paddingTop: 28, paddingBottom: 6 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 56, paddingHorizontal: space.l },
});
