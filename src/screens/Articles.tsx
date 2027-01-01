import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { originOf, sourceOf, useArticles, useSubjectCounts, type Article } from '../data/articles';
import { bySection, useEntriesOf, useListsOf } from '../data/lists';
import { openArticle } from '../nav/actions';
import type { Nav } from '../nav/types';
import { openDay, useToday } from '../state/articles';
import { useBookmarkedList, type Bookmarked } from '../state/bookmarked';
import { setFrontBook } from '../state/book';
import { useStanding } from '../state/flight';
import { ESSAYS } from '../state/lists';
import { space, useColors, useLayout } from '../theme';
import { SUBJECTS, subjectLook } from '../theme/subjects';
import { SaveButton } from '../ui/ArticleRow';
import { Button, Chip, FullMessage, Skeleton, Txt } from '../ui/base';
import { BookmarkedRow } from '../ui/Bookmarked';
import { cardTitleSize } from '../ui/cardTitle';
import { useDockHeight, useDockSpace, usePane } from '../ui/dock';
import { articleKey, growArticle, growPage } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { EssayTiles } from '../ui/EssayTiles';
import { Lights, useFront } from '../ui/Lights';
import { Press } from '../ui/motion';
import { PARTS_HEIGHT } from '../ui/PartNames';
import type { Place } from '../ui/place';
import { Layer, useParts } from '../ui/screen';
import { SignTile, SignTiles } from '../ui/SignTile';
import { ArticlePicture, Sign } from '../ui/SubjectArt';
import { useScreenReader } from '../ui/voice';
import { subjectKey, subjectPage } from './Subject';

type Part = 'Today' | 'Bookmarked' | 'Curated' | 'Subjects';

/** The day's articles and the essays on the curated lists. It's a part of what there is to read. */
export function Articles({
  shown,
  top: homeTop,
  asked,
}: {
  shown: boolean;
  top: React.ReactNode;
  /** Another page wants to show one of its parts. */
  asked?: { part?: Part; at?: number };
}) {
  const [part, setPart] = useParts<Part>('Today', asked);
  const insets = useSafeAreaInsets();
  const { fontScale } = useLayout();
  const essays = useListsOf(ESSAYS).length > 0;
  const parts: readonly Part[] = ['Today', 'Bookmarked', ...(essays ? (['Curated'] as const) : []), 'Subjects'];
  const open = parts.includes(part) ? part : 'Today';
  useFocusEffect(
    useCallback(() => {
      if (shown) openDay();
    }, [shown]),
  );
  // The chips grow with their letters, and the cards start below them.
  const chips = Math.max(40, Math.ceil(23 * fontScale) + 8);
  const top = insets.top + HEAD + PARTS_HEIGHT + chips + space.s + space.m;
  return (
    <View style={styles.flex}>
      {/* The day's articles stay where they were left while someone looks at the rest. */}
      <Layer shown={open === 'Today'}>
        <Today shown={shown && open === 'Today'} top={top} onSubjects={() => setPart('Subjects')} />
      </Layer>
      {open === 'Today' ? null : (
        <View style={StyleSheet.absoluteFill}>
          <Glow height={460} />
          <View style={[styles.flex, { marginTop: top - space.s }]}>
            {open === 'Subjects' ? <Subjects /> : open === 'Curated' ? <Essays /> : <Saved />}
          </View>
        </View>
      )}
      {homeTop}
      <ScrollView
        accessibilityLabel="Articles"
        contentContainerStyle={styles.chips}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={[styles.chipRow, { height: chips + space.s }]}
      >
        {parts.map(name => (
          <Chip
            key={name}
            title={name}
            label={name === 'Curated' ? 'Curated essays' : name === 'Bookmarked' ? 'Bookmarked articles' : undefined}
            selected={name === open}
            onPress={() => setPart(name)}
            testID={`articles_${name}`}
          />
        ))}
      </ScrollView>
    </View>
  );
}

/** The name of the app and the button beside it. */
const HEAD = 64;

/* ---- Today ---- */

