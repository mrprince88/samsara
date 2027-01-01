import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { BEGUN, FINISHED, originOf, sourceOf, useIsSaved, usePartRead, type Article } from '../data/articles';
import { setSaved } from '../state/articles';
import { space } from '../theme';
import { Txt } from './base';
import { BookmarkButton } from './BookmarkButton';
import { Press } from './motion';
import { ArticleThumb } from './SubjectArt';

/** "42% read · Aeon", or when it came out for one that hasn't been begun. */
export function aboutArticle(article: Article, part: number): string {
  const source = sourceOf(article);
  if (part >= FINISHED) return `Read · ${source}`;
  if (part > BEGUN) return `${Math.round(part * 100)}% read · ${source}`;
  return originOf(article);
}

/** An article in a list. */
export const ArticleRow = memo(function ArticleRow({
  article,
  size,
  round,
  onOpen,
  end,
}: {
  article: Article;
  /** Of its picture. */
  size: number;
  round: number;
  onOpen: (article: Article) => void;
  /** Stands where its bookmark would. */
  end?: React.ReactNode;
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
      {end ?? <SaveButton article={article} />}
    </View>
  );
});

export function SaveButton({ article, ink }: { article: Article; ink?: string }) {
  const saved = useIsSaved(article.id);
  return (
    <BookmarkButton
      name={article.title}
      on={saved}
      onPress={() => setSaved(article, !saved)}
      ink={ink}
      testID="save_article"
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 10 },
  press: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 10,
    paddingLeft: space.l,
    paddingRight: 6,
  },
  words: { flex: 1, gap: space.xs },
});
