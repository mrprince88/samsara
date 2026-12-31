import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useNavigation } from '@react-navigation/native';
import React, { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, BackHandler, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Block, Book, Contents } from '../data/epub';
import { getDetail, pageOf, keepPage } from '../data/library';
import { loadBeginning, loadBook } from '../data/openBook';
import { recordingOf } from '../data/twins';
import { chapterAt, chapterName, minutesInto, minutesLeft, sayMinutes } from '../data/place';
import { formatSize } from '../data/text';
import { Device, Downloads } from '../native';
import { readAloud, useFollow, useIsAloud, useSpoken } from '../state/aloud';
import { showMessage } from '../state/messages';
import { usePlayer } from '../state/player';
import { usePrefs } from '../state/prefs';
import { aloudOf, blockHeard, listenFrom, type HeardAt } from '../state/together';
import { radius, space, useColors } from '../theme';
import { FullMessage, Icon, IconButton, Loading, Txt } from '../ui/base';
import { BlockView, Heard } from '../ui/BookBlock';
import { PLAYER_BAR } from '../ui/dock';
import { followDown } from '../ui/follow';
import { FromHere } from '../ui/FromHere';
import { MiniPlayer } from '../ui/MiniPlayer';
import { Appear, glideTo, springTo, Touch } from '../ui/motion';
import { Opening } from '../ui/Opening';
import { Sheet, SheetTitle } from '../ui/overlay';
import { PageTurner, type Turner } from '../ui/PageTurner';
import { TextOptions, TextSettingsButton, usePaper } from '../ui/reading';
import { Screen, TopBar } from '../ui/screen';
import { Slide } from '../ui/Slide';
import { useReadFirst, useScreenReader } from '../ui/voice';

type State = { status: 'loading' | 'failed' } | { status: 'ready'; dir: string; book: Book; whole: boolean };

/** "0.4 of 10 MB", once it's clear that a book is large. */
function useArrived(uri: string): string {
  const [arrived, setArrived] = useState('');
  useEffect(() => {
    const listening = Device.onArriving(({ uri: which, done, total }) => {
      if (which === uri && total >= 1e6) setArrived(`${(done / 1e6).toFixed(1)} of ${formatSize(total)}`);
    });
    return () => listening.remove();
  }, [uri]);
  return arrived;
}

/** Nothing but the page, the page with its bar, or everything. */
type Around = 'nothing' | 'bar' | 'all';

const BAR = 64;