/** How much of each card stays in sight above the one that covers it, and the gap between two before they meet. */
const EDGE = 9;
const GAP = 14;

function Today({ shown, top, onSubjects }: { shown: boolean; top: number; onSubjects: () => void }) {
  const { ids, status } = useToday();
  const articles = useArticles(ids);
  const height = useCardHeight(top);
  if (status === 'failed' && articles.length === 0) {
    return (
      <>
        <Glow height={460} />
        <View style={[styles.flex, { paddingTop: top }]}>
          <FullMessage
            icon="article"
            title="The articles won't load"
            text="Check your connection and try again."
            action="Try again"
            onAction={openDay}
          />
        </View>
      </>
    );
  }
  if (status !== 'ready' || articles.length === 0) {
    return (
      <>
        <Glow height={460} />
        <View accessibilityLabel="Loading" accessible style={[styles.waiting, { paddingTop: top }]}>
          <Skeleton style={[styles.card, { height }]} />
          <Skeleton style={[styles.card, { height }]} />
        </View>
      </>
    );
  }
  // Another day's pile begins with its first card.
  return <Pile key={ids[0]} articles={articles} height={height} shown={shown} top={top} onSubjects={onSubjects} />;
}

/** As high as leaves the next card's name in sight. */
function useCardHeight(top: number) {
  const { height } = useWindowDimensions();
  const { fontScale } = useLayout();
  const dock = useDockHeight();
  const least = 392 * Math.min(fontScale, LARGEST);
  return Math.round(Math.max(least, Math.min(height - top - dock - 112, 560)));
}

/** Cards are as large as the screen, so their words don't grow as far as those of a page. */
const LARGEST = 1.3;
const WIDEST = 520;

/** The day's articles, one on top of the other: each slides over the one before and leaves its edge in sight. */
function Pile({
  articles,
  height,
  shown,
  top,
  onSubjects,
}: {
  articles: Article[];
  height: number;
  /** Nothing else is in front of it, so it may light the page. */
  shown: boolean;
  top: number;
  onSubjects: () => void;
}) {
  const y = useRef(new Animated.Value(0)).current;
  const pile = useRef<ScrollViewInstance>(null);
  const [room, setRoom] = useState(0);
  const width = Math.min(usePane() - space.gutter * 2, WIDEST);
  // For a screen reader they're a list like any other: what's covered can't be read.
  const flat = useScreenReader();
  const bottom = useDockSpace();
  const step = height + GAP;
  const lift = step - EDGE;
  const at = useRef(0);
  const show = useCallback(
    (index: number) => {
      at.current = index;
      const { subject } = articles[Math.min(index, articles.length - 1)];
      setFrontBook({ key: `subject/${subject}`, picture: subjectLook(subject).cover });
    },
    [articles],
  );
  useFront(y, flat ? step : lift, articles.length + 1, show);
  useFocusEffect(
    useCallback(() => {
      if (shown) show(at.current);
    }, [show, shown]),
  );
  const { width: across } = useWindowDimensions();
  const bring = useCallback(
    (index: number) => {
      pile.current?.scrollTo({ y: index * lift, animated: false });
      return { x: (across - width) / 2, y: top, width, height };
    },
    [across, height, lift, top, width],
  );
  const lights = articles.map(({ id, subject }) => ({ itemId: id, coverArt: subjectLook(subject).cover }));
  const count = articles.length;
  return (
    <>
      <Lights items={lights} x={y} step={flat ? step : lift} />
      <Animated.ScrollView
        ref={pile}
        contentContainerStyle={{
          height: flat ? top + (count + 1) * step + bottom : count * lift + Math.max(room, top + height),
        }}
        onLayout={e => setRoom(e.nativeEvent.layout.height)}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        style={styles.flex}
        testID="articles_today"
      >
        {articles.map((article, i) => (
          <OnPile key={article.id} index={i} y={y} lift={lift} flat={flat} style={{ top: top + i * step, width }}>
            <Card
              article={article}
              width={width}
              height={height}
              index={i}
              // Whoever reads on comes back to the article they were at.
              onBring={shown ? bring : undefined}
            />
          </OnPile>
        ))}
        <OnPile index={count} y={y} lift={lift} flat={flat} style={{ top: top + count * step, width }}>
          <TheEnd height={height} onSubjects={onSubjects} />
        </OnPile>
      </Animated.ScrollView>
    </>
  );
}

