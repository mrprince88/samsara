import { useFocusEffect, useIsFocused, useNavigation, useRoute } from '@react-navigation/native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Share, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  articleAfter,
  asksReaders,
  earlyText,
  BEGUN,
  FINISHED,
  isFilm,
  keepAsking,
  keepEarly,
  keepPart,
  keepText,
  keptText,
  partRead,
  peopleIn,
  sayWhen,
  siteOf,
  sourceOf,
  textOf,
  useArticle,
  type Article,
  type ArticleText,
} from '../data/articles';
import type { Block } from '../data/epub';
import { bookByOneOf, otherForm } from '../data/library';
import { minutesInto, minutesLeft, sayMinutes } from '../data/place';
import { formatLength, shortTitle } from '../data/text';
import type { Item } from '../data/types';
import { openItem } from '../nav/actions';
import type { Route } from '../nav/types';
import { useToday } from '../state/articles';
import { useBookInView } from '../state/book';
import { usePrefs } from '../state/prefs';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { ArticleActions, openNext, openWebsite, setBarsAway, useBarsAway, useReading } from '../ui/ArticleActions';
import { Button, FullMessage, Icon, Skeleton, Txt } from '../ui/base';
import { BlockView } from '../ui/BookBlock';
import { cardTitleSize } from '../ui/cardTitle';
import { Cover } from '../ui/Cover';
import { useDockSpace, usePane } from '../ui/dock';
import { Appear, glideTo, Press } from '../ui/motion';
import { PageReader, type Outcome } from '../ui/PageReader';
import { PlayButton } from '../ui/PlayButton';
import { TextSettings, usePaper, useReadingType } from '../ui/reading';
import { ArticlePicture, Sign } from '../ui/SubjectArt';
import { SystemBars } from '../ui/SystemBars';
import { useReadFirst, useScreenReader } from '../ui/voice';

export function ArticleScreen() {
  const { id } = useRoute<Route<'Article'>>().params;
  const article = useArticle(id);
  const { dark } = usePaper();
  const cover = article ? subjectLook(article.subject).cover : null;
  const key = article ? `subject/${article.subject}` : 'article';
  useBookInView(key, cover);
  return (
    // What stands on the paper has to be seen on it, whatever the rest of the app is like.
    <CoverTheme itemId={key} cover={cover} dark={dark}>
      {article ? <Page key={id} article={article} /> : <Gone />}
    </CoverTheme>
  );
}

function Gone() {
  const navigation = useNavigation();
  const colors = useColors();
  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <FullMessage
        icon="article"
        title="This article isn’t here any more"
        action="Back"
        onAction={() => navigation.goBack()}
      />
    </View>
  );
}

/**
 * `waiting` for its text, `text` for one that's here, `website` for one that only its website shows, and `failed` when
 * nothing came.
 */
type Status = 'waiting' | 'text' | 'website' | 'failed';

/** The text of an article: the one the phone has kept, or else the one its website gives everyone. */
function useText(article: Article) {
  const { id } = article;
  const [kept] = useState(() => keptText(id));
  const [before] = useState(() => (kept === undefined ? earlyText(id) : null));
  const [text, setText] = useState<ArticleText | null>(kept ?? before);
  const [status, setStatus] = useState<Status>(
    text ? 'text' : kept === null || isFilm(article) ? 'website' : 'waiting',
  );
  // The page stays open behind the text until it's certain that everyone gets it.
  const [asking, setAsking] = useState(status === 'waiting' || before ? 1 : 0);
  // Someone who has begun to read shouldn't have it taken away: where that's likely, the text waits until it's certain.
  const [unsure] = useState(() => asksReaders(article.link));
  const got = useRef(before);
  const show = () => {
    setText(got.current);
    setStatus('text');
  };
  const onOutcome = (outcome: Outcome) => {
    switch (outcome.type) {
      case 'text':
        // What's being read already stays as it is.
        if (got.current) return;
        got.current = textOf(outcome.html, outcome.author, article.title);
        if (unsure) return;
        keepEarly(id, got.current);
        return show();
      case 'settled':
        if (got.current) {
          keepText(id, got.current);
          keepEarly(id, null);
          keepAsking(article.link, false);
          if (unsure) show();
        }
        return setAsking(0);
      case 'website':
        keepEarly(id, null);
        if (outcome.asks) {
          keepText(id, null);
          keepAsking(article.link, true);
        }
        got.current = null;
        setText(null);
        setStatus('website');
        return setAsking(0);
      case 'failed':
        // What has arrived is here to stay.
        if (!got.current) setStatus('failed');
        return setAsking(0);
    }
  };
  const again = () => {
    setStatus('waiting');
    setAsking(n => n + 1);
  };
  const page = asking ? <PageReader key={asking} link={article.link} onOutcome={onOutcome} /> : null;
  return { text, status, unsure, page, again };
}

