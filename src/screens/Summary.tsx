import { useRoute } from '@react-navigation/native';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import { useDetail } from '../data/library';
import { loadSummary } from '../data/summary';
import { openSearch } from '../nav/actions';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { CoverTheme, space } from '../theme';
import { FullMessage, Loading, Txt } from '../ui/base';
import { useDockSpace } from '../ui/dock';
import { Touch } from '../ui/motion';
import { Screen, PageTop } from '../ui/screen';

export function SummaryScreen() {
  const { itemId } = useRoute<Route<'Summary'>>().params;
  const detail = useDetail(itemId);
  const bottom = useDockSpace();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const known = detail !== null;

  useEffect(() => {
    if (!detail) return;
    const controller = new AbortController();
    loadSummary(detail, setText, controller.signal).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    });
    return () => controller.abort();
    // The book's details may refresh while the summary is being written; that mustn't restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemId, known]);

  useBookInView(itemId, detail?.coverArt);
  return (
    <CoverTheme itemId={itemId} cover={detail?.coverArt}>
      <Screen glow={420}>
        <PageTop title="Summary" />
        {error && !text ? (
          <FullMessage icon="sparkle" title="No summary" text={error} />
        ) : !text ? (
          <Loading />
        ) : (
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
            <Txt kind="display">{detail?.title}</Txt>
            {detail?.creator ? (
              <Touch accessibilityRole="link" onPress={() => openSearch(detail.creators[0], 'author')}>
                <Txt tone="muted">{detail.creator}</Txt>
              </Touch>
            ) : null}
            <Markdown text={text} />
          </ScrollView>
        )}
      </Screen>
    </CoverTheme>
  );
}

/** The part of Markdown a summary uses: headings, lists, bold and italics. */
function Markdown({ text }: { text: string }) {
  return text
    .split(/\n+/)
    .filter(line => line.trim())
    .map((line, i) => {
      const heading = /^#{1,6}\s+(.*)/.exec(line);
      if (heading) {
        return (
          <Txt key={i} accessibilityRole="header" kind="title" style={styles.heading}>
            {heading[1].replace(/\*/g, '')}
          </Txt>
        );
      }
      const item = /^\s*(?:[-*]|\d+\.)\s+(.*)/.exec(line);
      return (
        <Txt key={i} style={item ? styles.item : undefined}>
          {item ? '•  ' : ''}
          {(item ? item[1] : line).split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, n) =>
            part.startsWith('**') ? (
              <Text key={n} style={styles.bold}>
                {part.slice(2, -2)}
              </Text>
            ) : part.startsWith('*') ? (
              <Text key={n} style={styles.italic}>
                {part.slice(1, -1)}
              </Text>
            ) : (
              part
            ),
          )}
        </Txt>
      );
    });
}

const styles = StyleSheet.create({
  content: { padding: space.l, paddingTop: space.m, gap: space.m },
  heading: { marginTop: space.m },
  item: { paddingLeft: space.m },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
});