/** Lets a card stop at its place on the pile, and sink a little for each one that comes on top. */
function OnPile({
  index,
  y,
  lift,
  flat,
  style,
  children,
}: {
  index: number;
  y: Animated.Value;
  lift: number;
  flat: boolean;
  style: { top: number; width: number };
  children: React.ReactNode;
}) {
  const { background } = useColors();
  if (flat) return <View style={[styles.onPile, style]}>{children}</View>;
  const here = index * lift;
  const far = 40 * lift;
  return (
    <Animated.View
      style={[
        styles.onPile,
        style,
        {
          transform: [
            {
              translateY: y.interpolate({
                inputRange: [here, here + far],
                outputRange: [0, far],
                extrapolateLeft: 'clamp',
              }),
            },
            {
              scale: y.interpolate({
                inputRange: [here, here + 5.6 * lift],
                outputRange: [1, 0.86],
                extrapolate: 'clamp',
              }),
            },
          ],
        },
      ]}
    >
      {children}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.dim,
          {
            backgroundColor: background,
            opacity: y.interpolate({
              inputRange: [here - lift, here, here + lift],
              outputRange: [index === 0 ? 0 : 0.4, 0, 0.12],
              extrapolate: 'clamp',
            }),
          },
        ]}
      />
    </Animated.View>
  );
}

const Card = memo(function Card({
  article,
  width,
  height,
  index,
  onBring,
}: {
  article: Article;
  width: number;
  height: number;
  index: number;
  /** Goes to the card at this place on the pile, and says where that is on the screen then. */
  onBring?: (index: number) => Place;
}) {
  const { fontScale } = useLayout();
  const { ground, ink } = subjectLook(article.subject);
  const larger = Math.min(fontScale, LARGEST);
  const { size, lines } = cardTitleSize(article.title, width - CARD_EDGE * 2, larger);
  const box = useRef<ViewInstance>(null);
  const picture = useRef<ViewInstance>(null);
  const words = (
    <View style={styles.cardWords}>
      <View style={styles.cardSubject}>
        <Sign subject={article.subject} size={18} color={ink} />
        <Txt kind="item" maxFontSizeMultiplier={LARGEST} style={{ color: ink }}>
          {article.subject}
        </Txt>
      </View>
      <Txt
        kind="display"
        maxFontSizeMultiplier={LARGEST}
        numberOfLines={lines}
        style={[
          styles.cardTitle,
          { color: ink, fontSize: size, lineHeight: Math.round(size * 1.06), letterSpacing: size * -0.03 },
        ]}
      >
        {article.title}
      </Txt>
      <Txt kind="item" maxFontSizeMultiplier={LARGEST} style={[styles.cardSource, { color: ink }]}>
        {sourceOf(article)}
      </Txt>
    </View>
  );
  const card = { box, picture, face: words };
  useStanding(articleKey(article.id), onBring ? { ...card, bring: () => onBring(index) } : null);
  const open = () => growArticle(article, card, () => openArticle(article.id));
  return (
    <View ref={box} collapsable={false}>
      <Press
        accessibilityLabel={`${article.title}. ${article.subject}. ${originOf(article)}`}
        accessibilityRole="button"
        onPress={open}
        shrink={0.985}
        style={[styles.card, { height, backgroundColor: ground }]}
        testID="article_card"
      >
        {words}
        <ArticlePicture article={article} box={picture} width={width} />
      </Press>
      <View style={styles.cardBookmark}>
        <SaveButton article={article} ink={ink} />
      </View>
    </View>
  );
});