export function EpubReader({
  fileId,
  itemId,
  heard,
  uri,
  title,
  author,
  cover,
  onOnline,
}: {
  fileId: string;
  /** What the archive calls the book it's from. */
  itemId: string;
  /** Where someone was in its recording, if they come from there. */
  heard?: HeardAt;
  /** A file on the device, or an https address to read it from. */
  uri: string;
  title: string;
  author?: string | null;
  /** Shown while the book is on its way. */
  cover?: string;
  /** Given for a book that isn't on the device, as the way out if it won't open. */
  onOnline?: () => void;
}) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The bar is there to begin with, and goes once reading does.
  const [around, setAround] = useState<Around>('bar');
  const [listing, setListing] = useState(false);
  const [start] = useState(() => pageOf(fileId) - 1);
  const [place, setPlace] = useState(Math.max(start, 0));
  const paper = usePaper();
  const reader = useScreenReader();
  const insets = useSafeAreaInsets();
  const list = useRef<FlashListRef<Block>>(null);
  const turner = useRef<Turner>(null);
  const { width, fontScale } = useWindowDimensions();
  // A screen reader goes from one paragraph to the next by itself, and pages would only be in its way.
  const sideways = usePrefs(s => s.readerWay) === 'horizontal' && !reader;
  // Whoever turns the book the other way stays where they were.
  const [way, setWay] = useState({ sideways, from: start });
  if (way.sideways !== sideways) setWay({ sideways, from: place });
  const read = useRef(new Animated.Value(0)).current;

  // Whoever comes from the recording is taken to where it was. A second time too, if they come from there again.
  const coming = useRef(heard);
  const came = useRef(heard);
  const arriveFrom = (at: HeardAt, whole: Book): number | null => {
    coming.current = undefined;
    const block = blockHeard(at, aloudOf(title, whole));
    if (block === null) showMessage("The place couldn't be found. You're on the page you left.");
    else keepPage(fileId, block + 1, whole.blocks.length);
    return block;
  };
  const latest = useRef(arriveFrom);
  useEffect(() => {
    latest.current = arriveFrom;
  });

  useEffect(() => {
    let current = true;
    let done = false;
    setState({ status: 'loading' });
    loadBeginning(fileId, uri)
      .then(beginning => {
        // Whoever was further in than this waits for their page.
        if (coming.current) return;
        if (beginning && current && !done && beginning.book.blocks.length > Math.max(start, 0) + 5) {
          setState({ status: 'ready', ...beginning, whole: false });
        }
      })
      .catch(() => {});
    loadBook(fileId, uri)
      .then(({ dir, book }) => {
        done = true;
        if (!current) return;
        const block = coming.current && book.blocks.length > 0 ? latest.current(coming.current, book) : null;
        if (block !== null) {
          setWay(old => ({ ...old, from: block }));
          setPlace(block);
        }
        setState(book.blocks.length > 0 ? { status: 'ready', dir, book, whole: true } : { status: 'failed' });
      })
      .catch(() => {
        done = true;
        if (current) setState({ status: 'failed' });
      });
    return () => {
      current = false;
    };
  }, [fileId, uri, attempt, start]);

  const ready = state.status === 'ready' ? state : null;
  const book = ready?.book;
  const sums = useMemo(() => (book ? minutesInto(book.blocks) : [0]), [book]);
  const contents = book?.contents ?? NO_CONTENTS;
  const chapter = chapterAt(contents, place);
  // Some contents list no more than a preface. Hours are left in the book then, not in the chapter.
  const ofBook = contents.length < 2 || minutesLeft(sums, contents, contents[chapter]?.index ?? 0) > LONGEST_CHAPTER;
  const left = ready?.whole ? minutesLeft(sums, ofBook ? NO_CONTENTS : contents, place) : null;
  // While it's read aloud the page goes along with the voice, until someone turns to another one.
  const led = useRef(true);
  const byHand = useRef(false);
  const goTo = (index: number) => {
    led.current = false;
    setPlace(index);
    if (sideways) return turner.current?.show(index);
    list.current?.scrollToIndex({ index, animated: false, viewOffset: reader ? 0 : -(insets.top + BAR) });
  };

  const jump = useRef(goTo);
  useEffect(() => {
    jump.current = goTo;
  });
  const recording = recordingOf(itemId);
  const isAloud = useIsAloud(fileId);
  const isPlayed = usePlayer(s => recording !== undefined && s.queue.tracks[s.index]?.itemId === recording);
  const listening = isAloud || isPlayed;
  const spoken = useSpoken(fileId);
  const { height } = useWindowDimensions();
  useFollow(fileId, isAloud && ready?.whole ? aloudOf(title, ready.book).words : undefined, (block, part) => {
    if (byHand.current) return;
    led.current = sideways
      ? turner.current?.follow(block, part, led.current) ?? true
      : followDown(list.current, block, part, led.current, { top: reader ? 0 : insets.top + BAR, height });
  });
  useEffect(() => {
    if (!heard || !ready?.whole || came.current === heard) return;
    came.current = heard;
    const block = latest.current(heard, ready.book);
    if (block !== null) jump.current(block);
  }, [heard, ready]);

  const listen = async () => {
    if (!ready) return;
    const text = aloudOf(title, ready.book);
    if (recording) {
      try {
        if (await listenFrom(recording, text, place)) return setAround('nothing');
      } catch {
        showMessage("The recording can't be reached, so your phone reads it.");
      }
    }
    led.current = true;
    const source = { key: fileId, kind: 'book' as const, itemId, blocks: ready.book.blocks.length };
    const language = getDetail(itemId)?.language;
    readAloud({ source, title, author: author ?? '', cover: cover ?? '', language, text }, place);
    setAround('nothing');
  };

  const open = around === 'all';
  useEffect(() => {
    if (!open) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setAround('nothing');
      return true;
    });
    return () => back.remove();
  }, [open]);

  /** The first block on the screen, and the last. */
  const arrive = (first: number, last: number) => {
    setPlace(first);
    byHand.current = false;
    if (!ready?.whole) return;
    // The voice is further on than the top of the page.
    keepPage(fileId, (spoken >= first && spoken <= last ? spoken : first) + 1, ready.book.blocks.length);
    glideTo(read, (last + 1) / ready.book.blocks.length, 500);
  };

  const controls = ready ? (
    <>
      {ready.whole ? (
        <FromHere
          raised
          plays
          icon="audio"
          title="Listen from here"
          text={recording ? chapterName(contents[chapter]?.title ?? title) : 'Read to you by your phone’s own voice'}
          onPress={listen}
          testID="listen_from_here"
        />
      ) : null}
      {ready.whole ? (
        <Chapters
          contents={contents}
          blocks={ready.book.blocks.length}
          at={chapter}
          place={place}
          left={left ?? 0}
          onGo={goTo}
        />
      ) : null}
      <TextOptions ways={!reader} />
    </>
  ) : null;

  const long = contents.length > LONG_CONTENTS;
  const rowOf = (entry: Contents, i: number) => (
    <ContentsRow
      entry={entry}
      here={i === chapter}
      onPress={() => {
        setListing(false);
        setAround('nothing');
        goTo(entry.index);
      }}
    />
  );

  // For a screen reader the bar stands above the page and the foot below it, as things are read in that order.
  const bar = (
    <Bar
      shown={around !== 'nothing' || reader}
      title={title}
      author={author}
      onContents={contents.length > 1 ? () => setListing(true) : undefined}
      onText={reader ? () => setAround('all') : undefined}
    />
  );

  return (
    <Screen>
      <View style={[styles.flex, { backgroundColor: paper.color }]}>
        {ready ? null : <TopBar title={title} />}
        {state.status === 'loading' ? cover ? <OnItsWay uri={uri} cover={cover} title={title} /> : <Loading /> : null}
        {state.status === 'failed' && onOnline ? (
          <FullMessage
            icon="book"
            title="The book won't load"
            text="Check your connection, or read it on archive.org instead."
            action="Try again"
            onAction={() => setAttempt(n => n + 1)}
            second="Open archive.org"
            onSecond={onOnline}
          />
        ) : null}
        {state.status === 'failed' && !onOnline ? (
          <FullMessage
            icon="files"
            title="This book can't be opened"
            text="The file may be damaged. Delete it and download it again."
            action="Delete download"
            onAction={() => Downloads.remove(fileId)}
          />
        ) : null}
        {ready ? (
          <>
            {reader ? bar : null}
            {sideways ? (
              <PageTurner
                ref={turner}
                book={ready.book}
                // Room for the line at the foot, or for the bar of what's playing.
                bottom={Math.max(insets.bottom, space.s) + Math.max(PLAYER_BAR + 4, 28 + 18 * Math.min(fontScale, 1.4))}
                dir={ready.dir}
                margin={marginOf(width)}
                onPlace={arrive}
                onPress={() => setAround(open ? 'nothing' : 'all')}
                onTurn={() => {
                  led.current = false;
                  setAround('nothing');
                }}
                resting={open}
                spoken={spoken}
                start={Math.min(way.from, ready.book.blocks.length - 1)}
                top={insets.top + BAR - space.s}
                whole={ready.whole}
              />
            ) : (
              <Pages
                book={ready.book}
                dir={ready.dir}
                whole={ready.whole}
                list={list}
                onDrag={() => {
                  led.current = false;
                  byHand.current = true;
                  setAround('nothing');
                }}
                spoken={spoken}
                onPress={() => setAround(open ? 'nothing' : 'all')}
                onPlace={arrive}
                start={Math.min(way.from, ready.book.blocks.length - 1)}
              />
            )}
            {reader ? null : (
              <View
                pointerEvents="none"
                style={[
                  styles.clock,
                  {
                    height: insets.top + 14,
                    backgroundImage: `linear-gradient(180deg, ${paper.color} 0%, ${paper.color} 70%, ${paper.color}00 100%)`,
                  },
                ]}
              />
            )}
            {reader ? null : bar}
            {listening ? <Playing shown={!open || reader} clear={sideways} /> : null}
            <Foot
              shown={(!open || reader) && !listening}
              clear={sideways}
              read={read}
              left={
                left === null
                  ? 'The rest is on its way'
                  : `${sayMinutes(left)} left in this ${ofBook ? 'book' : 'chapter'}`
              }
              chapter={contents[chapter]?.title}
            />
            {/* A screen reader keeps to what's in front of it, so for one this is a sheet like any other. */}
            {reader ? null : <Panel shown={open}>{controls}</Panel>}
          </>
        ) : null}
      </View>
      {reader ? (
        <Sheet visible={open} onClose={() => setAround('nothing')}>
          <SheetTitle>Text and place</SheetTitle>
          {controls}
        </Sheet>
      ) : null}
      <Sheet visible={listing} onClose={() => setListing(false)} tall={long}>
        <SheetTitle>Contents</SheetTitle>
        {long ? (
          <FlashList
            contentContainerStyle={{ paddingBottom: insets.bottom + space.l }}
            data={contents}
            initialScrollIndex={Math.max(0, chapter - 3)}
            keyExtractor={(_, i) => String(i)}
            renderItem={({ item, index }) => rowOf(item, index)}
          />
        ) : (
          contents.map((entry, i) => (
            <Appear key={i} delay={Math.min(i, 12) * 28} rise={14}>
              {rowOf(entry, i)}
            </Appear>
          ))
        )}
      </Sheet>
    </Screen>
  );
}

