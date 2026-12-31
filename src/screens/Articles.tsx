import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sayWhen, sourceOf, useArticles, useSavedArticles, useSubjectCounts, type Article } from '../data/articles';
import type { Nav } from '../nav/types';
import { openDay, useToday } from '../state/articles';
import { setFrontBook } from '../state/book';
import { radius, space, useColors, useLayout } from '../theme';
import { SUBJECTS, subjectLook, type Subject } from '../theme/subjects';
import { ArticleRow, SaveButton } from '../ui/ArticleRow';
import { Button, FullMessage, Skeleton, Txt } from '../ui/base';
import { cardTitleSize } from '../ui/cardTitle';
import { useDockHeight, useDockSpace, usePane } from '../ui/dock';
import { Glow } from '../ui/Glow';
import { Lights, useFront } from '../ui/Lights';
import { glideTo, Press, Touch } from '../ui/motion';
import { Screen } from '../ui/screen';
import { HomeTop } from '../ui/Side';
import { ArticlePicture, Sign } from '../ui/SubjectArt';
import { useScreenReader } from '../ui/voice';

const PARTS = ['Today', 'Subjects', 'Saved'] as const;
type Part = (typeof PARTS)[number];

export function ArticlesScreen() {
  const [part, setPart] = useState<Part>('Today');
  const insets = useSafeAreaInsets();
  useFocusEffect(
    useCallback(() => {
      openDay();
    }, []),
  );
  const top = insets.top + HEAD;
  return (
    <Screen>
      {/* The day's articles stay where they were left while someone looks at the rest. */}
      <View
        importantForAccessibility={part === 'Today' ? 'auto' : 'no-hide-descendants'}
        pointerEvents={part === 'Today' ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, part !== 'Today' && styles.under]}
      >
        <Today top={top} onSubjects={() => setPart('Subjects')} />
      </View>
      {part === 'Today' ? null : (
        <View style={StyleSheet.absoluteFill}>
          <Glow height={460} />
          <View style={[styles.flex, { marginTop: top - space.s }]}>
            {part === 'Subjects' ? <Subjects /> : <Saved />}
          </View>
        </View>
      )}
      <HomeTop />
      <Parts part={part} onChoose={setPart} />
    </Screen>
  );
}

/** The name of the app and the three parts under it. */
const HEAD = 64 + 48 + 8;

function Parts({ part, onChoose }: { part: Part; onChoose: (part: Part) => void }) {
  const colors = useColors();
  return (
    <View accessibilityLabel="Articles" accessibilityRole="tablist" style={styles.parts}>
      {PARTS.map(name => {
        const chosen = name === part;
        return (
          <Touch
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: chosen }}
            onPress={() => onChoose(name)}
            style={styles.part}
            testID={`articles_${name}`}
          >
            <Txt kind="title" maxFontSizeMultiplier={1.3} tone={chosen ? 'text' : 'muted'} style={styles.partName}>
              {name}
            </Txt>
            <View style={[styles.partMark, chosen && { backgroundColor: colors.accent }]} />
          </Touch>
        );
      })}
    </View>
  );
}

/* ---- Today ---- */

/** How much of each card stays in sight above the one that covers it, and the gap between two before they meet. */
const EDGE = 9;
const GAP = 14;