const NO_BLOCKS: Block[] = [];
/** The buttons at the top, and the room around them. */
const BAR = 60;
/** How far someone scrolls before the bars step aside or come back. */
const TURN = 12;

function Page({ article }: { article: Article }) {
  const { id } = article;
  const { text, status, unsure, page, again } = useText(article);
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const width = usePane();
  const bottom = useDockSpace();
  const paper = usePaper();
  const reader = useScreenReader();
  const step = usePrefs(s => s.readerStep);
  const font = usePrefs(s => s.readerFont);
  const list = useRef<FlashListRef<Block>>(null);
  const blocks = text?.blocks ?? NO_BLOCKS;
  const sums = useMemo(() => minutesInto(blocks), [blocks]);
  const margin = Math.max(space.l, (width - 640) / 2);

  const [heroHeight, setHeroHeight] = useState(480);
  const [overHero, setOverHero] = useState(true);
  const read = useRef(new Animated.Value(0)).current;
  const [left, setLeft] = useState<number | null>(null);
  const hero = subjectLook(article.subject);

  // The page can still be moving when it's left, and has no say over the bars from then on.
  const here = useRef(true);
  // Only a finger sends the bars away, and not the jump to where someone left off.
  const dragged = useRef(false);
  useFocusEffect(
    useCallback(() => {
      here.current = true;
      setBarsAway(false);
      return () => {
        here.current = false;
        setBarsAway(false);
        useReading.setState({ setting: false });
      };
    }, []),
  );

  // Whoever was in the middle of it goes on from there.
  const [from] = useState(() => partRead(id));
  const placed = useRef(from <= BEGUN || from >= FINISHED);
  useEffect(() => {
    if (placed.current || blocks.length === 0) return;
    placed.current = true;
    const timer = setTimeout(() => {
      list.current?.scrollToIndex({
        index: Math.min(Math.floor(from * blocks.length), blocks.length - 1),
        animated: false,
        viewOffset: -(insets.top + BAR),
      });
    }, 60);
    return () => clearTimeout(timer);
  }, [blocks, from, insets.top]);

  /** Saved once movement stops, however it began. */
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  const keepPlace = () => {
    const pages = list.current;
    const shown = pages?.computeVisibleIndices();
    if (!pages || !shown || shown.startIndex < 0 || blocks.length === 0) return;
    const line = pages.getAbsoluteLastScrollOffset() - pages.getFirstItemOffset() + insets.top + BAR;
    let first = shown.startIndex;
    while (first < shown.endIndex) {
      const box = pages.getLayout(first);
      if (!box || box.y + box.height > line) break;
      first++;
    }
    // The last lines are on the screen: it has been read.
    const end = shown.endIndex >= blocks.length - 1;
    const part = end ? 1 : line <= 0 ? 0 : first / blocks.length;
    if (part > 0) keepPart(id, part);
    glideTo(read, end ? 1 : (shown.endIndex + 1) / blocks.length, 400);
    setLeft(end ? 0 : minutesLeft(sums, [], first));
  };

  const before = useRef({ y: 0, turned: 0, down: false });
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    const { y } = contentOffset;
    clearTimeout(settle.current);
    settle.current = setTimeout(keepPlace, 250);
    const over = y < heroHeight - insets.top - BAR / 2;
    if (over !== overHero) setOverHero(over);
    const was = before.current;
    const down = y > was.y;
    if (down !== was.down) before.current = { y, turned: was.y, down };
    else was.y = y;
    const ending = y + layoutMeasurement.height > contentSize.height - layoutMeasurement.height * 0.6;
    if (reader || status !== 'text' || !here.current || !dragged.current) return;
    if (over || ending) setBarsAway(false);
    else if (Math.abs(y - before.current.turned) > TURN) setBarsAway(down);
  };

  const website = () => openWebsite(article.link, paper.dark ? DARK_BAR : LIGHT_BAR);
  useInstead(id, unsure && status === 'waiting' ? 'website' : status, website, again);
  // They may have stepped aside for a text that isn't there any more.
  useEffect(() => {
    if (status !== 'text') setBarsAway(false);
  }, [status]);
  const bar = <TopButtons article={article} over={overHero} onWebsite={website} />;
  return (
    <View style={[styles.flex, { backgroundColor: paper.color }]}>
      <StatusIcons light={overHero ? isLight(hero.ink) : paper.dark} />
      {page}
      <View style={[styles.flex, { backgroundColor: paper.color }]}>
        {reader ? bar : null}
        <FlashList
          ref={list}
          contentContainerStyle={{ paddingBottom: bottom }}
          data={blocks}
          extraData={`${step}${font}${paper.name}${width}`}
          getItemType={block => block.type}
          keyExtractor={(_, i) => String(i)}
          ListHeaderComponent={
            <>
              <Hero article={article} width={width} top={reader ? 0 : insets.top + BAR} onHeight={setHeroHeight} />
              <View style={{ paddingHorizontal: margin }}>
                <Byline article={article} text={text} minutes={sums[sums.length - 1]} />
                {wide ? <ArticleActions id={id} style={styles.inPage} /> : null}
                {status === 'text' ? null : (
                  <Instead article={article} status={status} onPress={status === 'failed' ? again : website} />
                )}
              </View>
            </>
          }
          ListFooterComponent={
            <View style={[styles.after, { paddingHorizontal: Math.max(space.gutter, margin - space.s) }]}>
              {text ? <GoesWith article={article} text={text} /> : null}
              <Next id={id} />
            </View>
          }
          onScroll={onScroll}
          onScrollBeginDrag={() => (dragged.current = true)}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: margin }}>
              <BlockView block={item} dir="" width={width - margin * 2} />
            </View>
          )}
          scrollEventThrottle={32}
          showsVerticalScrollIndicator={false}
          testID="article_page"
        />
        {reader ? null : <ClockShade shown={!overHero} color={paper.color} />}
        {reader ? null : bar}
        {status === 'text' && !reader ? <Foot read={read} left={left} margin={margin} /> : null}
      </View>
      <Settings />
    </View>
  );
}

