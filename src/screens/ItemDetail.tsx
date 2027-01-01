import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, Share, StyleSheet, View, type ViewInstance } from 'react-native';
import { features } from '../config';
import { describeError } from '../data/http';
import { detailOfIssue, partOf } from '../data/issues';
import {
  getFile,
  getOnlineCopy,
  issueToRead,
  keptPage,
  MissingItemError,
  refreshDetail,
  fetchMoreBy,
  useDetail,
  useFiles,
  useIssuesRead,
  useIssueToRead,
  useMoreBy,
  useOtherForm,
} from '../data/library';
import { isAudioType, playableFiles, sideOf } from '../data/mappers';
import { fetchBeginning } from '../data/openBook';
import { showOf } from '../data/ours';
import { useOpening } from '../data/opening';
import { readAhead, streamable } from '../data/scans';
import { formatLength, partTitle } from '../data/text';
import type { BookFile, Issue, Item, ItemDetail } from '../data/types';
import type { Nav, Route } from '../nav/types';
import { markOpened } from '../state/account';
import { setUnavailable, useBookInView } from '../state/book';
import { playFile, useCurrentTrack } from '../state/player';
import { usePrefs } from '../state/prefs';
import { readIssue, readOn } from '../state/start';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { Chip, FullMessage, Icon, IconButton, Loading, Notice, Skeleton, TextButton, Txt } from '../ui/base';
import { Bars } from '../ui/Bars';
import { BookCard, bookLabel } from '../ui/book';
import { growAbout, growFiles, growSummary } from '../ui/bookPages';
import { Cover } from '../ui/Cover';
import { Details, factsBeside, PARTS } from '../ui/Details';
import { useDockSpace } from '../ui/dock';
import { openBook, PAGE_BAR } from '../ui/flight';
import { growSearchFrom } from '../ui/FoundHead';
import { Hero } from '../ui/Hero';
import { ACROSS, inRows, IssueRow, IssuesWaiting } from '../ui/Issues';
import { Appear, Press } from '../ui/motion';
import { PageActions } from '../ui/PageActions';
import { Opener, Out } from '../ui/Opener';
import { PlayButton } from '../ui/PlayButton';
import { Screen, TopBar } from '../ui/screen';
import { ShowBody } from './Show';

/** Always refreshed, but whatever is stored shows first. */
function useFreshDetail(itemId: string) {
  const detail = useDetail(itemId);
  const [state, setState] = useState<{ loading: boolean; error: unknown }>({
    loading: true,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({ loading: true, error: null });
    refreshDetail(itemId, controller.signal)
      .then(fresh => {
        setState({ loading: false, error: null });
        // Of a series of comics it's one issue that opens.
        const book = fresh.inside ? detailOfIssue(fresh, issueToRead(fresh).issue) : fresh;
        const file = getFile(book.mainFile ?? '');
        const kind = features.onlineReader ? streamable(book, file) : null;
        if (kind === 'scans') readAhead(book, keptPage(book.mainFile ?? '')).catch(() => {});
        if (kind === 'text' && file) fetchBeginning(getOnlineCopy(file));
        // Other books by the author are a bonus; their absence isn't worth a message.
        if (fresh.creator) return fetchMoreBy(fresh.creators[0], controller.signal).catch(() => {});
      })
      .catch(error => {
        if (!controller.signal.aborted) setState({ loading: false, error });
      });
    return () => controller.abort();
  }, [itemId, attempt]);
  return { detail, ...state, retry: () => setAttempt(n => n + 1) };
}

/** A list that can move other things as it scrolls. */
const MovingList = Animated.createAnimatedComponent(FlashList) as unknown as typeof FlashList;

/** What arrives late mustn't push the page along when it does. */
const STAY_PUT = { disabled: true };

