import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCounts, useUpNext, type EntryKind } from '../data/lists';
import { useStarted } from '../data/library';
import type { Nav, WatchPart } from '../nav/types';
import { BOOKS, DOCUMENTARIES, ESSAYS, FILMS, PODCASTS, SHOWS, TALKS } from '../state/lists';
import { radius, space, useColors } from '../theme';
import { Chip, Icon, IconButton, Progress, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { EntryShelf } from '../ui/entry';
import { Glow } from '../ui/Glow';
import type { IconName } from '../ui/icons';
import { Press } from '../ui/motion';
import { PullDown } from '../ui/PullDown';
import { Screen, useClockShade } from '../ui/screen';
import { MINE } from '../ui/Shelf';
import { useReadFirst } from '../ui/voice';

interface Group {
  name: string;
  icon: IconName;
  kinds: readonly EntryKind[];
  /** Where they all are. */
  open: (navigation: Nav) => void;
}

const watch = (part: WatchPart) => (navigation: Nav) =>
  navigation.navigate('Tabs', {
    screen: 'WatchTab',
    params: { screen: 'Watch', params: { part, at: Date.now() }, pop: true },
  });

const GROUPS: readonly Group[] = [
  { name: 'Books and comics', icon: 'book', kinds: BOOKS, open: navigation => navigation.navigate('Lists') },
  { name: 'Films', icon: 'watch', kinds: FILMS, open: watch('Films') },
  { name: 'Shows', icon: 'watch', kinds: SHOWS, open: watch('Shows') },
  { name: 'Documentaries and talks', icon: 'watch', kinds: [...DOCUMENTARIES, ...TALKS], open: watch('Documentaries') },
  {
    name: 'Essays',
    icon: 'article',
    kinds: ESSAYS,
    open: navigation =>
      navigation.navigate('Tabs', {
        screen: 'ReadTab',
        params: { screen: 'Read', params: { part: 'Articles', at: Date.now() }, pop: true },
      }),
  },
  {
    name: 'Podcasts',
    icon: 'audio',
    kinds: PODCASTS,
    open: navigation =>
      navigation.navigate('Tabs', {
        screen: 'ListenTab',
        params: { screen: 'Listen', params: { part: 'Podcasts', at: Date.now() }, pop: true },
      }),
  },
];

/** What's up next, what's begun, and how far someone has come with the curated lists. */
export function YoursScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const first = useReadFirst('yours');
  const { shade, onScroll } = useClockShade();
  const upNext = useUpNext();
  const counts = useCounts();
  const reading = useStarted('read');
  const listening = useStarted('listen');
  const started = reading.length + listening.length;
  const finished = [...counts.values()].reduce((sum, { done }) => sum + done, 0);
  const openMine = (side: 'read' | 'listen') => navigation.navigate('Mine', { side });
  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        onScroll={onScroll}
        refreshControl={<PullDown />}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="yours"
      >
        <Glow height={460} />
        <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
          <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
          <Txt ref={first} accessibilityRole="header" kind="page" style={styles.flex}>
            Yours
          </Txt>
          <IconButton
            name="gear"
            label="Settings"
            filled
            onPress={() => navigation.navigate('Profile')}
            testID="settings"
          />
        </View>
        <View style={styles.numbers}>
          <Number count={upNext.length} name="Up next" onPress={() => navigation.navigate('UpNext')} />
          <Number count={started} name="Started" onPress={() => openMine(reading.length > 0 ? 'read' : 'listen')} />
          <Number count={finished} name="Finished" />
        </View>
        <EntryShelf
          name="Up next"
          count={String(upNext.length)}
          entries={upNext}
          onAll={() => navigation.navigate('UpNext')}
          style={styles.shelf}
          testID="yours_next"
        />
        <View style={styles.chips}>
          <Chip title={MINE.read} onPress={() => openMine('read')} testID="yours_read" />
          <Chip title={MINE.listen} onPress={() => openMine('listen')} testID="yours_listen" />
          <Chip title="Highlights" onPress={() => navigation.navigate('Highlights')} testID="yours_highlights" />
        </View>
        <Txt accessibilityRole="header" kind="title" style={styles.name}>
          Curated lists
        </Txt>
        {GROUPS.map(({ name, icon, kinds, open }) => {
          const all = kinds.map(kind => counts.get(kind)).filter(one => one !== undefined);
          const count = all.reduce((sum, one) => sum + one.count, 0);
          const done = all.reduce((sum, one) => sum + one.done, 0);
          if (count === 0) return null;
          return (
            <Press
              key={name}
              accessibilityLabel={`${name}, ${done} of ${count} finished`}
              accessibilityRole="button"
              onPress={() => open(navigation)}
              shrink={0.98}
              style={styles.group}
              testID="yours_group"
            >
              <Icon name={icon} size={23} />
              <View style={styles.groupWords}>
                <View style={styles.line}>
                  <Txt kind="heading" style={styles.flex}>
                    {name}
                  </Txt>
                  <Txt kind="label" tone="muted">
                    {done} of {count.toLocaleString('en')}
                  </Txt>
                </View>
                <Progress value={done / count} none={done === 0} />
              </View>
            </Press>
          );
        })}
      </ScrollView>
      {shade}
    </Screen>
  );
}

function Number({ count, name, onPress }: { count: number; name: string; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={`${name}: ${count}`}
      accessibilityRole={onPress ? 'button' : 'text'}
      disabled={!onPress}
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
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingBottom: space.m },
  numbers: { flexDirection: 'row', gap: 10, paddingHorizontal: space.l, paddingTop: space.xs },
  number: { flex: 1, borderRadius: radius.l, padding: 16, gap: 2 },
  shelf: { paddingTop: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingHorizontal: space.l, paddingTop: 22 },
  name: { paddingHorizontal: space.l, paddingTop: 28, paddingBottom: 6 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 18, minHeight: 64, paddingHorizontal: space.l },
  groupWords: { flex: 1, gap: 9 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: space.s },
});
