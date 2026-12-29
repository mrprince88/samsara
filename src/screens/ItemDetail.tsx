import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, ScrollView, Share, StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { features } from '../config';
import { describeError } from '../data/http';
import {
  getFile,
  keptPage,
  MissingItemError,
  refreshDetail,
  fetchMoreBy,
  useDetail,
  useFiles,
  useMoreBy,
  useOtherForm,
} from '../data/library';
import { isAudioType, playableFiles } from '../data/mappers';
import { fetchBeginning } from '../data/openBook';
import { useOpening } from '../data/opening';
import { readAhead, streamable } from '../data/scans';
import { formatLength, partTitle } from '../data/text';
import type { BookFile, Item, ItemDetail } from '../data/types';
import { openSearch } from '../nav/actions';
import type { Nav, Route } from '../nav/types';
import { markOpened } from '../state/account';
import { setUnavailable, useBookInView } from '../state/book';
import { playFile, useCurrentTrack } from '../state/player';
import { usePrefs } from '../state/prefs';
import { readOn } from '../state/start';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { useLook } from '../theme/looks';
import { Chip, FullMessage, Icon, IconButton, Loading, Notice, Skeleton, TextButton, Txt } from '../ui/base';
import { Bars } from '../ui/Bars';
import { BookCard, bookLabel } from '../ui/book';
import { Cover } from '../ui/Cover';
import { Details, factsBeside } from '../ui/Details';
import { useDockSpace } from '../ui/dock';
import { coverPlace, openBook, PAGE_BAR, pageCorners, useInFlight } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { Hinged, openCover } from '../ui/Hinged';
import { Appear, glideTo, isStill, Press } from '../ui/motion';
import { PageActions } from '../ui/PageActions';
import { PlayButton } from '../ui/PlayButton';
import { Screen, TopBar } from '../ui/screen';
import { useReadFirst } from '../ui/voice';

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
        const file = getFile(fresh.mainFile ?? '');
        const kind = features.onlineReader ? streamable(fresh, file) : null;
        if (kind === 'scans') readAhead(fresh, keptPage(fresh.mainFile ?? '')).catch(() => {});
        if (kind === 'text') fetchBeginning(file);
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
  let body;
  if (book && (detail || loading)) {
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
          // The title moves up into the bar as it leaves the page.
          floating={scroll.interpolate({
            inputRange: [titleEnd - 110, titleEnd - 60],
            outputRange: [0, 1],
            extrapolate: 'clamp',
          })}
          title={book?.title}
          right={detail && features.sharing ? <ShareButton detail={detail} /> : null}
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
  const { wide } = useLayout();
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

  const hero = <Hero book={book} detail={detail} scroll={scroll} onTitle={onTitle} />;
  const opening = detail && !audio ? <HowItBegins detail={detail} /> : null;
  const rest = detail ? <About detail={detail} /> : <Waiting />;
  const more = detail ? <MoreBy detail={detail} /> : null;
  const list = {
    contentContainerStyle: { paddingBottom: bottom },
    data: few ? parts.slice(0, FIRST_PARTS) : parts,
    extraData: [current, longest],
    keyExtractor: (part: BookFile) => part.fileId,
    maintainVisibleContentPosition: STAY_PUT,
    renderItem: ({ item, index }: { item: BookFile; index: number }) => (
      <Part file={item} index={index} longest={longest} current={item.fileId === current} onPlay={play} />
    ),
  };
  const others = few ? (
    <TextButton title={`Show all ${parts.length} parts`} onPress={() => setAll(true)} testID="all_parts" />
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
        <View style={[styles.flex, styles.beside]}>
          <FlashList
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
    <MovingList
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
      testID="page"
    />
  );
}

