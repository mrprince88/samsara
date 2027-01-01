import { useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useRef } from 'react';
import { Animated, StyleSheet, View, type ViewInstance } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useArticlesOn, type Article } from '../data/articles';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { pageIsThere, type GrownPage } from '../state/flight';
import { CoverTheme, space, useLayout } from '../theme';
import { subjectLook, type Subject } from '../theme/subjects';
import { ArticleRow } from '../ui/ArticleRow';
import { Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { Grown } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { Screen, TopBar } from '../ui/screen';
import { SIGNED } from '../ui/SignTile';
import { Sign } from '../ui/SubjectArt';
import { useReadFirst } from '../ui/voice';

/** A list that can move other things as it scrolls. */
const MovingList = Animated.createAnimatedComponent(FlashList) as unknown as typeof FlashList;

export const subjectKey = (subject: Subject) => `subject/${subject}`;
const SIGN = 196;
const BESIDE = -34;

/** The page as its tile grows into it. The sign on that is the sign here. */
export const subjectPage = (subject: Subject, count: number): GrownPage => ({
  kind: 'page',
  light: { key: subjectKey(subject), picture: subjectLook(subject).cover },
  head: <SubjectHead subject={subject} count={count} isSigned={false} />,
  placeFor: (part, { x, y, width }) =>
    part === SIGNED
      ? { x: x + width - BESIDE - SIGN, y: y + (initialWindowMetrics?.insets.top ?? 0), width: SIGN, height: SIGN }
      : undefined,
});

const useHeadHeight = () => useSafeAreaInsets().top + 126 + 64 * useLayout().fontScale;

function SubjectHead({ subject, count, isSigned }: { subject: Subject; count: number; isSigned: boolean }) {
  const { top } = useSafeAreaInsets();
  const first = useReadFirst(subject);
  const height = useHeadHeight();
  return (
    <>
      <Glow height={height + 180} />
      <View style={[styles.head, { height }]}>
        <View style={[styles.sign, { top }]}>{isSigned ? <Sign subject={subject} size={SIGN} /> : null}</View>
        <Txt ref={first} accessibilityRole="header" kind="display" maxFontSizeMultiplier={1.4} style={styles.name}>
          {subject}
        </Txt>
        <Txt kind="label" tone="muted">
          {count} {count === 1 ? 'article' : 'articles'}
        </Txt>
      </View>
    </>
  );
}

const idOf = ({ id }: Article) => id;
const render = ({ item }: { item: Article }) => <ArticleRow article={item} />;

/** Everything there is on one subject, the newest first. */
export function SubjectScreen() {
  const { subject } = useRoute<Route<'Subject'>>().params;
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const { cover } = subjectLook(subject);
  const key = subjectKey(subject);
  useBookInView(key, cover);
  const articles = useArticlesOn(subject);
  const scroll = useRef(new Animated.Value(0)).current;
  const head = useRef<ViewInstance>(null);
  const height = useHeadHeight();
  return (
    <CoverTheme itemId={key} cover={cover}>
      <Grown id={key} page={subjectPage(subject, articles.length)} head={head}>
        <Screen>
          <MovingList
            contentContainerStyle={{ paddingBottom: bottom }}
            data={articles}
            keyExtractor={idOf}
            ListHeaderComponent={
              <View ref={head} collapsable={false}>
                <SubjectHead subject={subject} count={articles.length} isSigned />
              </View>
            }
            onLoad={pageIsThere}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true })}
            renderItem={render}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            testID="subject_articles"
          />
          <TopBar
            scroll={scroll}
            title={subject}
            floating={scroll.interpolate({
              inputRange: [height - insets.top - 110, height - insets.top - 60],
              outputRange: [0, 1],
              extrapolate: 'clamp',
            })}
          />
        </Screen>
      </Grown>
    </CoverTheme>
  );
}

const styles = StyleSheet.create({
  head: { justifyContent: 'flex-end', paddingHorizontal: space.l, paddingBottom: space.gutter },
  sign: { position: 'absolute', right: BESIDE },
  name: { fontSize: 40, lineHeight: 46, letterSpacing: -1.2 },
});
