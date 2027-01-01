import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Share, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KIND, librariesFor, lightOf, lineFor, opensAt, pictureFor, scoredBy } from '../data/entryLook';
import { itemsById } from '../data/library';
import { useBeside, useCopies, useEntry, type EntryLink, type Placed } from '../data/lists';
import { plainWords } from '../data/text';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { useFlown } from '../state/flight';
import { lookForCopy } from '../state/lists';
import { useHasNuvio } from '../state/nuvio';
import { standCover } from '../state/opening';
import { playNow, readOn } from '../state/start';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { FullMessage, Icon, IconButton, Txt } from '../ui/base';
import { Choice } from '../ui/Choice';
import { useDockSpace, usePane } from '../ui/dock';
import { CuratedBadge } from '../ui/Curated';
import { EntryCover, EntryShelf, openLink, Score } from '../ui/entry';
import { showList } from '../ui/ListWall';
import { EntryActions, itemOf } from '../ui/EntryActions';
import { ENTRY_ROUND, entryFlown, entryKey, entryPlace, openBook } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { Press } from '../ui/motion';
import type { Box } from '../ui/place';
import { Sheet, SheetTitle } from '../ui/overlay';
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
  const cover = useRef<ViewInstance>(null);
  const picture = pictureFor(entry);
  const { read = null, listen = null } = useCopies(entry.id) ?? {};
  useEffect(() => (read ? standCover(read, cover, picture) : undefined), [picture, read]);
  const { title, creator, year, pages, episodes, actors, kind, list, links } = entry;
  const look = KIND[kind];
  const place = entryPlace(entry, pane, insets);
  const { width } = place;
  const { isComing } = useFlown(entryKey(entry.id), cover, entryFlown(entry));
  const open = read
    ? () => readOn(itemOf(read, entry, 'texts'))
    : listen
    ? () => playNow(itemOf(listen, entry, 'audio'))
    : null;
  const long = title.length;
  const size = long > 70 ? 25 : long > 34 ? 29 : 35;
  const isWatched = look.sign === 'watch';
  const about = (isWatched ? [year, entry.section] : [lineFor(entry)]).filter(Boolean).join(' · ');
  const facts = [
    pages ? plural(pages, 'page') : null,
    episodes ? plural(episodes, 'episode') : null,
    isWatched || !creator ? null : year,
  ].filter(Boolean);
  // The main button has one of them already.
  const main = opensAt(entry, useHasNuvio());
  const others = links.filter(({ url }) => url !== main);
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
        <View onLayout={e => setEnd(e.nativeEvent.layout.height)} style={[styles.head, { paddingTop: place.y }]}>
          <View style={isComing && styles.coming}>
            <Press
              accessibilityLabel={open ? (read ? 'Cover. Read' : 'Cover. Listen') : undefined}
              accessibilityRole={open ? 'button' : undefined}
              accessible={open !== null}
              disabled={!open}
              onPress={open ?? undefined}
              shrink={0.98}
              style={styles.cover}
              testID="cover"
            >
              <EntryCover box={cover} entry={entry} width={width} round={ENTRY_ROUND} shadow />
            </Press>
          </View>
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
          <View style={styles.what}>
            {about ? <Txt tone="muted">{about}</Txt> : null}
            <CuratedBadge />
          </View>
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
        {look.sign === 'book' ? <Copy entry={entry} cover={cover} /> : null}
        {others.length > 0 ? (
          <View style={styles.links}>
            {others.map(link => (
              <LinkChip key={link.url} link={link} title={title} />
            ))}
          </View>
        ) : null}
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
          onAll={card => showList(list, entry.section, card)}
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

/** Only its letters and numbers, as no two catalogues have the same dots and dashes. */
const bare = (title: string) => plainWords(title).replace(/[^\p{L}\p{N}]/gu, '');

/** Whether the archive has the book, to read or to hear, and the way to that copy. */
function Copy({ entry, cover }: { entry: Placed; cover: Box }) {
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
    : ['Find a copy', 'Not free here. Try a library.'];
  const canFind = !id && !unknown && !failed;
  /** What its page begins with until more is known of it. */
  const known = { title: entry.title, creator: entry.creator, coverArt: pictureFor(entry) };
  const [finding, setFinding] = useState(false);
  const close = () => setFinding(false);
  const press = () => {
    if (canFind) setFinding(true);
    else if (id) openBook(item ?? { ...known, itemId: id, mediaType: read ? 'texts' : 'audio' }, cover);
  };
  const leads = canFind || id !== null;
  return (
    <>
      <Press
        accessibilityLabel={`${words[0]}. ${words[1]}`}
        accessibilityRole={leads ? 'button' : 'text'}
        disabled={!leads}
        onPress={press}
        shrink={0.98}
        style={[styles.copy, { backgroundColor: colors.surface }]}
        testID={canFind ? 'find_copy' : 'entry_copy'}
      >
        <Icon
          name={canFind ? 'search' : listen && !read ? 'audio' : 'book'}
          size={24}
          color={leads ? colors.accent : colors.muted}
        />
        <View style={styles.copyWords}>
          <Txt kind="heading">{words[0]}</Txt>
          <Txt kind="label" numberOfLines={2} tone="muted">
            {words[1]}
          </Txt>
        </View>
        {leads ? <Icon name="chevron_right" size={18} color={colors.muted} /> : null}
      </Press>
      {canFind ? (
        <Sheet visible={finding} onClose={close}>
          <SheetTitle style={styles.findTitle}>Find a copy</SheetTitle>
          {librariesFor(entry).map(({ name, note, url }) => (
            <Choice
              key={name}
              title={name}
              note={note}
              onPress={() => {
                close();
                openLink(url);
              }}
              testID={`find_${name}`}
            />
          ))}
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: space.l },
  coming: { opacity: 0 },
  cover: { alignSelf: 'flex-start' },
  title: { marginTop: 22 },
  about: { paddingHorizontal: space.l, paddingTop: 6, gap: 8 },
  what: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 6 },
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
  findTitle: { marginBottom: space.s },
  shelf: { paddingTop: 26 },
});
