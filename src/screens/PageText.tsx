import React, { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { aloudOfScan, has, pageAt, paragraphsOn, startOf, type ScanText } from '../data/scanText';
import { SelectView } from '../native';
import { useFollow, useIsAloud, useSpoken } from '../state/aloud';
import { space, useColors } from '../theme';
import { FullMessage, IconButton, Loading, Txt } from '../ui/base';
import { Heard, PAINTING, type Seen } from '../ui/BookBlock';
import { HIGH, LOW } from '../ui/follow';
import { Appear, Touch } from '../ui/motion';
import { TextSettingsButton, usePaper, useReadingType } from '../ui/reading';
import { useReadFirst } from '../ui/voice';
import { Washed, type Wash } from '../ui/Washed';

export interface TextOfPage {
  /** How many pages the book has. */
  pages: number;
  paragraphs: string[];
  /** It was read off a picture by a computer, which makes mistakes. */
  recognised?: boolean;
}

/** What a page says, in type of your own choosing, or for a screen reader to read aloud. */
export function PageText({
  fileId,
  title,
  page,
  load,
  whole,
  onPage,
  onTop,
  onPicture,
  select,
  washes,
  seen,
  aim,
  onPress,
  onPaint,
  onMove,
  onSettings,
  onHighlights,
  children,
}: {
  fileId: string;
  title: string;
  page: number;
  load: (page: number) => Promise<TextOfPage>;
  /** The text of the whole book, or of the pages that are read aloud. Those don't have to be loaded. */
  whole: ScanText | null;
  onPage: (page: number, pages: number) => void;
  /** Says which paragraph of the page is the first one in sight. */
  onTop: (paragraph: number) => void;
  /** Goes back to the pages as they were printed. */
  onPicture: () => void;
  /** For the view in which words can be chosen. */
  select: ComponentProps<typeof SelectView>;
  washes: ReadonlyMap<number, readonly Wash[]>;
  /** What's looked at while something else is read aloud. */
  seen?: Seen;
  /** A line to bring into sight: which paragraph of the book, and how far into it. */
  aim: { block: number; part: number } | null;
  onPress: (event: GestureResponderEvent) => void;
  /** Highlights a whole paragraph, for a screen reader. */
  onPaint: (block: number) => void;
  /** The page was scrolled or turned by hand. */
  onMove: () => void;
  onSettings: () => void;
  onHighlights: () => void;
  /** Stands between the text and the bar at the foot. */
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const colors = useColors();
  const letters = useReadingType();
  const { ink } = usePaper();
  const { width } = useWindowDimensions();
  const margin = Math.max(20, (width - 680) / 2);
  const scroll = useRef<ScrollViewInstance>(null);
  const [loaded, setLoaded] = useState<{ page: number; text: TextOfPage | null }>();
  const [attempt, setAttempt] = useState(0);
  const shown = useMemo(
    () =>
      whole && has(whole, page)
        ? {
            page,
            text: { pages: whole.pages, paragraphs: paragraphsOn(whole, page), recognised: whole.recognised },
          }
        : loaded,
    [whole, page, loaded],
  );
  const pages = shown?.text?.pages ?? 0;

  const wanted = whole === null || !has(whole, page);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    load(page).then(
      text => {
        if (!current) return;
        setLoaded({ page, text });
        // The next page is ready by the time it's turned to.
        if (page < text.pages) load(page + 1).catch(() => {});
      },
      () => current && setLoaded({ page, text: null }),
    );
    return () => {
      current = false;
    };
  }, [load, page, attempt, wanted]);

  const ready = shown?.page === page;
  const heading = useReadFirst(ready ? page : undefined);
  const goTo = (to: number) => {
    offset.current = 0;
    scroll.current?.scrollTo({ y: 0, animated: false });
    onTop(0);
    onPage(to, pages);
  };
  const turn = (to: number) => {
    led.current = false;
    onMove();
    goTo(to);
  };

  // While it's read aloud the page goes along with the voice, until someone turns to another one.
  const led = useRef(true);
  const height = useRef(0);
  const offset = useRef(0);
  /** Where the paragraphs stand. They're numbered through the book, so none is taken for one of another page. */
  const boxes = useRef(new Map<number, { y: number; height: number }>());
  const isAloud = useIsAloud(fileId);
  const spoken = useSpoken(fileId);
  const first = startOf(page);
  useFollow(fileId, whole && isAloud ? aloudOfScan(title, whole).words : undefined, (block, part) => {
    const at = pageAt(block);
    if (at !== page) {
      if (led.current) goTo(at);
      return;
    }
    const box = boxes.current.get(block);
    if (!box) return;
    const line = box.y + part * box.height;
    const seen = line - offset.current;
    const inSight = seen >= 0 && seen <= height.current * 0.94;
    if (inSight && seen <= height.current * LOW) led.current = true;
    else if (led.current) scroll.current?.scrollTo({ y: Math.max(0, line - height.current * HIGH), animated: true });
    else led.current = inSight;
  });
  const settle = () => {
    let top = 0;
    const isOver = ({ y, height: high }: { y: number; height: number }) => y + high <= offset.current;
    while (boxes.current.has(first + top + 1) && isOver(boxes.current.get(first + top)!)) top++;
    onTop(top);
  };

  const due = useRef<typeof aim>(null);
  /** Once the paragraph is there, the page goes to it. */
  const reach = () => {
    const box = due.current && boxes.current.get(due.current.block);
    if (!box || !height.current) return;
    const line = box.y + due.current!.part * box.height;
    due.current = null;
    if (line < height.current * 0.7) scroll.current?.scrollTo({ y: 0, animated: false });
    else scroll.current?.scrollTo({ y: line - height.current * HIGH, animated: false });
  };
  useEffect(() => {
    due.current = aim;
    if (!aim) return;
    led.current = false;
    if (pageAt(aim.block) === page) reach();
    // Only a new aim counts, not the page that's turned to afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aim]);
  // The voice passes over pages without words, and the page goes with it from the start.
  useEffect(() => {
    if (isAloud) led.current = true;
  }, [isAloud]);
  // On a page the voice isn't on, nothing steps back.
  const spokenHere = whole && spoken >= 0 && pageAt(spoken) === page ? spoken : -1;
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
          setLoaded(undefined);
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
        onLayout={e => (height.current = e.nativeEvent.layout.height)}
        onScroll={e => {
          offset.current = e.nativeEvent.contentOffset.y;
          settle();
        }}
        onScrollBeginDrag={() => {
          led.current = false;
          due.current = null;
          onMove();
        }}
        scrollEventThrottle={64}
        style={styles.flex}
        testID="page_text"
      >
        <Touch accessible={false} onPress={onPress} style={styles.fill}>
          <Appear key={page}>
            <Txt ref={heading} accessibilityRole="header" kind="label" tone="muted" style={styles.heading}>
              {place}
            </Txt>
            {shown.text.paragraphs.map((paragraph, i) => (
              <View
                key={i}
                onLayout={e => {
                  boxes.current.set(first + i, e.nativeEvent.layout);
                  if (due.current?.block === first + i) reach();
                }}
                style={styles.paragraph}
              >
                <Heard index={first + i} spoken={spokenHere} seen={seen}>
                  <Txt
                    accessibilityActions={PAINTING}
                    onAccessibilityAction={() => onPaint(first + i)}
                    style={[styles.washed, letters, { color: ink }]}
                  >
                    <Washed text={paragraph} washes={washes.get(first + i)} />
                  </Txt>
                </Heard>
              </View>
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
        </Touch>
      </ScrollView>
    );
  }
  return (
    <View style={styles.flex}>
      <SelectView
        {...select}
        onTurn={({ nativeEvent: { step } }) => {
          const to = page + step;
          if (to >= 1 && to <= pages) turn(to);
        }}
        style={styles.flex}
      >
        {body}
      </SelectView>
      {children}
      <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.s), borderColor: colors.border }]}>
        <IconButton
          name="chevron_left"
          label="Previous page"
          disabled={page <= 1}
          onPress={() => turn(page - 1)}
          testID="text_previous"
        />
        <TextSettingsButton onPress={onSettings} />
        <IconButton name="pen" label="Your highlights" onPress={onHighlights} testID="text_highlights" />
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
  /** Holding the empty foot of a short page is holding the page. */
  fill: { flexGrow: 1 },
  washed: { overflow: 'visible' },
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