export function ItemDetailScreen() {
  const { itemId, known } = useRoute<Route<'ItemDetail'>>().params;
  const { detail, loading, error, retry } = useFreshDetail(itemId);
  const book = detail ?? known;
  useBookInView(itemId, book?.coverArt);
  const { wide } = useLayout();
  const scroll = useRef(new Animated.Value(0)).current;
  const [titleEnd, setTitleEnd] = useState(420);
  const nothing = !loading && !detail;
  useEffect(() => {
    setUnavailable(itemId, nothing);
    return () => setUnavailable(itemId, false);
  }, [itemId, nothing]);
  const show = showOf(itemId);
  let body;
  if (show) {
    body = <ShowBody show={show} scroll={scroll} onTitle={setTitleEnd} />;
  } else if (book && (detail || loading)) {
    body = <Body book={book} detail={detail} scroll={scroll} onTitle={setTitleEnd} />;
  } else if (loading) {
    body = <Loading />;
  } else if (error instanceof MissingItemError) {
    body = <FullMessage icon="book" title="This book isn't there" text="It may have been removed from the archive." />;
  } else {
    body = (
      <FullMessage
        icon="book"
        title="This book won't load"
        text={describeError(error)}
        action="Try again"
        onAction={retry}
      />
    );
  }
  return (
    <CoverTheme itemId={itemId} cover={book?.coverArt}>
      <Screen glow={wide ? 640 : undefined}>
        {body}
        <TopBar
          scroll={scroll}
          // The title moves up into the bar as it leaves the page.
          floating={scroll.interpolate({
            inputRange: [titleEnd - 110, titleEnd - 60],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          })}
          title={book?.title}
          right={detail && features.sharing && !show?.gathered ? <ShareButton detail={detail} /> : null}
        />
      </Screen>
    </CoverTheme>
  );
}

function ShareButton({ detail }: { detail: ItemDetail }) {
  const navigation = useNavigation<Nav>();
  const url = `https://archive.org/details/${detail.itemId}`;
  return (
    <IconButton
      name="share"
      label="Share. Hold to open its page on archive.org"
      filled
      onPress={() => Share.share({ message: `${detail.title}\n${url}` })}
      onLongPress={() => navigation.navigate('Web', { url, title: detail.title })}
      testID="share"
    />
  );
}

/** How many parts of a recording show before the rest are asked for. */
const FIRST_PARTS = 8;
const NONE: BookFile[] = [];
const NO_ISSUES: Issue[] = [];

function Body({
  book,
  detail,
  scroll,
  onTitle,
}: {
  book: Item;
  detail: ItemDetail | null;
  scroll: Animated.Value;
  onTitle: (end: number) => void;
}) {
  const { width, wide } = useLayout();
  const bottom = useDockSpace();
  const audio = isAudioType(book.mediaType);
  const follow = Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true });

  const files = useFiles(book.itemId);
  const parts = useMemo(() => (audio ? playableFiles(files) : NONE), [audio, files]);
  const longest = Math.max(...parts.map(part => part.seconds), 1);
  const [all, setAll] = useState(false);
  const few = parts.length > FIRST_PARTS + 3 && !all;
  const playing = useCurrentTrack();
  const current = playing?.itemId === book.itemId ? playing.id : null;
  const play = useCallback(
    (file: BookFile) => {
      playFile(file, files);
      markOpened(detail ?? book);
    },
    [book, detail, files],
  );

  const hero = (
    <Hero book={book} facts={detail && factsBeside(detail)} scroll={scroll} onTitle={onTitle}>
      <Creators book={book} detail={detail} />
    </Hero>
  );
  const series = (detail ?? book).issues !== undefined;
  const rows = useMemo(() => inRows(detail?.inside ?? NO_ISSUES), [detail]);
  const read = useIssuesRead(book.itemId);
  const next = useIssueToRead(detail);
  const [room, setRoom] = useState(width);
  const openIssue = useCallback((issue: Issue) => readIssue(detail ?? book, issue), [book, detail]);
  // A comic begins with a picture. What a computer read off its first pages is seldom a sentence.
  const opening = series ? (
    <View>
      <Txt accessibilityRole="header" kind="title" style={styles.issues}>
        {PARTS[partOf(detail ?? book)]}
      </Txt>
      {rows.length > 0 ? null : <IssuesWaiting width={room} />}
    </View>
  ) : detail && !audio && !detail.comic ? (
    <HowItBegins detail={detail} />
  ) : null;
  const rest = detail ? <About detail={detail} /> : <Waiting />;
  const more = detail ? <MoreBy detail={detail} /> : null;
  // The issues stand in the same list as the parts of a recording, so that nothing is drawn anew when it turns out that
  // what has been opened is a series.
  const list = {
    contentContainerStyle: { paddingBottom: bottom },
    data: series ? rows : few ? parts.slice(0, FIRST_PARTS) : parts,
    extraData: [current, longest, read, next, room],
    keyExtractor: (entry: BookFile | Issue[]) => (Array.isArray(entry) ? entry[0] : entry).fileId,
    maintainVisibleContentPosition: STAY_PUT,
    renderItem: ({ item, index }: { item: BookFile | Issue[]; index: number }) =>
      Array.isArray(item) ? (
        <IssueRow
          detail={detail!}
          issues={item}
          first={index * ACROSS}
          width={room}
          read={read}
          current={next?.begun ? next.issue.fileId : null}
          onOpen={openIssue}
        />
      ) : (
        <Part file={item} index={index} longest={longest} current={item.fileId === current} onPlay={play} />
      ),
  };
  const others = few ? (
    <View style={styles.allParts}>
      <TextButton title={`Show all ${parts.length} parts`} onPress={() => setAll(true)} testID="all_parts" />
    </View>
  ) : null;

  if (wide) {
    return (
      <View style={styles.panes}>
        <Animated.ScrollView
          contentContainerStyle={{ paddingBottom: bottom }}
          onScroll={follow}
          scrollEventThrottle={16}
          style={styles.flex}
        >
          {hero}
          <PageActions item={detail ?? book} style={styles.inPage} />
          {rest}
        </Animated.ScrollView>
        <View onLayout={e => setRoom(e.nativeEvent.layout.width)} style={[styles.flex, styles.beside]}>
          <FlashList<BookFile | Issue[]>
            showsVerticalScrollIndicator={false}
            {...list}
            ListHeaderComponent={opening}
            ListFooterComponent={
              <>
                {others}
                {more}
              </>
            }
          />
        </View>
      </View>
    );
  }
  return (
    <MovingList<BookFile | Issue[]>
      {...list}
      ListHeaderComponent={
        <>
          {hero}
          {opening}
        </>
      }
      ListFooterComponent={
        <>
          {others}
          {rest}
          {more}
        </>
      }
      onScroll={follow}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
      testID="page"
    />
  );
}

