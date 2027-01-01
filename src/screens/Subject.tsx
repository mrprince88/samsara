import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useArticlesOn, type Article } from '../data/articles';
import type { Nav, Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { CoverTheme, space, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { ArticleRow } from '../ui/ArticleRow';
import { Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { Screen, TopBar } from '../ui/screen';
import { Sign } from '../ui/SubjectArt';
import { useReadFirst } from '../ui/voice';

/** A list that can move other things as it scrolls. */
const MovingList = Animated.createAnimatedComponent(FlashList) as unknown as typeof FlashList;

/** Everything there is on one subject, the newest first. */
export function SubjectScreen() {
  const { subject } = useRoute<Route<'Subject'>>().params;
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const bottom = useDockSpace();
  const { fontScale } = useLayout();
  const { cover } = subjectLook(subject);
  const key = `subject/${subject}`;
  useBookInView(key, cover);
  const articles = useArticlesOn(subject);
  const first = useReadFirst(subject);
  const scroll = useRef(new Animated.Value(0)).current;
  const open = useCallback((article: Article) => navigation.navigate('Article', { id: article.id }), [navigation]);
  const height = insets.top + 126 + 64 * fontScale;
  return (
    <CoverTheme itemId={key} cover={cover}>
      <Screen glow={height + 180}>
        <MovingList
          contentContainerStyle={{ paddingBottom: bottom }}
          data={articles}
          keyExtractor={article => article.id}
          ListHeaderComponent={
            <View style={[styles.head, { height }]}>
              <View style={[styles.sign, { top: insets.top }]}>
                <Sign subject={subject} size={196} />
              </View>
              <Txt
                ref={first}
                accessibilityRole="header"
                kind="display"
                maxFontSizeMultiplier={1.4}
                style={styles.name}
              >
                {subject}
              </Txt>
              <Txt kind="label" tone="muted">
                {articles.length} {articles.length === 1 ? 'article' : 'articles'}
              </Txt>
            </View>
          }
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true })}
          renderItem={({ item }) => <ArticleRow article={item} size={68} round={14} onOpen={open} />}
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
    </CoverTheme>
  );
}

const styles = StyleSheet.create({
  head: { justifyContent: 'flex-end', paddingHorizontal: space.l, paddingBottom: space.gutter },
  sign: { position: 'absolute', right: -34 },
  name: { fontSize: 40, lineHeight: 46, letterSpacing: -1.2 },
});