const NO_CONTENTS: Contents[] = [];

/** Apart from the rest, so that only this is drawn again as a book arrives. */
function OnItsWay({ uri, cover, title }: { uri: string; cover: string; title: string }) {
  return <Opening uri={cover} title={title} arrived={useArrived(uri)} />;
}
/** More chapters than this fill the sheet, and only those in sight are drawn. */
const LONG_CONTENTS = 30;
/** In minutes. */
const LONGEST_CHAPTER = 150;

function ContentsRow({ entry, here, onPress }: { entry: Contents; here: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Touch
      accessibilityRole="button"
      accessibilityState={{ selected: here }}
      android_ripple={{ color: colors.border }}
      onPress={onPress}
      style={styles.contentsRow}
      testID="epub_chapter"
    >
      <Txt style={[styles.flex, here && styles.strong]} tone={here ? 'accent' : 'text'}>
        {chapterName(entry.title)}
      </Txt>
      {here ? <Icon name="book" size={18} color={colors.accent} /> : null}
    </Touch>
  );
}

/** Slides away while someone's reading. */
function useAway(shown: boolean) {
  const away = useRef(new Animated.Value(shown ? 0 : 1)).current;
  useEffect(() => {
    if (shown) springTo(away, 0, 2, 16);
    else glideTo(away, 1, 200);
  }, [away, shown]);
  return away;
}