/** Everyone who made it, each a way to more by them. */
function Creators({ book, detail }: { book: Item; detail: ItemDetail | null }) {
  const names = detail?.creators ?? (book.creator ? [book.creator] : []);
  return names.map(name => (
    <Opener
      key={name}
      accessibilityHint="Searches for more by them"
      accessibilityRole="link"
      hitSlop={2}
      inside={styles.creator}
      onOpen={card => growSearchFrom(name, 'author', sideOf(book.mediaType), card)}
      shrink={0.96}
      testID="creator"
    >
      <Txt kind="heading" tone="accent">
        {name}
      </Txt>
    </Opener>
  ));
}

/** The first lines of the book, fading into the rest of it. */
function HowItBegins({ detail }: { detail: ItemDetail }) {
  const { background } = useColors();
  const { wide } = useLayout();
  const words = useOpening(detail);
  if (words === null) return null;
  return (
    <View style={styles.block}>
      <Txt accessibilityRole="header" kind="label" tone="muted">
        How it begins
      </Txt>
      {words === undefined ? (
        <View accessibilityLabel="Loading" accessible style={styles.lines}>
          {[1, 0.94, 1, 0.97, 0.6].map((part, i) => (
            <Skeleton key={i} style={[styles.line, { width: `${part * 100}%` }]} />
          ))}
        </View>
      ) : (
        <Appear>
          <Press
            accessibilityHint="Opens the book"
            accessibilityRole="button"
            onPress={() => readOn(detail)}
            shrink={0.985}
            testID="opening"
          >
            <Txt numberOfLines={wide ? 14 : 7} style={styles.opening}>
              {words}
            </Txt>
            {/* Beside the cover its light is still behind the words, and there's room for more of them. */}
            {wide ? null : (
              <View
                pointerEvents="none"
                style={[
                  styles.fade,
                  { backgroundImage: `linear-gradient(180deg, ${background}00 0%, ${background}F0 100%)` },
                ]}
              />
            )}
          </Press>
        </Appear>
      )}
    </View>
  );
}