/** Puts the way to an article that can't be read here in the bar, where it's always in sight. */
function useInstead(id: string, status: Status, onWebsite: () => void, onAgain: () => void) {
  const latest = useRef({ onWebsite, onAgain });
  useEffect(() => {
    latest.current = { onWebsite, onAgain };
  });
  useFocusEffect(
    useCallback(() => {
      if (status !== 'website' && status !== 'failed') return;
      const instead =
        status === 'website'
          ? { title: 'Open in browser', icon: 'browser' as const, testID: 'article_open' }
          : { title: 'Try again', testID: 'article_again' };
      const onPress = () => (status === 'website' ? latest.current.onWebsite() : latest.current.onAgain());
      useReading.setState({ instead: { id, onPress, ...instead } });
      return () => {
        // The page that took this one's place may have put its own there already.
        if (useReading.getState().instead?.id === id) useReading.setState({ instead: null });
      };
    }, [id, status]),
  );
}

const DARK_BAR = { background: '#0E0E0E', dark: true };
const LIGHT_BAR = { background: '#FCFCFC', dark: false };

const isLight = (color: string) => parseInt(color.slice(3, 5), 16) > 0x80;

function StatusIcons({ light }: { light: boolean }) {
  return useIsFocused() ? <SystemBars light={light} /> : null;
}