function Bar({
  shown,
  title,
  author,
  onContents,
  onText,
}: {
  shown: boolean;
  title: string;
  author?: string | null;
  onContents?: () => void;
  onText?: () => void;
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { color } = usePaper();
  const away = useAway(shown);
  const reader = useScreenReader();
  const first = useReadFirst(title);
  const height = insets.top + BAR;
  return (
    <Animated.View
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      pointerEvents={shown ? 'box-none' : 'none'}
      style={[
        styles.bar,
        !reader && styles.over,
        {
          paddingTop: insets.top,
          backgroundImage: `linear-gradient(180deg, ${color} 0%, ${color} 84%, ${color}00 100%)`,
          opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, -height] }) }],
        },
      ]}
    >
      <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
      <View accessible accessibilityRole="header" ref={first} style={styles.names}>
        <Txt kind="item" maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.centered}>
          {title}
        </Txt>
        {author ? (
          <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.centered} tone="muted">
            {author}
          </Txt>
        ) : null}
      </View>
      {onText ? <TextSettingsButton onPress={onText} /> : null}
      {onContents ? (
        <IconButton name="list" label="Contents" filled onPress={onContents} testID="epub_contents" />
      ) : onText ? null : (
        <View style={styles.noButton} />
      )}
    </Animated.View>
  );
}

/** How far in you are, in one line at the foot of the page. */
function Foot({
  shown,
  clear,
  read,
  left,
  chapter,
}: {
  shown: boolean;
  /** Nothing lies under it that it would have to be told apart from. */
  clear: boolean;
  read: Animated.Value;
  left: string;
  chapter?: string;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { width } = useWindowDimensions();
  const { color } = usePaper();
  const away = useAway(shown);
  const reader = useScreenReader();
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        reader ? styles.footBelow : styles.foot,
        {
          paddingHorizontal: marginOf(width),
          paddingBottom: Math.max(insets.bottom, space.s) + 4,
          backgroundImage: clear ? undefined : `linear-gradient(180deg, ${color}00 0%, ${color} 46%, ${color} 100%)`,
          opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        },
      ]}
    >
      <View style={[styles.line, { backgroundColor: colors.border }]}>
        <Animated.View
          style={[styles.line, styles.lineRead, { backgroundColor: colors.accent, transform: [{ scaleX: read }] }]}
        />
      </View>
      <View style={styles.footWords}>
        <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} tone="muted" testID="time_left">
          {left}
        </Txt>
        <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.footChapter} tone="muted">
          {chapter ? chapterName(chapter) : ''}
        </Txt>
      </View>
    </Animated.View>
  );
}