/** One part of a recording. How long it is can be seen before it's read. */
const Part = memo(function Part({
  file,
  index,
  longest,
  current,
  onPlay,
}: {
  file: BookFile;
  index: number;
  longest: number;
  current: boolean;
  onPlay: (file: BookFile) => void;
}) {
  const colors = useColors();
  const name = partTitle(file.title, file.itemTitle);
  const length = file.seconds > 0 ? minutes(file.seconds) : '';
  const row = (
    <Press
      accessibilityLabel={[`${current ? 'Now on, part' : 'Part'} ${index + 1}`, name, length]
        .filter(Boolean)
        .join(', ')}
      accessibilityRole="button"
      onPress={() => onPlay(file)}
      shrink={0.98}
      style={styles.part}
      testID="part"
    >
      <View style={styles.partNumber}>
        {current ? (
          <Bars color={colors.accent} />
        ) : (
          <Txt kind="label" maxFontSizeMultiplier={1.3} tone="muted">
            {index + 1}
          </Txt>
        )}
      </View>
      <View style={styles.partName}>
        <Txt kind="heading" numberOfLines={2} tone={current ? 'accent' : 'text'}>
          {name}
        </Txt>
        {file.seconds > 0 ? (
          <View
            style={[
              styles.partLength,
              {
                width: `${Math.max(2, (file.seconds / longest) * 100)}%`,
                backgroundColor: current ? colors.accent : colors.raised,
              },
            ]}
          />
        ) : null}
      </View>
      <Txt kind="label" tone="muted" style={styles.partMinutes}>
        {length}
      </Txt>
    </Press>
  );
  return index < FIRST_PARTS ? <Appear delay={140 + index * 45}>{row}</Appear> : row;
});

const minutes = (seconds: number) =>
  seconds < 3600 ? `${Math.max(1, Math.round(seconds / 60))} min` : formatLength(seconds);

/** The shape of what's coming, so the page doesn't rearrange itself when it does. */
function Waiting() {
  return (
    <View accessibilityLabel="Loading" accessible style={[styles.block, styles.lines]}>
      {[0.3, 1, 0.94, 1, 0.6].map((part, i) => (
        <Skeleton key={i} style={[styles.line, { width: `${part * 100}%` }]} />
      ))}
    </View>
  );
}

/** The same book, to listen to instead of read, or the other way round. */
function OtherForm({ detail }: { detail: ItemDetail }) {
  const colors = useColors();
  const cover = useRef<ViewInstance>(null);
  const other = useOtherForm(detail);
  if (!other) return null;
  const toHear = isAudioType(other.mediaType);
  return (
    <Appear>
      <Press
        accessibilityLabel={`${toHear ? 'Rather listen?' : 'Rather read?'} ${bookLabel(other)}`}
        accessibilityRole="button"
        onPress={() => openBook(other, cover)}
        shrink={0.98}
        style={[styles.other, { backgroundColor: colors.surface }]}
        testID="other_form"
      >
        <Cover
          box={cover}
          uri={other.coverArt}
          width={toHear ? 54 : 44}
          height={toHear ? 54 : 64}
          mediaType={other.mediaType}
          round={toHear ? radius.m : 5}
        />
        <View style={styles.otherWords}>
          <Txt kind="heading">{toHear ? 'Rather listen?' : 'Rather read?'}</Txt>
          <Txt kind="label" numberOfLines={1} tone="muted">
            {toHear && other.seconds ? `Audiobook, ${formatLength(other.seconds)}` : other.title}
          </Txt>
        </View>
        {toHear ? (
          <PlayButton item={other} size={48} quiet testID="other_play" />
        ) : (
          <Icon name="chevron_right" size={18} color={colors.muted} />
        )}
      </Press>
    </Appear>
  );
}