/** Its name on the colour of its subject, over its picture. */
function Hero({
  article,
  width,
  top,
  onHeight,
}: {
  article: Article;
  width: number;
  top: number;
  onHeight: (height: number) => void;
}) {
  const { fontScale } = useLayout();
  const { ground, ink } = subjectLook(article.subject);
  const first = useReadFirst(article.id);
  const larger = Math.min(fontScale, 1.3);
  const across = Math.min(width, 700) - 44;
  // The page is for reading: its title doesn't need to shout as it does on a card.
  const { size } = cardTitleSize(article.title, across * 0.92, larger);
  const large = Math.min(size, 46);
  return (
    <View
      onLayout={e => onHeight(e.nativeEvent.layout.height)}
      style={[styles.hero, { backgroundColor: ground, paddingTop: top + space.m }]}
    >
      <View style={styles.heroWords}>
        <View style={styles.subject}>
          <Sign subject={article.subject} size={18} color={ink} />
          <Txt kind="item" maxFontSizeMultiplier={1.3} style={{ color: ink }}>
            {article.subject}
          </Txt>
        </View>
        <Txt
          ref={first}
          accessibilityRole="header"
          kind="display"
          maxFontSizeMultiplier={1.3}
          style={[
            styles.title,
            { color: ink, fontSize: large, lineHeight: Math.round(large * 1.08), letterSpacing: large * -0.03 },
          ]}
          testID="article_title"
        >
          {article.title}
        </Txt>
        <Txt kind="item" style={[styles.source, { color: ink }]}>
          {sourceOf(article)}
        </Txt>
      </View>
      <ArticlePicture article={article} width={width} height={Math.round(Math.min(width * 0.64, 360))} />
    </View>
  );
}

function Byline({ article, text, minutes }: { article: Article; text: ArticleText | null; minutes: number }) {
  const { ink } = usePaper();
  const facts = [sayWhen(article.at), text ? sayMinutes(minutes) : null].filter(Boolean).join(', ');
  return (
    <View style={styles.byline}>
      {text?.author ? (
        <Txt kind="item" style={{ color: ink }}>
          {text.author}
        </Txt>
      ) : null}
      <Txt kind="label" tone="muted" testID="article_facts">
        {facts}
      </Txt>
    </View>
  );
}

/** What stands where the text would be. */
function Instead({ article, status, onPress }: { article: Article; status: Status; onPress: () => void }) {
  const colors = useColors();
  const { ink } = usePaper();
  const type = useReadingType();
  const site = siteOf(article.link);
  return (
    <View style={styles.instead}>
      {article.about ? <Txt style={[type, { color: ink }]}>{article.about}</Txt> : null}
      {status === 'waiting' ? (
        <View accessibilityLabel="Loading the article" accessible style={styles.lines}>
          {LINES.map((width, i) => (
            <Skeleton key={i} style={[styles.line, { width }]} />
          ))}
        </View>
      ) : (
        <Appear style={[styles.website, { backgroundColor: colors.surface }]}>
          <Txt accessibilityRole="header" kind="title">
            {status === 'failed'
              ? 'The article won’t load'
              : isFilm(article)
              ? 'This one is a film'
              : `Read it on ${site}`}
          </Txt>
          <Txt tone="muted">
            {status === 'failed'
              ? 'Check your connection and try again.'
              : isFilm(article)
              ? `It plays on ${site}, in your browser.`
              : 'This article can’t be shown here. It opens in your browser.'}
          </Txt>
          <Button
            quiet
            icon={status === 'failed' ? undefined : 'browser'}
            onPress={onPress}
            style={styles.websiteButton}
            testID="article_instead"
            title={status === 'failed' ? 'Try again' : 'Open in browser'}
          />
        </Appear>
      )}
    </View>
  );
}

const LINES = ['100%', '94%', '98%', '62%', '100%', '91%', '40%'] as const;

