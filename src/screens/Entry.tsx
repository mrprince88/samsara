import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KIND, lightOf, lineFor, scoredBy } from '../data/entryLook';
import { itemsById } from '../data/library';
import { useBeside, useCopies, useEntry, type EntryLink, type Placed } from '../data/lists';
import { plainWords } from '../data/text';
import { openItem, openList } from '../nav/actions';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { lookForCopy } from '../state/lists';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { FullMessage, Icon, IconButton, Txt } from '../ui/base';
import { useDockSpace, usePane } from '../ui/dock';
import { EntryCover, EntryShelf, markEntry, openLink, Score } from '../ui/entry';
import { EntryActions } from '../ui/EntryActions';
import { Glow } from '../ui/Glow';
import { Press } from '../ui/motion';
import { Screen, TopBar } from '../ui/screen';
import { useReadFirst } from '../ui/voice';

/** One thing on a curated list: what's known of it, where it is, and what stands beside it. */
export function EntryScreen() {
  const { id } = useRoute<Route<'Entry'>>().params;
  const entry = useEntry(id);
  const { key, picture } = entry ? lightOf(entry) : { key: 'entry', picture: null };
  useBookInView(key, picture);
  return (
    <CoverTheme itemId={key} cover={picture}>
      <Screen>{entry ? <Page key={id} entry={entry} /> : <Gone />}</Screen>
    </CoverTheme>
  );
}

function Gone() {
  const navigation = useNavigation();
  return (
    <FullMessage
      icon="bookmark"
      title="This isn’t on a curated list any more"
      action="Back"
      onAction={() => navigation.goBack()}
    />
  );
}

const plural = (count: number, one: string) => `${count.toLocaleString('en')} ${one}${count === 1 ? '' : 's'}`;

function Page({ entry }: { entry: Placed }) {
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const pane = usePane();
  const { wide } = useLayout();
  const first = useReadFirst(entry.id);
  const scroll = useRef(new Animated.Value(0)).current;
  const [end, setEnd] = useState(420);
  const { same, section } = useBeside(entry);
  const { title, creator, year, pages, episodes, actors, kind, list, links } = entry;
  const look = KIND[kind];
  const isFlat = look.shape < 1;
  const room = Math.min(pane - space.l * 2, 560);
  const width = Math.round(isFlat ? room : Math.min(room * (look.shape === 1 ? 0.5 : 0.56), 250));
  const long = title.length;
  const size = long > 70 ? 25 : long > 34 ? 29 : 35;
  const isWatched = look.sign === 'watch';
  const about = (isWatched ? [year, entry.section] : [lineFor(entry)]).filter(Boolean).join(' · ');
  const facts = [
    pages ? plural(pages, 'page') : null,
    episodes ? plural(episodes, 'episode') : null,
    isWatched || !creator ? null : year,
  ].filter(Boolean);
  const share = () => Share.share({ message: [title, links[0]?.url].filter(Boolean).join('\n') }).catch(() => {});
  return (
    <>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="entry_page"
      >
        <Glow height={insets.top + 64 + width * look.shape + 190} />
        <View
          onLayout={e => setEnd(e.nativeEvent.layout.height)}
          style={[styles.head, { paddingTop: insets.top + 68 }]}
        >
          <EntryCover entry={entry} width={width} shadow />
          <Txt
            ref={first}
            accessibilityRole="header"
            kind="display"
            style={[styles.title, { fontSize: size, lineHeight: Math.round(size * 1.24) }]}
            testID="entry_title"
          >
            {title}
          </Txt>
        </View>
        <View style={styles.about}>
          {about ? <Txt tone="muted">{about}</Txt> : null}
          {entry.score || facts.length > 0 ? (
            <View style={styles.facts}>
              <Score entry={entry} by={scoredBy(entry)} />
              {facts.map(fact => (
                <Txt key={fact} kind="label" tone="muted">
                  {fact}
                </Txt>
              ))}
            </View>
          ) : null}
          {actors ? (
            <Txt kind="label" tone="muted">
              {kind === 'anime' ? 'Voices: ' : 'With '}
              {actors}
            </Txt>
          ) : null}
        </View>
        {/* On a phone they're where the tabs are. */}
        {wide ? <EntryActions id={entry.id} style={styles.actions} /> : null}
        {look.sign === 'book' ? <Copy entry={entry} /> : null}
        <View style={styles.links}>
          {links.map(link => (
            <LinkChip key={link.url} link={link} title={title} />
          ))}
          <NotForMe entry={entry} />
        </View>
        <EntryShelf
          name={look.sign === 'watch' || !creator ? 'By the same people' : `More by ${creator}`}
          entries={same}
          style={styles.shelf}
          testID="same_author"
        />
        <EntryShelf
          name={`More in ${entry.section}`}
          count={String(section.length + 1)}
          entries={section}
          onAll={() => openList(list, entry.section)}
          style={styles.shelf}
          testID="same_section"
        />
      </Animated.ScrollView>
      <TopBar
        scroll={scroll}
        title={title}
        right={<IconButton name="share" label="Share" filled onPress={share} testID="share" />}
        floating={scroll.interpolate({
          inputRange: wide ? [end - 90, end - 40] : [end - insets.top - 70, end - insets.top - 20],
          outputRange: [0, 1],
          extrapolate: 'clamp',
        })}
      />
    </>
  );
}

