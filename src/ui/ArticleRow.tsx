import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { BEGUN, FINISHED, sayWhen, sourceOf, useIsSaved, usePartRead, type Article } from '../data/articles';
import { setSaved } from '../state/articles';
import { space, useColors } from '../theme';
import { IconButton, Txt } from './base';
import { Burst, Press } from './motion';
import { ArticleThumb } from './SubjectArt';

/** "42% read · Aeon", or when it came out for one that hasn't been begun. */
export function aboutArticle(article: Article, part: number): string {
  const source = sourceOf(article);
  if (part >= FINISHED) return `Read · ${source}`;
  if (part > BEGUN) return `${Math.round(part * 100)}% read · ${source}`;
  return `${source} · ${sayWhen(article.at)}`;
}

/** An article in a list. */
export const ArticleRow = memo(function ArticleRow({
  article,
  size,
  round,
  onOpen,
}: {
  article: Article;
  /** Of its picture. */
  size: number;
  round: number;
  onOpen: (article: Article) => void;
}) {
  const about = aboutArticle(article, usePartRead(article.id));
  return (
    <View style={styles.row}>
      <Press
        accessibilityLabel={`${article.title}. ${article.subject}. ${about}`}
        accessibilityRole="button"
        onPress={() => onOpen(article)}
        shrink={0.98}
        style={styles.press}
        testID="article_row"
      >
        <ArticleThumb article={article} size={size} round={round} />
        <View style={styles.words}>
          <Txt kind="heading" numberOfLines={3}>
            {article.title}
          </Txt>
          <Txt kind="label" numberOfLines={1} tone="muted">
            {about}
          </Txt>
        </View>
      </Press>
      <SaveButton article={article} />
    </View>
  );
});

/** The heart that keeps an article. On a card it takes the card's ink. */
export function SaveButton({ article, ink }: { article: Article; ink?: string }) {
  const colors = useColors();
  const saved = useIsSaved(article.id);
  return (
    <IconButton
      name={saved ? 'heart_filled' : 'heart'}
      label={saved ? `Remove ${article.title} from saved` : `Save ${article.title}`}
      color={ink ?? (saved ? colors.accent : colors.muted)}
      onPress={() => setSaved(article, !saved)}
      selected={saved}
      testID="save_article"
    >
      <Burst on={saved} colors={ink ? [ink] : [colors.primary, colors.accent]} reach={26} />
    </IconButton>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  press: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingLeft: 22,
    paddingRight: 6,
  },
  words: { flex: 1, gap: space.xs },
});
