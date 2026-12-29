import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { coversOf } from '../data/chosen';
import { clearPastSearches, forgetSearch, useIsLoved, usePastSearches, type Edition } from '../data/library';
import { shelvesOf } from '../data/shelves';
import { formatLength, headline } from '../data/text';
import type { Item, Side } from '../data/types';
import type { Nav, Route } from '../nav/types';
import { setLoved } from '../state/account';
import { setFrontBook } from '../state/book';
import { useHomeSections } from '../state/home';
import { clearSearch, runSearch, turnSearch, useSearch, type LookIn } from '../state/search';
import { readOn } from '../state/start';
import { radius, space, useColors, useLayout } from '../theme';
import { Button, Chip, FullMessage, Icon, IconButton, Segmented, Skeleton, Txt } from '../ui/base';
import { bookLabel } from '../ui/book';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { openBook } from '../ui/flight';
import { Appear, Arrive, Burst, Press } from '../ui/motion';
import { PlayButton } from '../ui/PlayButton';
import { Screen, useClockShade } from '../ui/screen';
import { SearchField } from '../ui/SearchField';

const LOOK_IN: readonly { by: LookIn; title: string }[] = [
  { by: 'any', title: 'Any match' },
  { by: 'author', title: 'Author' },
  { by: 'title', title: 'Title' },
  { by: 'subject', title: 'Subject' },
];

const HOUR = 3600;
const LASTING = [
  { title: 'Any length', from: 0, to: Infinity },
  { title: 'Under 2 h', from: 1, to: 2 * HOUR },
  { title: '2–8 h', from: 2 * HOUR, to: 8 * HOUR },
  { title: '8–15 h', from: 8 * HOUR, to: 15 * HOUR },
  { title: 'Over 15 h', from: 15 * HOUR, to: Infinity },
] as const;