/** Back, the website and sharing, on discs that are seen on any picture and any paper. */
function TopButtons({ article, over, onWebsite }: { article: Article; over: boolean; onWebsite: () => void }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const reader = useScreenReader();
  const colors = useColors();
  const [value, away] = useBarsAway();
  const disc = over ? { back: '#0E0E0E9E', front: '#FFFFFF' } : { back: colors.surface, front: colors.text };
  return (
    <Animated.View
      importantForAccessibility={away ? 'no-hide-descendants' : 'auto'}
      pointerEvents={away ? 'none' : 'box-none'}
      style={[
        styles.top,
        !reader && styles.floating,
        {
          paddingTop: insets.top + 6,
          opacity: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
          transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -28] }) }],
        },
      ]}
    >
      <Disc icon="back" label="Back" onPress={() => navigation.goBack()} testID="top_back" {...disc} />
      <View style={styles.flex} pointerEvents="none" />
      <Disc
        icon="browser"
        label={`Open ${siteOf(article.link)} in your browser`}
        onPress={onWebsite}
        testID="article_website"
        {...disc}
      />
      <Disc
        icon="share"
        label="Share"
        onPress={() => Share.share({ message: `${article.title}\n${article.link}` })}
        testID="article_share"
        {...disc}
      />
    </Animated.View>
  );
}

function Disc({
  icon,
  label,
  back,
  front,
  onPress,
  testID,
}: {
  icon: 'back' | 'browser' | 'share';
  label: string;
  back: string;
  front: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      shrink={0.88}
      style={[styles.disc, { backgroundColor: back }]}
      testID={testID}
    >
      <Icon name={icon} size={22} color={front} />
    </Press>
  );
}

/** Keeps the clock readable over the text. */
function ClockShade({ shown, color }: { shown: boolean; color: string }) {
  const insets = useSafeAreaInsets();
  const lit = useRef(new Animated.Value(0)).current;
  useEffect(() => glideTo(lit, shown ? 1 : 0, 180), [lit, shown]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.floating,
        {
          height: insets.top + 14,
          opacity: lit,
          backgroundImage: `linear-gradient(180deg, ${color} 0%, ${color} 70%, ${color}00 100%)`,
        },
      ]}
    />
  );
}

/** How far in you are, in one line at the foot of the page while the bars are away. */
function Foot({ read, left, margin }: { read: Animated.Value; left: number | null; margin: number }) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const { color } = usePaper();
  const [value] = useBarsAway();
  const words = left === null ? '' : left === 0 ? 'Finished' : `${sayMinutes(left)} left`;
  return (
    <Animated.View
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[
        styles.foot,
        {
          opacity: value,
          paddingHorizontal: margin,
          paddingBottom: Math.max(insets.bottom, space.s) + 4,
          backgroundImage: `linear-gradient(180deg, ${color}00 0%, ${color} 46%, ${color} 100%)`,
        },
      ]}
    >
      <View style={[styles.track, { backgroundColor: colors.border }]}>
        <Animated.View
          style={[styles.track, styles.done, { backgroundColor: colors.accent, transform: [{ scaleX: read }] }]}
        />
      </View>
      <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1} tone="muted" testID="article_left">
        {words}
      </Txt>
    </Animated.View>
  );
}

/** Long enough for someone to have started on the text. */
const LATER = 1200;

