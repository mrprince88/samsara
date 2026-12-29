import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space, useColors } from '../theme';
import { FullMessage, IconButton, Loading, Txt } from '../ui/base';
import { Appear } from '../ui/motion';
import { usePaper, useReadingType } from '../ui/reading';
import { useReadFirst } from '../ui/voice';

export interface TextOfPage {
  /** How many pages the book has. */
  pages: number;
  paragraphs: string[];
  /** It was read off a picture by a computer, which makes mistakes. */
  recognised?: boolean;
}

/** What a page says, in type of your own choosing, or for a screen reader to read aloud. */
export function PageText({
  page,
  load,
  onPage,
  onPicture,
}: {
  page: number;
  load: (page: number) => Promise<TextOfPage>;
  onPage: (page: number, pages: number) => void;
  /** Goes back to the pages as they were printed. */
  onPicture: () => void;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const letters = useReadingType();
  const { ink } = usePaper();
  const { width } = useWindowDimensions();
  const margin = Math.max(20, (width - 680) / 2);
  const scroll = useRef<ScrollViewInstance>(null);
  const [shown, setShown] = useState<{ page: number; text: TextOfPage | null }>();
  const [attempt, setAttempt] = useState(0);
  const pages = shown?.text?.pages ?? 0;

  useEffect(() => {
    let current = true;
    load(page).then(
      text => {
        if (!current) return;
        setShown({ page, text });
        // The next page is ready by the time it's turned to.
        if (page < text.pages) load(page + 1).catch(() => {});
      },
      () => current && setShown({ page, text: null }),
    );
    return () => {
      current = false;
    };
  }, [load, page, attempt]);

  const ready = shown?.page === page;
  const heading = useReadFirst(ready ? page : undefined);
  const turn = (to: number) => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    onPage(to, pages);
  };
  const place = pages > 0 ? `Page ${page} of ${pages}` : `Page ${page}`;

  let body;
  if (!ready) body = <Loading />;
  else if (!shown.text) {
    body = (
      <FullMessage
        icon="text"
        title="No text for this page"
        text="It couldn't be loaded, or the archive has none. The printed page may still open."
        action="Try again"
        onAction={() => {
          setShown(undefined);
          setAttempt(n => n + 1);
        }}
        second="Show the printed page"
        onSecond={onPicture}
      />
    );
  } else {
    body = (
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ paddingHorizontal: margin, paddingTop: space.m, paddingBottom: space.xl }}
        style={styles.flex}
        testID="page_text"
      >
        <Appear key={page}>
          <Txt ref={heading} accessibilityRole="header" kind="label" tone="muted" style={styles.heading}>
            {place}
          </Txt>
          {shown.text.paragraphs.map((paragraph, i) => (
            <Txt key={i} selectable style={[styles.paragraph, letters, { color: ink }]}>
              {paragraph}
            </Txt>
          ))}
          {shown.text.paragraphs.length === 0 ? (
            <Txt tone="muted" style={styles.empty}>
              Nothing is written on this page.
            </Txt>
          ) : shown.text.recognised ? (
            <Txt kind="small" tone="muted" style={styles.empty}>
              Read from the scan by a computer, so some words may be wrong.
            </Txt>
          ) : null}
        </Appear>
      </ScrollView>
    );
  }
  return (
    <View style={styles.flex}>
      <View style={styles.flex}>{body}</View>
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.s), borderColor: colors.border }]}>
        <IconButton
          name="chevron_left"
          label="Previous page"
          disabled={page <= 1}
          onPress={() => turn(page - 1)}
          testID="text_previous"
        />
        <Txt importantForAccessibility="no" kind="label" tone="muted" testID="text_place">
          {pages > 0 ? `${page} / ${pages}` : page}
        </Txt>
        <IconButton
          name="chevron_right"
          label="Next page"
          disabled={pages > 0 && page >= pages}
          onPress={() => turn(page + 1)}
          testID="text_next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  heading: { marginBottom: space.m },
  paragraph: { marginBottom: space.m },
  empty: { marginTop: space.l },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.m,
    paddingTop: space.s,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