export function SearchScreen() {
  const navigation = useNavigation<Nav>();
  const params = useRoute<Route<'Search'>>().params;
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const side = useSearch(s => s.side);
  const results = useSearch(s => s.status !== 'idle');
  // Once shown, the subjects stay under what's found, and are where they were left on the way back.
  const [begun, setBegun] = useState(!results);
  if (!results && !begun) setBegun(true);

  // A book's page asked for an author or a subject. From another tab, the way back leads there.
  const asked = params?.at;
  const search = useSearch(s => s.search);
  const [visit, setVisit] = useState(-1);
  const visiting = visit === search;
  useEffect(() => {
    if (!asked || !params?.for) return;
    runSearch(params.for, params.by ?? 'any', params.side);
    setVisit(params.away ? useSearch.getState().search : -1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);
  // Leaving for another tab ends the visit. Opening a book found here doesn't.
  useEffect(() => {
    const tab = navigation.getParent();
    return tab?.addListener('blur', () => {
      const { routes, index = 0 } = tab.getState();
      if (routes[index].name !== 'SearchTab') setVisit(-1);
    });
  }, [navigation]);

  const back = useCallback(() => {
    if (visiting && navigation.canGoBack()) navigation.goBack();
    else clearSearch();
  }, [navigation, visiting]);
  useFocusEffect(
    useCallback(() => {
      if (!results || visiting) return;
      const pressed = BackHandler.addEventListener('hardwareBackPress', () => {
        clearSearch();
        return true;
      });
      return () => pressed.remove();
    }, [results, visiting]),
  );

  const close = () => navigation.navigate('Tabs', { screen: side === 'read' ? 'ReadTab' : 'ListenTab' });
  const top = (
    <View style={{ paddingTop: insets.top + space.s }}>
      {wide ? (
        <View style={styles.wideTop}>
          <View style={styles.wideSides}>
            <Segmented
              label="What to search"
              options={[
                { value: 'read', title: 'Read' },
                { value: 'listen', title: 'Listen' },
              ]}
              value={side}
              onChange={turnSearch}
            />
          </View>
          <SearchField style={styles.flex} />
        </View>
      ) : null}
      {/* Beside the tabs of a wide screen there's nothing to close. */}
      {wide ? null : <IconButton name="close" label="Close search" filled onPress={close} testID="search_close" />}
    </View>
  );
  return (
    <Screen glow={440}>
      <View style={styles.flex}>
        {begun ? (
          <View
            importantForAccessibility={results ? 'no-hide-descendants' : 'auto'}
            pointerEvents={results ? 'none' : 'auto'}
            style={[styles.flex, results && styles.under]}
          >
            <Start side={side} close={top} />
          </View>
        ) : null}
        {results ? (
          <View style={StyleSheet.absoluteFill}>
            <Results side={side} close={top} back={back} />
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

/** The words at the top of the page, with the way out beside them. */
function Top({ close, flush, children }: { close: React.ReactElement; flush?: boolean; children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  return (
    <View>
      <View style={wide ? null : styles.close}>{close}</View>
      <View style={[styles.words, { paddingTop: wide ? space.m : insets.top + (flush ? space.s : space.gutter) }]}>
        {children}
      </View>
    </View>
  );
}

/* ---- Before anything is typed ---- */

function Start({ side, close }: { side: Side; close: React.ReactElement }) {
  const colors = useColors();
  const bottom = useDockSpace();
  const recents = usePastSearches();
  const { shade, onScroll } = useClockShade(side);
  const lists = useHomeSections();
  const { subjects } = useMemo(() => shelvesOf(lists, side), [lists, side]);
  const covers = useMemo(() => coversOf(subjects, side), [subjects, side]);
  // A subject with nothing to show on this side comes after those that have.
  const rows = subjects
    .map((name, i) => ({ name, covers: covers[i] ?? [] }))
    .sort((a, b) => Number(b.covers.length > 0) - Number(a.covers.length > 0));
  return (
    <>
      <FlashList
        onScroll={onScroll}
        key={side}
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        keyboardShouldPersistTaps="handled"
        keyExtractor={row => row.name}
        ListHeaderComponent={
          <>
            <Top close={close}>
              <Txt accessibilityRole="header" kind="page" style={styles.question}>
                {side === 'read' ? 'What would you like to read?' : 'What would you like to hear?'}
              </Txt>
            </Top>
            {recents.length > 0 ? (
              <ScrollView
                contentContainerStyle={styles.chips}
                horizontal
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
              >
                {recents.map(({ term, filters }) => (
                  <Press
                    key={term}
                    accessibilityActions={[{ name: 'delete', label: 'Forget' }]}
                    accessibilityHint="Hold to forget it"
                    accessibilityLabel={`${term}, searched before`}
                    accessibilityRole="button"
                    hitSlop={4}
                    onAccessibilityAction={() => forgetSearch(term)}
                    onLongPress={() => forgetSearch(term)}
                    onPress={() => runSearch(term, filters.length === 1 ? filters[0] : 'any')}
                    style={[styles.recent, { backgroundColor: colors.raised }]}
                    testID="past_search"
                  >
                    <Icon name="clock" size={17} color={colors.muted} />
                    <Txt kind="label" numberOfLines={1} style={styles.recentTerm}>
                      {term}
                    </Txt>
                  </Press>
                ))}
                <Chip title="Clear all" onPress={clearPastSearches} testID="forget_searches" />
              </ScrollView>
            ) : null}
          </>
        }
        renderItem={({ item: row, index }) => <Subject name={row.name} side={side} covers={row.covers} place={index} />}
        showsVerticalScrollIndicator={false}
        testID="subjects"
      />
      {shade}
    </>
  );
}

const FAN = [
  { right: 82, top: 3, turn: '-6deg' },
  { right: 42, top: 2, turn: '2deg' },
  { right: 4, top: 5, turn: '9deg' },
] as const;

/** A subject to wander into, with a few of its books fanned out beside it. */
const Subject = memo(function Subject({
  name,
  side,
  covers,
  place,
}: {
  name: string;
  side: Side;
  covers: Item[];
  place: number;
}) {
  const colors = useColors();
  const height = side === 'read' ? 84 : 60;
  return (
    <Press
      accessibilityLabel={headline(name)}
      accessibilityRole="button"
      onPress={() => runSearch(headline(name), 'subject')}
      shrink={0.98}
      style={[styles.subject, { borderColor: colors.border }]}
      testID="subject_row"
    >
      <Txt kind="title" numberOfLines={2} style={styles.flex}>
        {headline(name)}
      </Txt>
      <View style={[styles.fan, { height: height + 6 }]}>
        {covers.map((item, i) => (
          <Appear
            key={item.itemId}
            delay={Math.min(place, 6) * 40 + i * 60}
            style={[styles.fanned, { right: FAN[i].right, top: FAN[i].top }]}
          >
            <View style={{ transform: [{ rotate: FAN[i].turn }] }}>
              <Cover
                uri={item.coverArt}
                width={60}
                height={height}
                mediaType={item.mediaType}
                round={side === 'read' ? 6 : radius.m}
              />
            </View>
          </Appear>
        ))}
      </View>
    </Press>
  );
});

/* ---- What was found ---- */

type Row =
  | { type: 'first' | 'book'; key: string; book: Edition; place: number }
  | { type: 'edition'; key: string; item: Item };

const NONE: Edition[] = [];

function Results({ side, close, back }: { side: Side; close: React.ReactElement; back: () => void }) {
  const bottom = useDockSpace();
  const { term, by, status, found, search } = useSearch();
  const [lasting, setLasting] = useState(0);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const mine = found[side];
  // The buttons come with the first books. They stay when one of them is what started the next search.
  const [answered, setAnswered] = useState('');
  if (mine && answered !== term) setAnswered(term);
  const { from, to } = LASTING[side === 'listen' ? lasting : 0];
  const all = mine?.books ?? NONE;
  const books = from > 0 ? all.filter(({ item }) => item.seconds && item.seconds >= from && item.seconds < to) : all;

  // What was found first lights the page.
  const front = books[0]?.item;
  useFocusEffect(
    useCallback(() => {
      if (front) setFrontBook({ key: front.itemId, picture: front.coverArt });
    }, [front]),
  );

  const rows = books.flatMap((book, place): Row[] => [
    { type: place === 0 ? 'first' : 'book', key: book.item.itemId, book, place },
    ...(opened.has(book.item.itemId)
      ? book.others.map((item): Row => ({ type: 'edition', key: item.itemId, item }))
      : []),
  ]);
  const open = useCallback(
    (key: string) =>
      setOpened(before => {
        const next = new Set(before);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [],
  );
  const longest = Math.min(24 * HOUR, Math.max(...books.map(({ item }) => item.seconds ?? 0), HOUR));
  const other: Side = side === 'read' ? 'listen' : 'read';
  const name = nameOf(term, all);
  const { shade, onScroll } = useClockShade(`${side}${search}`);

  return (
    <>
      <FlashList
        onScroll={onScroll}
        // A new search is a new list, which starts at its top.
        key={`${side}${search}`}
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        extraData={[opened, longest]}
        getItemType={row => row.type}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={row => row.key}
        ListHeaderComponent={
          <>
            <Top close={close} flush>
              <View style={styles.found}>
                <IconButton name="back" label="Back" filled onPress={back} testID="search_back" />
                <Txt accessibilityRole="header" kind="page" numberOfLines={2} style={styles.term}>
                  {name}
                </Txt>
              </View>
              <Arrive here={!!mine} style={styles.counts}>
                <Txt kind="label" tone="muted" style={styles.count}>
                  {mine ? countWords(mine.total, side) : ''}
                </Txt>
                {mine && found[other] ? <TurnTo side={other} total={found[other].total} /> : null}
              </Arrive>
            </Top>
            <Arrive here={answered === term}>
              <ScrollView
                contentContainerStyle={styles.chips}
                horizontal
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
              >
                {side === 'read'
                  ? LOOK_IN.map(option => (
                      <Chip
                        key={option.by}
                        title={option.title}
                        selected={by === option.by}
                        onPress={() => runSearch(term, option.by)}
                        testID={`filter_${option.by}`}
                      />
                    ))
                  : LASTING.map((option, i) => (
                      <Chip
                        key={option.title}
                        title={option.title}
                        selected={lasting === i}
                        onPress={() => setLasting(i)}
                        testID={`lasting_${i}`}
                      />
                    ))}
              </ScrollView>
            </Arrive>
          </>
        }
        ListEmptyComponent={
          status === 'loading' || !mine ? (
            <Looking side={side} />
          ) : (
            <FullMessage
              icon="search"
              title={side === 'read' ? 'No books found' : 'No audiobooks found'}
              text={
                all.length > 0
                  ? 'None of them are that long. Try another length.'
                  : by === 'any'
                  ? 'Try fewer words, or another spelling.'
                  : 'Try “Any match” instead.'
              }
              action={found[other]?.total ? `See ${countWords(found[other].total, other)}` : undefined}
              onAction={() => turnSearch(other)}
            />
          )
        }
        renderItem={({ item: row }) => {
          if (row.type === 'edition') return <EditionRow item={row.item} />;
          const { book, place } = row;
          const props = { book, open: opened.has(row.key), onOpen: open, author: name };
          const body =
            row.type === 'first' ? (
              side === 'read' ? (
                <FirstBook {...props} />
              ) : (
                <FirstRecording {...props} />
              )
            ) : side === 'read' ? (
              <BookFound {...props} />
            ) : (
              <RecordingFound {...props} longest={longest} />
            );
          // They fade in where their outlines were, without moving.
          return place < FIRST_FEW ? (
            <Appear delay={place * 45} rise={0}>
              {body}
            </Appear>
          ) : (
            body
          );
        }}
        showsVerticalScrollIndicator={false}
        testID="search_results"
      />
      {shade}
    </>
  );
}

/** As many results as fit on a phone. They show one after another; the rest are simply there. */
const FIRST_FEW = 7;

const plural = (count: number, one: string) => `${count.toLocaleString('en')} ${one}${count === 1 ? '' : 's'}`;
const countWords = (total: number, side: Side) => plural(total, side === 'read' ? 'book' : 'audiobook');

/** An author's name as the archive writes it, if that's what was typed; otherwise what was typed. */
function nameOf(term: string, books: readonly Edition[]): string {
  const typed = term.toLowerCase();
  const author = books.map(({ item }) => item.creator).find(creator => creator?.toLowerCase() === typed);
  return author ?? headline(term);
}

function TurnTo({ side, total }: { side: Side; total: number }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={`See ${countWords(total, side)}`}
      accessibilityRole="button"
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => turnSearch(side)}
      style={styles.turnTo}
      testID="turn_search"
    >
      <Icon name={side === 'read' ? 'book' : 'audio'} size={18} color={colors.accent} />
      <Txt kind="label" tone="accent" style={styles.strong}>
        {countWords(total, side)}
      </Txt>
      <Icon name="chevron_right" size={15} color={colors.accent} />
    </Press>
  );
}

interface FoundProps {
  book: Edition;
  /** Its other editions are shown below it. */
  open: boolean;
  onOpen: (key: string) => void;
  /** Whose books these are, when that's what was looked for. It needn't be said again in every row. */
  author: string;
}

/** A second name beside the one that was looked for is seldom more than a cataloguer's note. */
const sameAuthor = (creator: string | null, author: string) =>
  !!creator && creator.toLowerCase().includes(author.toLowerCase());

const aboutBook = (item: Item, author: string) =>
  [sameAuthor(item.creator, author) ? null : item.creator, item.year, item.pages ? `${item.pages} pages` : null]
    .filter(Boolean)
    .join(' · ');

function More({ book, open, onOpen, what }: FoundProps & { what: string }) {
  const count = book.others.length;
  if (count === 0) return null;
  return (
    <Press
      accessibilityLabel={`${plural(count, `more ${what}`)} of ${book.item.title}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      hitSlop={{ top: 9, bottom: 9 }}
      onPress={() => onOpen(book.item.itemId)}
      style={styles.more}
      testID="more_editions"
    >
      <Txt kind="label" tone="accent" style={styles.strong}>
        {open ? 'Show fewer' : plural(count, `more ${what}`)}
      </Txt>
    </Press>
  );
}

/** How wide the cover of the best match is. */
const bestCover = (width: number) => Math.round(Math.min(width * 0.345, 180));

/** The best match, large, and ready to be read. */
function FirstBook(props: FoundProps) {
  const { item } = props.book;
  const cover = useRef<ViewInstance>(null);
  const { width, wide } = useLayout();
  const across = bestCover(width);
  return (
    <View style={[styles.first, wide && styles.firstWide]}>
      <Press
        accessibilityLabel={bookLabel(item)}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        testID="search_result"
      >
        <Cover
          box={cover}
          uri={item.coverArt}
          width={across}
          height={Math.round(across * 1.46)}
          mediaType={item.mediaType}
          title={item.title}
          creator={item.creator}
          round={9}
          shadow
        />
      </Press>
      <View style={styles.firstWords}>
        <Txt kind="title" numberOfLines={3}>
          {item.title}
        </Txt>
        <Txt kind="label" tone="muted" numberOfLines={2}>
          {aboutBook(item, props.author)}
        </Txt>
        <More {...props} what="edition" />
        <View style={styles.firstActions}>
          <Button icon="book" title="Read" onPress={() => readOn(item)} style={styles.read} testID="first_read" />
          <Heart item={item} />
        </View>
      </View>
    </View>
  );
}

function FirstRecording(props: FoundProps) {
  const { item } = props.book;
  const colors = useColors();
  const cover = useRef<ViewInstance>(null);
  return (
    <View style={[styles.firstCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Press
        accessibilityLabel={bookLabel(item)}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        testID="search_result"
      >
        <Cover
          box={cover}
          uri={item.coverArt}
          width={128}
          height={128}
          mediaType="audio"
          title={item.title}
          creator={item.creator}
          round={20}
        />
      </Press>
      <View style={styles.cardWords}>
        <Txt kind="title" numberOfLines={2}>
          {item.title}
        </Txt>
        <Txt kind="label" tone="muted" numberOfLines={1}>
          {[item.creator === props.author ? null : item.creator, item.seconds ? formatLength(item.seconds) : null]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
        <View style={styles.cardActions}>
          <View style={styles.flex}>
            <More {...props} what="reading" />
          </View>
          <PlayButton item={item} size={48} testID="first_play" />
        </View>
      </View>
    </View>
  );
}

const BookFound = memo(function BookFound(props: FoundProps) {
  const { item } = props.book;
  const cover = useRef<ViewInstance>(null);
  return (
    <Press
      accessibilityLabel={`${bookLabel(item)}${item.year ? `, ${item.year}` : ''}`}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={styles.row}
      testID="search_result"
    >
      <Cover box={cover} uri={item.coverArt} width={62} height={91} mediaType={item.mediaType} round={6} />
      <View style={styles.lines}>
        <Txt kind="item" numberOfLines={2}>
          {item.title}
        </Txt>
        <Txt kind="label" tone="muted" numberOfLines={1}>
          {aboutBook(item, props.author)}
        </Txt>
        <More {...props} what="edition" />
      </View>
      <Heart item={item} />
    </Press>
  );
});

const RecordingFound = memo(function RecordingFound({ longest, ...props }: FoundProps & { longest: number }) {
  const { item } = props.book;
  const colors = useColors();
  const cover = useRef<ViewInstance>(null);
  const length = item.seconds ? formatLength(item.seconds) : null;
  return (
    <Press
      accessibilityLabel={[bookLabel(item), length].filter(Boolean).join(', ')}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={styles.row}
      testID="search_result"
    >
      <Cover box={cover} uri={item.coverArt} width={64} height={64} mediaType="audio" round={radius.m} />
      <View style={styles.lines}>
        <Txt kind="item" numberOfLines={2}>
          {item.title}
        </Txt>
        {item.creator && item.creator !== props.author ? (
          <Txt kind="label" tone="muted" numberOfLines={1}>
            {item.creator}
          </Txt>
        ) : null}
        {item.seconds && length ? (
          <View style={styles.length}>
            <View
              style={[
                styles.lengthBar,
                {
                  backgroundColor: colors.accent,
                  width: Math.max(5, (Math.min(item.seconds, longest) / longest) * 104),
                },
              ]}
            />
            <Txt kind="small" tone="muted">
              {length}
            </Txt>
          </View>
        ) : null}
        <More {...props} what="reading" />
      </View>
      <PlayButton item={item} size={48} quiet testID="row_play" />
    </Press>
  );
});

/** Another edition or recording of the book above it. */
function EditionRow({ item }: { item: Item }) {
  const cover = useRef<ViewInstance>(null);
  const audio = item.mediaType === 'audio';
  return (
    <Press
      accessibilityLabel={[bookLabel(item), item.year, item.seconds ? formatLength(item.seconds) : null]
        .filter(Boolean)
        .join(', ')}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={[styles.row, styles.edition]}
      testID="edition"
    >
      <Cover
        box={cover}
        uri={item.coverArt}
        width={44}
        height={audio ? 44 : 64}
        mediaType={item.mediaType}
        round={audio ? 10 : 5}
      />
      <View style={styles.lines}>
        <Txt kind="item" numberOfLines={2}>
          {item.title}
        </Txt>
        <Txt kind="small" tone="muted" numberOfLines={1}>
          {audio ? (item.seconds ? formatLength(item.seconds) : item.creator) : aboutBook(item, item.creator ?? '')}
        </Txt>
      </View>
      {audio ? <PlayButton item={item} size={48} quiet testID="row_play" /> : <Heart item={item} />}
    </Press>
  );
}

function Heart({ item }: { item: Item }) {
  const colors = useColors();
  const loved = useIsLoved(item.itemId);
  return (
    <IconButton
      name={loved ? 'heart_filled' : 'heart'}
      label={loved ? `Remove ${item.title} from favourites` : `Add ${item.title} to favourites`}
      color={loved ? colors.accent : colors.muted}
      onPress={() => setLoved(item, !loved)}
      selected={loved}
      testID="row_heart"
    >
      <Burst on={loved} colors={[colors.primary, colors.accent]} reach={26} />
    </IconButton>
  );
}

/** The shape of the books on their way: a large one, then rows as high as they'll be. */
function Looking({ side }: { side: Side }) {
  const colors = useColors();
  const { width, wide } = useLayout();
  const read = side === 'read';
  const across = bestCover(width);
  const lines = (
    <>
      <Skeleton style={styles.lookingTitle} />
      <Skeleton style={styles.lookingAuthor} />
    </>
  );
  return (
    <View accessibilityLabel="Searching" accessible>
      {read ? (
        <View style={[styles.first, wide && styles.firstWide]}>
          <Skeleton style={{ width: across, height: Math.round(across * 1.46), borderRadius: 9 }} />
          <View style={[styles.lookingLines, styles.lookingFirst]}>
            {lines}
            <Skeleton style={styles.lookingButton} />
          </View>
        </View>
      ) : (
        <View style={[styles.firstCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Skeleton style={styles.lookingSquare} />
          <View style={[styles.lookingLines, styles.lookingCard]}>{lines}</View>
        </View>
      )}
      {[1, 2, 3, 4].map(i => (
        <View key={i} style={[styles.row, read ? null : styles.lookingRow]}>
          <Skeleton style={read ? styles.lookingBook : styles.lookingRecording} />
          <View style={styles.lookingLines}>{lines}</View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '600' },
  close: { position: 'absolute', right: space.m, top: 0, zIndex: 1 },
  wideTop: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, maxWidth: 760 },
  wideSides: { width: 240 },
  words: { paddingHorizontal: space.l },
  question: { marginRight: 60 },
  chips: { gap: space.s, paddingHorizontal: space.l, paddingVertical: space.gutter },
  recent: {
    minHeight: 40,
    maxWidth: 240,
    paddingLeft: space.m,
    paddingRight: 15,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  recentTerm: { flexShrink: 1, fontWeight: '500' },
  subject: {
    marginHorizontal: space.l,
    minHeight: 108,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s,
  },
  fan: { width: 150 },
  fanned: { position: 'absolute' },
  under: { opacity: 0 },
  /** The arrow is level with the cross. */
  found: { flexDirection: 'row', gap: space.s, marginLeft: space.m - space.l },
  term: { flex: 1, marginRight: 52, paddingTop: space.s },
  counts: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.m, marginTop: 4 },
  /** As high as the way to the other side, which comes later. */
  count: { flexGrow: 1, minHeight: 36, textAlignVertical: 'center' },
  turnTo: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  first: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 20,
    paddingHorizontal: space.l,
    paddingTop: space.xs,
    paddingBottom: space.l,
  },
  firstWide: { maxWidth: 620 },
  firstWords: { flex: 1, gap: 5 },
  firstActions: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.s },
  read: { minHeight: 48, paddingHorizontal: 20 },
  firstCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    padding: 13,
    marginHorizontal: space.gutter,
    marginBottom: space.m,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 560,
  },
  /** Room for a title of two lines, so that the card is as high before the title is known. */
  cardWords: { flex: 1, minHeight: 138, gap: 4, justifyContent: 'center' },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
    paddingLeft: space.l,
    paddingRight: space.gutter,
    paddingVertical: 8,
  },
  lines: { flex: 1, gap: 4 },
  more: { alignSelf: 'flex-start', minHeight: 30, justifyContent: 'center' },
  length: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 3 },
  lengthBar: { height: 5, borderRadius: 3 },
  edition: { paddingLeft: 44 },
  lookingBook: { width: 62, height: 91, borderRadius: 6 },
  lookingRecording: { width: 64, height: 64, borderRadius: radius.m },
  lookingRow: { minHeight: 118 },
  lookingSquare: { width: 128, height: 128, borderRadius: 20 },
  lookingLines: { flex: 1, gap: 10 },
  lookingFirst: { justifyContent: 'flex-end' },
  lookingCard: { minHeight: 138, justifyContent: 'center' },
  lookingButton: { height: 48, width: 116, borderRadius: radius.pill, marginTop: space.s },
  lookingTitle: { height: 18, width: '80%', borderRadius: 6 },
  lookingAuthor: { height: 14, width: '45%', borderRadius: 6 },
});