function About({ detail }: { detail: ItemDetail }) {
  const audio = isAudioType(detail.mediaType);
  return (
    <View>
      {detail.lent ? (
        <Notice
          icon="book"
          style={styles.notice}
          text="This book is lent out by the Internet Archive. Borrow it with a free archive.org account in the page that opens."
        />
      ) : null}
      <OtherForm detail={detail} />
      {detail.description ? (
        <Opener
          accessibilityHint="Opens the full description and details"
          inside={styles.about}
          onOpen={card => growAbout(detail, card)}
          style={styles.aboutPlace}
          testID="description"
        >
          <Txt kind="title" style={styles.heading}>
            {audio ? 'About this recording' : detail.comic ? 'About this comic' : 'About this book'}
          </Txt>
          <Txt numberOfLines={5}>{detail.description.replace(/\n+/g, ' ')}</Txt>
          <Txt kind="heading" tone="accent" style={styles.readMore}>
            More
          </Txt>
        </Opener>
      ) : (
        <View style={styles.block}>
          <Details detail={detail} />
        </View>
      )}
      {detail.subjects.length > 0 ? (
        <View style={[styles.block, styles.subjects]}>
          {detail.subjects.map(subject => (
            <Out key={subject} onOpen={card => growSearchFrom(subject, 'subject', audio ? 'listen' : 'read', card)}>
              {open => <Chip title={subject} onPress={open} testID="subject" />}
            </Out>
          ))}
        </View>
      ) : null}
      <View style={styles.links}>
        {features.summaries && !audio ? (
          <Out onOpen={card => growSummary(detail, card)}>
            {open => <TextButton title="Read a summary" onPress={open} />}
          </Out>
        ) : null}
        {detail.lent ? null : (
          <Out onOpen={card => growFiles(detail, card)}>
            {open => <TextButton title="All its files" onPress={open} testID="files" />}
          </Out>
        )}
      </View>
    </View>
  );
}

/** More of the author's books on a book's page, and more of their recordings on a recording's. */
function MoreBy({ detail }: { detail: ItemDetail }) {
  const colors = useColors();
  const hideAdult = usePrefs(s => s.hideAdult);
  const author = detail.creators[0] ?? null;
  const audio = isAudioType(detail.mediaType);
  const items = useMoreBy(author, detail.itemId, hideAdult)
    .filter(item => isAudioType(item.mediaType) === audio)
    .slice(0, 16);
  if (!author || items.length === 0) return null;
  return (
    <View>
      <Opener
        inside={styles.more}
        onOpen={card => growSearchFrom(author, 'author', audio ? 'listen' : 'read', card)}
        testID="more_by"
      >
        <Txt kind="title" numberOfLines={2} style={styles.shrink}>
          More by {author}
        </Txt>
        <Icon name="chevron_right" size={18} color={colors.muted} />
      </Opener>
      <ScrollView contentContainerStyle={styles.shelf} horizontal showsHorizontalScrollIndicator={false}>
        {items.map(item => (
          <BookCard key={item.itemId} item={item} width={audio ? 128 : 116} square={audio} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  panes: { flex: 1, flexDirection: 'row' },
  beside: { paddingTop: PAGE_BAR + space.l },
  inPage: { paddingHorizontal: space.l, paddingTop: space.gutter, maxWidth: 460 },
  creator: { minHeight: 44, justifyContent: 'center' },
  issues: { marginTop: space.l, marginBottom: space.gutter, paddingHorizontal: space.l },
  block: { marginTop: space.l, paddingHorizontal: space.l, maxWidth: 640 },
  aboutPlace: { marginTop: space.l },
  about: { paddingHorizontal: space.l, maxWidth: 640 },
  // The words in a button begin a little way into it.
  allParts: { flexDirection: 'row', marginTop: space.xs, paddingHorizontal: space.m },
  notice: { marginTop: space.l, marginHorizontal: space.l },
  lines: { gap: 14, paddingTop: space.m },
  line: { height: 14, borderRadius: 7 },
  opening: { fontSize: 17, lineHeight: 27, marginTop: space.s },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 },
  part: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  partNumber: { width: 26, alignItems: 'flex-start' },
  partName: { flex: 1, gap: 9 },
  partLength: { height: 5, borderRadius: 3 },
  partMinutes: { minWidth: 58, textAlign: 'right' },
  other: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
    marginTop: space.l,
    marginHorizontal: space.l,
    padding: space.m,
    borderRadius: radius.l,
    maxWidth: 560,
  },
  otherWords: { flex: 1, gap: 2 },
  heading: { marginBottom: space.s },
  readMore: { marginTop: space.s },
  subjects: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.s,
    marginTop: space.gutter,
    paddingHorizontal: space.m,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 48,
    paddingHorizontal: space.l,
    marginTop: space.m,
  },
  shelf: { gap: space.m, paddingHorizontal: space.l, paddingTop: space.s },
});