function Today({ top, onSubjects }: { top: number; onSubjects: () => void }) {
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
  return <Pile key={ids[0]} articles={articles} height={height} top={top} onSubjects={onSubjects} />;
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
  top,
  onSubjects,
}: {
  articles: Article[];
  height: number;
  top: number;
  onSubjects: () => void;
}) {
  const y = useRef(new Animated.Value(0)).current;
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
  useFocusEffect(useCallback(() => show(at.current), [show]));
  const lights = articles.map(({ id, subject }) => ({ itemId: id, coverArt: subjectLook(subject).cover }));
  const count = articles.length;
  return (
    <>
      <Lights items={lights} x={y} step={flat ? step : lift} />
      <Animated.ScrollView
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
            <Card article={article} width={width} height={height} />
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

const Card = memo(function Card({ article, width, height }: { article: Article; width: number; height: number }) {
  const navigation = useNavigation<Nav>();
  const { fontScale } = useLayout();
  const { ground, ink } = subjectLook(article.subject);
  const larger = Math.min(fontScale, LARGEST);
  const { size, lines } = cardTitleSize(article.title, width - CARD_EDGE * 2, larger);
  return (
    <View>
      <Press
        accessibilityLabel={`${article.title}. ${article.subject}. ${sourceOf(article)}, ${sayWhen(article.at)}`}
        accessibilityRole="button"
        onPress={() => navigation.navigate('Article', { id: article.id })}
        shrink={0.985}
        style={[styles.card, { height, backgroundColor: ground }]}
        testID="article_card"
      >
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
        <ArticlePicture article={article} width={width} />
      </Press>
      <View style={styles.cardHeart}>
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

export function SubjectTiles() {
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const { wide, fontScale } = useLayout();
  const counts = useSubjectCounts();
  const open = (subject: Subject) => navigation.navigate('Subject', { subject });
  return (
    <View style={styles.tiles}>
      {SUBJECTS.map(subject => (
        <View key={subject} style={wide ? styles.quarter : styles.half}>
          <Press
            accessibilityLabel={`${subject}, ${countArticles(counts[subject])}`}
            accessibilityRole="button"
            onPress={() => open(subject)}
            shrink={0.97}
            style={[styles.tile, { height: 116 + 28 * fontScale, backgroundColor: colors.surface }]}
            testID={`subject_${subject}`}
          >
            <View style={styles.tileSign}>
              <Sign subject={subject} size={118} />
            </View>
            <Txt kind="title" maxFontSizeMultiplier={1.4} style={styles.tileName}>
              {subject}
            </Txt>
            <Txt kind="label" maxFontSizeMultiplier={1.4} tone="muted">
              {countArticles(counts[subject])}
            </Txt>
          </Press>
        </View>
      ))}
    </View>
  );
}

/* ---- Saved ---- */

function Saved() {
  const navigation = useNavigation<Nav>();
  const bottom = useDockSpace();
  const saved = useSavedArticles();
  const open = useCallback((article: Article) => navigation.navigate('Article', { id: article.id }), [navigation]);
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => glideTo(shown, 1, 220), [shown]);
  return (
    <Animated.View style={[styles.flex, { opacity: shown }]}>
      <FlashList
        contentContainerStyle={{ paddingTop: space.s, paddingBottom: bottom }}
        data={saved}
        keyExtractor={article => article.id}
        ListEmptyComponent={
          <Txt style={styles.noneSaved} tone="muted">
            Press the heart on an article to keep it here.
          </Txt>
        }
        renderItem={({ item }) => <ArticleRow article={item} size={88} round={18} onOpen={open} />}
        showsVerticalScrollIndicator={false}
        testID="saved_articles"
      />
    </Animated.View>
  );
}

const CARD_EDGE = 22;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  under: { opacity: 0 },
  parts: { flexDirection: 'row', gap: 22, paddingHorizontal: 22 },
  part: { minHeight: 48, justifyContent: 'center' },
  partName: { fontSize: 21 },
  partMark: { position: 'absolute', left: 0, right: 0, bottom: 3, height: 3, borderRadius: 2 },
  waiting: { gap: GAP, paddingHorizontal: space.gutter, width: '100%', maxWidth: WIDEST + 32, alignSelf: 'center' },
  onPile: { position: 'absolute', alignSelf: 'center', transformOrigin: 'top' },
  card: { borderRadius: 26, overflow: 'hidden', boxShadow: '0px -6px 24px #00000047' },
  dim: { ...StyleSheet.absoluteFill, borderRadius: 26 },
  cardWords: { paddingTop: CARD_EDGE, paddingHorizontal: CARD_EDGE, paddingBottom: space.gutter },
  // The heart is beside it.
  cardSubject: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 28, marginRight: 40 },
  cardTitle: { marginTop: 14, fontWeight: '800' },
  cardSource: { marginTop: space.m, fontWeight: '500' },
  cardHeart: { position: 'absolute', top: space.m, right: space.m },
  end: { padding: CARD_EDGE, paddingTop: 26 },
  endTitle: { fontSize: 38, lineHeight: 40, fontWeight: '800', letterSpacing: -1.1, marginBottom: 10 },
  endSigns: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', rowGap: 22 },
  endSign: { width: '25%', alignItems: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', padding: 10 },
  half: { width: '50%', padding: 6 },
  quarter: { width: '25%', padding: 6 },
  tile: { borderRadius: radius.l, overflow: 'hidden', padding: space.gutter },
  tileName: { fontSize: 20, lineHeight: 25 },
  tileSign: { position: 'absolute', right: -20, bottom: -28 },
  noneSaved: { paddingHorizontal: 22, paddingTop: space.s },
});