/** A book by someone the article is about, and its recording. Most articles have neither. */
function GoesWith({ article, text }: { article: Article; text: ArticleText }) {
  const [found, setFound] = useState<{ book: Item; recording: Item | null } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const book = bookByOneOf(peopleIn(article.title, text));
      setFound(book && { book, recording: otherForm(book.title, book.mediaType, book.creator) });
    }, LATER);
    return () => clearTimeout(timer);
  }, [article.title, text]);
  const colors = useColors();
  if (!found) return null;
  const { book, recording } = found;
  const title = shortTitle(book.title);
  return (
    <>
      <Press
        accessibilityLabel={`A book to go with it. ${title}${book.creator ? `, ${book.creator}` : ''}`}
        accessibilityRole="button"
        onPress={() => openItem(book.itemId, book)}
        shrink={0.98}
        style={[styles.card, { backgroundColor: colors.surface }]}
        testID="article_book"
      >
        <Cover uri={book.coverArt} title={book.title} creator={book.creator} width={78} height={118} />
        <View style={styles.cardWords}>
          <Txt kind="label" tone="muted">
            A book to go with it
          </Txt>
          <Txt kind="title" numberOfLines={3}>
            {title}
          </Txt>
          {book.creator ? (
            <Txt kind="label" numberOfLines={2} tone="accent">
              {book.creator}
            </Txt>
          ) : null}
        </View>
        <Icon name="chevron_right" size={22} color={colors.muted} />
      </Press>
      {recording ? (
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <Press
            accessibilityLabel={`Rather listen? ${title}`}
            accessibilityRole="button"
            onPress={() => openItem(recording.itemId, recording)}
            shrink={0.98}
            style={styles.recording}
            testID="article_recording"
          >
            <Cover
              uri={recording.coverArt}
              mediaType={recording.mediaType}
              title={recording.title}
              width={60}
              height={60}
              round={radius.m}
            />
            <View style={styles.cardWords}>
              <Txt kind="heading">Rather listen?</Txt>
              <Txt kind="label" numberOfLines={2} tone="muted">
                {[title, recording.seconds ? formatLength(recording.seconds) : null].filter(Boolean).join(', ')}
              </Txt>
            </View>
          </Press>
          <PlayButton item={recording} size={48} testID="article_listen" />
        </View>
      ) : null}
    </>
  );
}

/** Large, and in the colours of its own subject: it's where most people go from here. */
function Next({ id }: { id: string }) {
  const { ids } = useToday();
  const { fontScale } = useLayout();
  const [next] = useState(() => articleAfter(id, ids));
  if (!next) return null;
  const { ground, ink, tint } = subjectLook(next.subject);
  return (
    <Press
      accessibilityLabel={`Next, ${next.subject}. ${next.title}`}
      accessibilityRole="button"
      onPress={() => openNext(next.id)}
      shrink={0.98}
      style={[styles.nextCard, { minHeight: 168 * Math.min(fontScale, 1.3), backgroundColor: ground }]}
      testID="article_next"
    >
      <View style={styles.nextSign}>
        <Sign subject={next.subject} size={150} color={tint} />
      </View>
      <Txt kind="label" style={[styles.strong, { color: ink }]}>
        {`Next, ${next.subject}`}
      </Txt>
      <Txt kind="title" maxFontSizeMultiplier={1.4} numberOfLines={5} style={[styles.nextTitle, { color: ink }]}>
        {next.title}
      </Txt>
    </Press>
  );
}

function Settings() {
  const setting = useReading(s => s.setting);
  const here = useIsFocused();
  return <TextSettings visible={setting && here} onClose={() => useReading.setState({ setting: false })} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '600' },
  hero: { overflow: 'hidden', borderBottomLeftRadius: 26, borderBottomRightRadius: 26 },
  heroWords: { width: '100%', maxWidth: 700, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: 22 },
  subject: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 28 },
  title: { marginTop: 10, fontWeight: '800' },
  source: { marginTop: space.m, fontWeight: '500' },
  byline: { paddingTop: 26, paddingBottom: space.m, gap: 2 },
  inPage: { maxWidth: 460, paddingBottom: space.gutter },
  instead: { gap: space.l, paddingBottom: space.s },
  lines: { gap: 18 },
  line: { height: 11, borderRadius: 6 },
  website: { padding: 20, gap: space.s, borderRadius: radius.l },
  websiteButton: { marginTop: space.s },
  after: { paddingTop: 34, gap: space.m },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: space.m, borderRadius: radius.l },
  cardWords: { flex: 1, gap: space.xs },
  recording: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  nextCard: { overflow: 'hidden', borderRadius: radius.l, paddingHorizontal: 20, paddingVertical: 18 },
  nextTitle: { marginTop: space.s, marginRight: 70, fontSize: 25, lineHeight: 28, fontWeight: '800' },
  nextSign: { position: 'absolute', right: -30, bottom: -44 },
  top: { flexDirection: 'row', gap: space.s, paddingHorizontal: space.m },
  floating: { position: 'absolute', left: 0, right: 0, top: 0 },
  disc: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 34, gap: 7 },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  done: { width: '100%', transformOrigin: 'left' },
});
