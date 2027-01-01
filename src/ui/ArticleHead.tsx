import React, { type Ref } from 'react';
import { StyleSheet, View, type TextInstance, type ViewInstance } from 'react-native';
import { sourceOf, type Article } from '../data/articles';
import { useEntry } from '../data/lists';
import { space, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { Txt } from './base';
import { cardTitleSize } from './cardTitle';
import { CuratedBadge } from './Curated';
import { Sign } from './SubjectArt';

/** The buttons over the top of an article, and the room around them. */
export const ARTICLE_BAR = 60;
/** How round the head of an article is at its foot, and the cards it comes from all around. */
export const HEAD_ROUND = 26;
/** How high its picture is. */
export const headPicture = (width: number) => Math.round(Math.min(width * 0.64, 360));

/** An article's subject, name and source, on the colour of its subject. */
export function HeadWords({
  article,
  width,
  box,
  title,
}: {
  article: Article;
  width: number;
  box?: Ref<ViewInstance>;
  title?: Ref<TextInstance>;
}) {
  const { fontScale } = useLayout();
  const { ink } = subjectLook(article.subject);
  const curated = useEntry(article.id) !== null;
  const across = Math.min(width, 700) - space.l * 2;
  // The page is for reading: its title doesn't need to shout as it does on a card.
  const { size } = cardTitleSize(article.title, across * 0.92, Math.min(fontScale, 1.3));
  const large = Math.min(size, 46);
  return (
    <View ref={box} collapsable={false} style={styles.words}>
      <View style={styles.subject}>
        <Sign subject={article.subject} size={18} color={ink} />
        <Txt kind="item" maxFontSizeMultiplier={1.3} style={{ color: ink }}>
          {article.subject}
        </Txt>
        {curated ? <CuratedBadge ink={ink} /> : null}
      </View>
      <Txt
        ref={title}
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
  );
}

const styles = StyleSheet.create({
  words: { width: '100%', maxWidth: 700, alignSelf: 'center', paddingHorizontal: space.l, paddingBottom: 22 },
  subject: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 9, rowGap: 6, minHeight: 28 },
  title: { marginTop: 10, fontWeight: '800' },
  source: { marginTop: space.m, fontWeight: '500' },
});