function TheEnd({ height, onSubjects }: { height: number; onSubjects: () => void }) {
  const colors = useColors();
  return (
    <View style={[styles.card, styles.end, { height, backgroundColor: colors.surface }]}>
      <Txt accessibilityRole="header" kind="display" maxFontSizeMultiplier={LARGEST} style={styles.endTitle}>
        That’s all for today
      </Txt>
      <Txt maxFontSizeMultiplier={LARGEST} tone="muted">
        New articles come tomorrow morning.
      </Txt>
      <View importantForAccessibility="no-hide-descendants" style={styles.endSigns}>
        {SUBJECTS.map(subject => (
          <View key={subject} style={styles.endSign}>
            <Sign subject={subject} size={48} />
          </View>
        ))}
      </View>
      <Button title="Browse by subject" onPress={onSubjects} testID="browse_subjects" />
    </View>
  );
}

/* ---- Bookmarked ---- */

const idOf = ({ id }: Bookmarked) => id;

/** The articles and essays with a bookmark on them. */
function Saved() {
  const bottom = useDockSpace();
  const saved = useBookmarkedList('Articles');
  return (
    <FlashList
      contentContainerStyle={{ paddingBottom: bottom }}
      data={saved}
      keyExtractor={idOf}
      ListEmptyComponent={
        <FullMessage
          quiet
          icon="bookmark"
          title="Nothing bookmarked yet"
          text="Press the bookmark on an article, and find it here."
        />
      }
      renderItem={({ item }) => <BookmarkedRow one={item} />}
      showsVerticalScrollIndicator={false}
      testID="bookmarked_articles"
    />
  );
}

/* ---- Curated ---- */

/** The essays on the curated lists, by their sections. */
function Essays() {
  const bottom = useDockSpace();
  const essays = useEntriesOf(ESSAYS);
  const sections = useMemo(() => bySection(essays), [essays]);
  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: bottom }}
      showsVerticalScrollIndicator={false}
      testID="curated_essays"
    >
      <EssayTiles sections={sections} />
    </ScrollView>
  );
}

/* ---- Subjects ---- */

function Subjects() {
  const bottom = useDockSpace();
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: bottom }} showsVerticalScrollIndicator={false}>
      <SubjectTiles />
    </ScrollView>
  );
}

const countArticles = (count: number) => `${count} ${count === 1 ? 'article' : 'articles'}`;

function SubjectTiles() {
  const navigation = useNavigation<Nav>();
  const counts = useSubjectCounts();
  return (
    <SignTiles>
      {SUBJECTS.map(subject => (
        <SignTile
          key={subject}
          name={subject}
          count={countArticles(counts[subject])}
          subject={subject}
          onPress={card =>
            growPage(subjectKey(subject), card, subjectPage(subject, counts[subject]), () =>
              navigation.navigate('Subject', { subject }),
            )
          }
          testID={`subject_${subject}`}
        />
      ))}
    </SignTiles>
  );
}

const CARD_EDGE = 22;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chipRow: { flexGrow: 0 },
  chips: { gap: space.s, paddingHorizontal: space.l, paddingTop: space.s },
  waiting: { gap: GAP, paddingHorizontal: space.gutter, width: '100%', maxWidth: WIDEST + 32, alignSelf: 'center' },
  onPile: { position: 'absolute', alignSelf: 'center', transformOrigin: 'top' },
  card: { borderRadius: 26, overflow: 'hidden', boxShadow: '0px -6px 24px #00000047' },
  dim: { ...StyleSheet.absoluteFill, borderRadius: 26 },
  cardWords: { paddingTop: CARD_EDGE, paddingHorizontal: CARD_EDGE, paddingBottom: space.gutter },
  // The bookmark is beside it.
  cardSubject: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 28, marginRight: 40 },
  cardTitle: { marginTop: 14, fontWeight: '800' },
  cardSource: { marginTop: space.m, fontWeight: '500' },
  cardBookmark: { position: 'absolute', top: space.m, right: space.m },
  end: { padding: CARD_EDGE, paddingTop: 26 },
  endTitle: { fontSize: 38, lineHeight: 40, fontWeight: '800', letterSpacing: -1.1, marginBottom: 10 },
  endSigns: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', rowGap: 22 },
  endSign: { width: '25%', alignItems: 'center' },
});