/** Leads out of the app, and says where to. */
function LinkChip({ link, title }: { link: EntryLink; title: string }) {
  const colors = useColors();
  return (
    <Press
      accessibilityHint="Leaves the app"
      accessibilityLabel={`${title} on ${link.name}`}
      accessibilityRole="link"
      onPress={() => openLink(link.url)}
      style={[styles.link, { backgroundColor: colors.raised }]}
      testID="entry_link"
    >
      <Icon name="browser" size={19} color={colors.text} />
      <Txt kind="heading">{link.name}</Txt>
    </Press>
  );
}

/** Keeps it out of what the app suggests. */
function NotForMe({ entry }: { entry: Placed }) {
  const colors = useColors();
  const said = entry.mark === 'no';
  const ink = said ? colors.onPrimary : colors.text;
  return (
    <Press
      accessibilityHint="Keeps it out of the suggestions"
      accessibilityRole="button"
      accessibilityState={{ selected: said }}
      onPress={() => markEntry(entry, 'no')}
      style={[styles.link, { backgroundColor: said ? colors.primary : colors.raised }]}
      testID="entry_no"
    >
      <Icon name="eye_off" size={19} color={ink} />
      <Txt kind="heading" style={{ color: ink }}>
        Not for me
      </Txt>
    </Press>
  );
}

/** Only its letters and numbers, as no two catalogues have the same dots and dashes. */
const bare = (title: string) => plainWords(title).replace(/[^\p{L}\p{N}]/gu, '');

/** Whether the archive has the book, to read or to hear, and the way to that copy. */
function Copy({ entry }: { entry: Placed }) {
  const colors = useColors();
  const copies = useCopies(entry.id);
  const [failed, setFailed] = useState(false);
  const unknown = copies === null && (entry.creator !== null || entry.kind !== 'book');
  useEffect(() => {
    if (!unknown) return;
    const controller = new AbortController();
    lookForCopy(entry, controller.signal).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
    // It's looked for once, whatever else becomes known of the book.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id, unknown]);

  const { read = null, listen = null } = copies ?? {};
  const id = read ?? listen;
  const item = id ? itemsById([id], true).get(id) : undefined;
  const words = id
    ? [
        read && listen ? 'Free to read and hear' : read ? 'Free to read' : 'Free to listen to',
        // The edition that opens may be another one than the one on the list.
        item && bare(item.title) !== bare(entry.title) ? item.title : 'From the Internet Archive.',
      ]
    : unknown && !failed
    ? ['Looking for a free copy', 'This takes a few seconds.']
    : failed
    ? ['Couldn’t look for a free copy', 'Check your connection, and open this page again.']
    : ['Not free to read', 'The archive has no free copy of it.'];
  return (
    <Press
      accessibilityLabel={`${words[0]}. ${words[1]}`}
      accessibilityRole={id ? 'button' : 'text'}
      disabled={!id}
      onPress={() => id && openItem(id, item)}
      shrink={0.98}
      style={[styles.copy, { backgroundColor: colors.surface }]}
      testID="entry_copy"
    >
      <Icon name={listen && !read ? 'audio' : 'book'} size={24} color={id ? colors.accent : colors.muted} />
      <View style={styles.copyWords}>
        <Txt kind="heading">{words[0]}</Txt>
        <Txt kind="label" numberOfLines={2} tone="muted">
          {words[1]}
        </Txt>
      </View>
      {id ? <Icon name="chevron_right" size={18} color={colors.muted} /> : null}
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: space.l },
  title: { marginTop: 22 },
  about: { paddingHorizontal: space.l, paddingTop: 6, gap: 8 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 16, rowGap: 4 },
  actions: { maxWidth: 440, marginTop: 20, marginHorizontal: space.l },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingHorizontal: space.l, paddingTop: 18 },
  link: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
  },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    minHeight: 84,
    marginTop: 20,
    marginHorizontal: space.l,
    maxWidth: 560,
    padding: 18,
    borderRadius: radius.l,
  },
  copyWords: { flex: 1, gap: 3 },
  shelf: { paddingTop: 26 },
});