/** The bar of what's playing, in the place of the line at the foot. */
function Playing({ shown, clear }: { shown: boolean; clear: boolean }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { color } = usePaper();
  const away = useAway(shown);
  const reader = useScreenReader();
  return (
    <Animated.View
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      pointerEvents={shown ? 'box-none' : 'none'}
      style={[
        reader ? styles.footBelow : styles.foot,
        {
          paddingHorizontal: Math.max(0, (width - 640) / 2),
          paddingBottom: Math.max(insets.bottom, space.s),
          backgroundImage: clear ? undefined : `linear-gradient(180deg, ${color}00 0%, ${color} 60%, ${color} 100%)`,
          opacity: away.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
        },
      ]}
    >
      <MiniPlayer />
    </Animated.View>
  );
}

function Panel({ shown, children }: { shown: boolean; children: ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const away = useAway(shown);
  // Not there until it's first asked for.
  const [wanted, setWanted] = useState(shown);
  if (shown && !wanted) setWanted(true);
  if (!wanted) return null;
  return (
    <Animated.View
      pointerEvents={shown ? 'auto' : 'none'}
      style={[
        styles.panel,
        {
          backgroundColor: colors.surface,
          maxHeight: height * 0.66,
          transform: [{ translateY: away.interpolate({ inputRange: [0, 1], outputRange: [0, height * 0.66 + 40] }) }],
        },
      ]}
      testID="reader_panel"
    >
      <ScrollView contentContainerStyle={[styles.panelBody, { paddingBottom: Math.max(insets.bottom, space.m) + 18 }]}>
        {children}
      </ScrollView>
    </Animated.View>
  );
}

/** As many ticks as can still be told apart. */
const MOST_TICKS = 61;

/** The whole book as a ruler, with a tick for each chapter. One without chapters is measured in hundredths. */
function Chapters({
  contents,
  blocks,
  at,
  place,
  left,
  onGo,
}: {
  contents: readonly Contents[];
  blocks: number;
  at: number;
  /** The first paragraph on the screen. */
  place: number;
  left: number;
  onGo: (block: number) => void;
}) {
  const colors = useColors();
  const chapters = contents.length > 1;
  const count = chapters ? contents.length : 101;
  const now = chapters ? Math.max(at, 0) : Math.round((place / Math.max(1, blocks - 1)) * 100);
  const [aim, setAim] = useState<number | null>(null);
  const shown = aim ?? now;
  const name = (i: number) => (chapters ? chapterName(contents[i].title) : `${i}%`);
  const ticks = Math.min(count, MOST_TICKS);
  return (
    <View>
      <View style={styles.chapterWords}>
        <Txt kind="heading" numberOfLines={1} style={styles.flex} testID="chapter_name">
          {name(shown)}
        </Txt>
        <Txt kind="label" tone="muted">
          {aim === null ? `${sayMinutes(left)} left` : chapters ? `${aim + 1} of ${count}` : ''}
        </Txt>
      </View>
      <Slide
        at={now}
        count={count}
        edge={2}
        label={chapters ? 'Chapter' : 'Place in the book'}
        onDone={i => {
          setAim(null);
          if (i !== now) onGo(chapters ? contents[i].index : Math.round((i / 100) * (blocks - 1)));
        }}
        onMove={setAim}
        style={styles.ruler}
        testID="chapter_ruler"
        words={name(now)}
      >
        {step => {
          const apart = (step * (count - 1)) / (ticks - 1);
          return (
            <>
              {Array.from({ length: ticks }, (_, i) => (
                <View
                  key={i}
                  style={[
                    styles.tick,
                    i % 10 === 0 && styles.tenth,
                    { left: 1 + i * apart, backgroundColor: colors.outline },
                  ]}
                />
              ))}
              <Needle x={shown * step} />
            </>
          );
        }}
      </Slide>
    </View>
  );
}

function Needle({ x }: { x: number }) {
  const { primary } = useColors();
  const at = useRef(new Animated.Value(x)).current;
  useEffect(() => springTo(at, x, 2, 22), [at, x]);
  return <Animated.View style={[styles.needle, { backgroundColor: primary, transform: [{ translateX: at }] }]} />;
}

/** Lines stay a comfortable length on a tablet. */
const marginOf = (width: number) => Math.max(space.l, (width - 640) / 2);

function Pages({
  book,
  dir,
  list,
  whole,
  start,
  spoken,
  onPlace,
  onPress,
  onDrag,
}: {
  book: Book;
  dir: string;
  /** False while the rest is on its way. */
  whole: boolean;
  list: React.RefObject<FlashListRef<Block> | null>;
  start: number;
  /** The paragraph that's being read aloud, or -1. */
  spoken: number;
  /** The first paragraph on the screen, and the last. */
  onPlace: (first: number, last: number) => void;
  onPress: () => void;
  onDrag: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = usePrefs(s => s.readerStep);
  const font = usePrefs(s => s.readerFont);
  const paper = usePaper();
  const reader = useScreenReader();
  const margin = marginOf(width);
  const top = reader ? space.m : insets.top + BAR;
  // Saved once movement stops, however it began: a fling, a slow drag or a jump from the contents.
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  const settled = () => {
    const pages = list.current;
    const shown = pages?.computeVisibleIndices();
    if (!pages || !shown || shown.startIndex < 0) return;
    // What's still under the bar has been read.
    const line = pages.getAbsoluteLastScrollOffset() - pages.getFirstItemOffset() + top + 1;
    let first = shown.startIndex;
    while (first < shown.endIndex) {
      const box = pages.getLayout(first);
      if (!box || box.y + box.height > line) break;
      first++;
    }
    onPlace(first, shown.endIndex);
  };
  const latest = useRef(settled);
  useEffect(() => {
    latest.current = settled;
  });
  const wait = () => {
    clearTimeout(settle.current);
    settle.current = setTimeout(() => latest.current(), 250);
  };
  return (
    <FlashList
      ref={list}
      contentContainerStyle={{
        paddingHorizontal: margin,
        paddingTop: top,
        paddingBottom: reader ? space.l : insets.bottom + 96,
      }}
      data={book.blocks}
      extraData={`${size}${font}${reader}${paper.name}${spoken}`}
      getItemType={block => block.type}
      initialScrollIndex={start > 0 ? start : undefined}
      initialScrollIndexParams={{ viewOffset: -top }}
      keyExtractor={(_, i) => String(i)}
      ListFooterComponent={whole ? null : <Loading />}
      onScrollBeginDrag={onDrag}
      onScroll={wait}
      onScrollEndDrag={wait}
      renderItem={({ item, index }: ListRenderItemInfo<Block>) => {
        const block = (
          <Heard index={index} spoken={spoken}>
            <BlockView block={item} dir={dir} width={width - margin * 2} />
          </Heard>
        );
        // A screen reader would offer "double-tap to activate" on every paragraph. The bar has a button for it.
        if (reader) return <View>{block}</View>;
        return (
          <Touch accessible={false} onPress={onPress}>
            {block}
          </Touch>
        );
      }}
      showsVerticalScrollIndicator={false}
      testID="epub_pages"
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '700' },
  centered: { textAlign: 'center' },
  over: { position: 'absolute', left: 0, right: 0, top: 0 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.s,
    paddingBottom: space.m,
  },
  // Keeps the time readable over a page that moves under it.
  clock: { position: 'absolute', left: 0, right: 0, top: 0 },
  names: { flex: 1, minHeight: 48, justifyContent: 'center' },
  noButton: { width: 48 },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 44 },
  footBelow: { paddingTop: space.s },
  footWords: { flexDirection: 'row', gap: space.m, marginTop: 9 },
  footChapter: { flex: 1, textAlign: 'right' },
  line: { height: 3, borderRadius: 2 },
  lineRead: { transformOrigin: 'left' },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    boxShadow: '0px -14px 50px #00000073',
  },
  panelBody: {
    paddingHorizontal: space.l,
    paddingTop: 26,
    gap: space.m,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  chapterWords: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  ruler: { height: 48, justifyContent: 'center', marginTop: 2 },
  tick: { position: 'absolute', width: 2, height: 9, borderRadius: 1 },
  tenth: { height: 16 },
  needle: { position: 'absolute', left: -1, width: 6, height: 28, borderRadius: 3 },
  contentsRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: space.s,
  },
});