/** The cover in its own light, with what there is to know beside it, and the title and author under it. */
function Hero({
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
  const insets = useSafeAreaInsets();
  const audio = isAudioType(book.mediaType);
  const place = coverPlace(wide ? 420 : width, insets, audio);
  const arriving = useInFlight(book.itemId);
  const first = useReadFirst(book.itemId);
  const names = detail?.creators ?? (book.creator ? [book.creator] : []);
  const leaving = { inputRange: [0, place.height], extrapolate: 'clamp' } as const;
  const long = book.title.length;
  const size = long > 70 ? 25 : long > 34 ? 29 : 35;
  return (
    <View style={{ paddingTop: place.y }}>
      {wide ? null : audio ? (
        <Backdrop uri={book.coverArt} height={place.y + place.height + 250} />
      ) : (
        <Glow height={place.y + place.height + 170} />
      )}
      <View style={styles.top}>
        <View style={arriving && styles.hidden}>
          <Animated.View
            style={[
              styles.standing,
              {
                opacity: scroll.interpolate({ ...leaving, outputRange: [1, 0.2] }),
                transform: [{ scale: scroll.interpolate({ ...leaving, outputRange: [1, 0.76] }) }],
              },
            ]}
          >
            <Hinged itemId={book.itemId} width={place.width} height={place.height} round={pageCorners(audio)}>
              <Cover
                uri={book.coverArt}
                width={place.width}
                height={place.height}
                mediaType={book.mediaType}
                title={book.title}
                creator={book.creator}
                round={pageCorners(audio)}
                shadow
              />
            </Hinged>
          </Animated.View>
        </View>
        {detail ? (
          <View style={styles.facts}>
            {factsBeside(detail).map(([value, name], i) => (
              <Appear key={name} delay={80 + i * 60}>
                <View accessible accessibilityLabel={`${name}: ${value}`}>
                  <Txt
                    adjustsFontSizeToFit
                    kind="title"
                    maxFontSizeMultiplier={1.3}
                    minimumFontScale={0.6}
                    numberOfLines={1}
                  >
                    {value}
                  </Txt>
                  <Txt kind="small" maxFontSizeMultiplier={1.5} tone="muted">
                    {name}
                  </Txt>
                </View>
              </Appear>
            ))}
          </View>
        ) : null}
      </View>
      <View onLayout={e => onTitle(e.nativeEvent.layout.y + e.nativeEvent.layout.height)} style={styles.titleBox}>
        <Appear delay={60}>
          <Txt
            ref={first}
            accessibilityRole="header"
            kind="display"
            style={{ fontSize: size, lineHeight: Math.round(size * 1.24) }}
            testID="item_title"
          >
            {book.title}
          </Txt>
        </Appear>
      </View>
      <Appear delay={110} style={styles.creators}>
        {names.map(name => (
          <Press
            key={name}
            accessibilityHint="Searches for more by them"
            accessibilityRole="link"
            hitSlop={2}
            onPress={() => openSearch(name, 'author', audio ? 'listen' : 'read')}
            style={styles.creator}
            testID="creator"
          >
            <Txt kind="heading" tone="accent">
              {name}
            </Txt>
          </Press>
        ))}
      </Appear>
    </View>
  );
}

/** A recording's cover, out of focus, fills the top of its page. */
function Backdrop({ uri, height }: { uri: string; height: number }) {
  const { background, dark } = useColors();
  const plain = useLook(uri) === 'plain';
  const shown = useRef(new Animated.Value(0)).current;
  if (plain) return <Glow height={height} />;
  return (
    <View pointerEvents="none" style={[styles.backdrop, { height }]}>
      <Glow height={height} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]}>
        <Image
          accessibilityIgnoresInvertColors
          blurRadius={24}
          onLoad={() => glideTo(shown, dark ? 0.5 : 0.4, isStill() ? 0 : 420)}
          resizeMode="cover"
          source={{ uri }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundImage: `linear-gradient(180deg, ${background}73 0%, ${background}99 45%, ${background}E0 76%, ${background} 100%)`,
          },
        ]}
      />
    </View>
  );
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
            onPress={() => openCover(detail.itemId, () => readOn(detail))}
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
        style={[styles.other, { backgroundColor: colors.surface, borderColor: colors.border }]}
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
  const navigation = useNavigation<Nav>();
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
        <Press
          accessibilityHint="Opens the full description and details"
          accessibilityRole="button"
          onPress={() => navigation.navigate('Description', { itemId: detail.itemId })}
          shrink={0.985}
          style={styles.block}
          testID="description"
        >
          <Txt kind="title" style={styles.heading}>
            {audio ? 'About this recording' : 'About this book'}
          </Txt>
          <Txt numberOfLines={5}>{detail.description.replace(/\n+/g, ' ')}</Txt>
          <Txt kind="heading" tone="accent" style={styles.readMore}>
            More
          </Txt>
        </Press>
      ) : (
        <View style={styles.block}>
          <Details detail={detail} />
        </View>
      )}
      {detail.subjects.length > 0 ? (
        <View style={[styles.block, styles.subjects]}>
          {detail.subjects.map(subject => (
            <Chip
              key={subject}
              title={subject}
              onPress={() => openSearch(subject, 'subject', audio ? 'listen' : 'read')}
              testID="subject"
            />
          ))}
        </View>
      ) : null}
      <View style={styles.links}>
        {features.summaries && !audio ? (
          <TextButton
            title="Read a summary"
            onPress={() => navigation.navigate('Summary', { itemId: detail.itemId })}
          />
        ) : null}
        {detail.lent ? null : (
          <TextButton
            title="All its files"
            onPress={() => navigation.navigate('Files', { itemId: detail.itemId })}
            testID="files"
          />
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
      <Press
        accessibilityRole="button"
        onPress={() => openSearch(author, 'author', audio ? 'listen' : 'read')}
        shrink={0.98}
        style={styles.more}
        testID="more_by"
      >
        <Txt kind="title" numberOfLines={2} style={styles.shrink}>
          More by {author}
        </Txt>
        <Icon name="chevron_right" size={18} color={colors.muted} />
      </Press>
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
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: 26, paddingHorizontal: space.l },
  hidden: { opacity: 0 },
  // It shrinks towards the title, not away from it.
  standing: { transformOrigin: 'bottom left' },
  facts: { flex: 1, gap: 15, paddingBottom: 2 },
  titleBox: { marginTop: 26, paddingHorizontal: space.l, maxWidth: 640 },
  creators: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.gutter,
    paddingHorizontal: space.l,
    maxWidth: 640,
  },
  creator: { minHeight: 44, justifyContent: 'center' },
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  block: { marginTop: space.l, paddingHorizontal: space.l, maxWidth: 640 },
  notice: { marginTop: space.l, marginHorizontal: space.gutter },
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
    marginHorizontal: space.gutter,
    padding: space.m,
    borderRadius: radius.l,
    borderWidth: StyleSheet.hairlineWidth,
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
