import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import type { Block } from '../data/epub';
import { Device } from '../native';
import { space, useColors } from '../theme';
import { Txt } from './base';
import { Code } from './Code';
import { Linked } from './Linked';
import { glideTo } from './motion';
import { usePaper, useReadingType } from './reading';
import { useReadFirst } from './voice';
import { Washed, type Wash } from './Washed';

/** The blank above and below each kind of block. */
export const BLANK: Record<Block['type'], [above: number, below: number]> = {
  heading: [space.l, space.s],
  text: [space.s, space.s],
  code: [space.m, space.m],
  image: [space.m, space.m],
  rule: [space.l, space.l],
};

const pictureOf = (dir: string, path: string) =>
  path.startsWith('https://') ? path : `${dir}/${path.split('/').map(encodeURIComponent).join('/')}`;

/** How large each picture is. One that can't be read has no size, and isn't shown. */
const sizes = new Map<string, { width: number; height: number }>();

function askSize(uri: string): Promise<{ width: number; height: number }> {
  const known = sizes.get(uri);
  if (known) return Promise.resolve(known);
  return new Promise(resolve => {
    const answer = (width: number, height: number) => {
      const box = { width, height };
      sizes.set(uri, box);
      resolve(box);
    };
    Image.getSize(uri, answer, () => answer(0, 0));
  });
}

/** Once it's known how large the pictures are, a page can be laid out for good. Those on a slow server aren't waited for. */
export async function askSizes(blocks: readonly Block[], dir: string) {
  const asked = blocks.flatMap(block => (block.type === 'image' ? [askSize(pictureOf(dir, block.path))] : []));
  if (asked.length === 0) return;
  await Promise.race([Promise.all(asked), new Promise<void>(resolve => setTimeout(resolve, 4000))]);
}

/** Where someone landed after a jump. Another `time` is another jump, and `wait` is how long until the page is there. */
export interface Landed {
  block: number;
  time: number;
  wait?: number;
}

/** A paragraph, a heading, a picture or a line across, as the reader has chosen to see them. */
export function BlockView({
  block,
  dir,
  width,
  tallest,
  washes,
  readFirst,
  onPaint,
  onFollow,
}: {
  block: Block;
  dir: string;
  width: number;
  tallest?: number;
  /** What's highlighted of it. */
  washes?: readonly Wash[];
  /** A screen reader starts here, and again whenever this changes. */
  readFirst?: Landed;
  /** Given with a screen reader on, which can't hold a word: highlights the whole of it. */
  onPaint?: () => void;
  /** Somewhere a link leads. Without it they're only words. */
  onFollow?: (href: string) => void;
}) {
  const colors = useColors();
  const { ink } = usePaper();
  const { fontFamily, fontSize, lineHeight } = useReadingType();
  const first = useReadFirst(readFirst?.time, readFirst?.wait);
  const words =
    'links' in block && block.links && onFollow ? (
      <Linked text={block.text} links={block.links} onFollow={onFollow} />
    ) : 'text' in block ? (
      <Washed text={block.text} washes={washes} />
    ) : null;
  const painting = onPaint && { accessibilityActions: PAINTING, onAccessibilityAction: onPaint };
  switch (block.type) {
    case 'heading':
      return (
        <Txt
          ref={first}
          {...painting}
          accessibilityRole="header"
          style={[
            styles.heading,
            { fontFamily, color: ink, fontSize: fontSize * 1.35, lineHeight: Math.round(lineHeight * 1.25) },
          ]}
        >
          {words}
        </Txt>
      );
    case 'text':
      return (
        <Txt
          ref={first}
          {...painting}
          style={[styles.paragraph, washes && styles.washed, { fontFamily, fontSize, lineHeight, color: ink }]}
        >
          {words}
        </Txt>
      );
    case 'code':
      return <Code text={block.text} style={styles.code} />;
    case 'image':
      return (
        <>
          <Picture uri={pictureOf(dir, block.path)} alt={block.alt} width={width} tallest={tallest} />
          {block.caption ? (
            // Not part of the book's text, so nothing in it can be chosen.
            <Txt kind="label" nativeID="caption" style={[styles.caption, { color: ink }]}>
              {block.caption}
            </Txt>
          ) : null}
        </>
      );
    case 'rule':
      return <View style={[styles.rule, { backgroundColor: colors.border }]} />;
  }
}

export const PAINTING = [{ name: 'highlight', label: 'Highlight this paragraph' }];

export type Seen = readonly [first: number, last: number];

/** While one block is read aloud, the others step back. By its number the phone can tell which one a finger is on. */
export function Heard({
  index,
  spoken,
  seen,
  children,
}: {
  index: number;
  spoken: number;
  /** The first and the last that are looked at meanwhile: something was found or chosen there. */
  seen?: Seen;
  children: ReactNode;
}) {
  const lit = spoken < 0 || spoken === index || (seen !== undefined && seen[0] <= index && index <= seen[1]);
  const light = useRef(new Animated.Value(lit ? 1 : FAINT)).current;
  const was = useRef(lit);
  useEffect(() => {
    if (was.current === lit) return;
    was.current = lit;
    glideTo(light, lit ? 1 : FAINT, 320);
  }, [light, lit]);
  return (
    <Animated.View nativeID={String(index)} style={{ opacity: light }}>
      {children}
    </Animated.View>
  );
}
const FAINT = 0.4;

/** Which pictures are drawn in ink. Asked once for each. */
const drawings = new Map<string, boolean>();

function useDrawing(uri: string) {
  const [asked, setAsked] = useState(() => ({ uri, drawn: drawings.get(uri) }));
  useEffect(() => {
    let current = true;
    const known = drawings.get(uri);
    (known === undefined ? Device.isDrawing(uri) : Promise.resolve(known)).then(drawn => {
      drawings.set(uri, drawn);
      if (current) setAsked({ uri, drawn });
    });
    return () => {
      current = false;
    };
  }, [uri]);
  return asked.uri === uri && asked.drawn === true;
}

/**
 * A light drawing in ink keeps to the paper it's on: its white disappears into it, and on dark paper the ink turns
 * light. A photograph, a painting or a dense engraving stays as it is: faces make strange negatives.
 */
function Picture({ uri, alt, width, tallest }: { uri: string; alt?: string; width: number; tallest?: number }) {
  const [size, setSize] = useState(() => ({ uri, box: sizes.get(uri) }));
  const paper = usePaper();
  const drawn = useDrawing(uri);
  useEffect(() => {
    let current = true;
    askSize(uri).then(box => current && setSize({ uri, box }));
    return () => {
      current = false;
    };
  }, [uri]);
  const known = size.uri === uri ? size.box : undefined;
  if (known?.width === 0) return null;
  const widest = known && tallest ? Math.min(width, (tallest * known.width) / known.height) : width;
  const shown = known ? Math.min(widest, known.width * 1.5) : width;
  const height = known ? (shown * known.height) / known.width : 200;
  return (
    <View style={[styles.picture, { width: shown, height, backgroundColor: paper.color }]}>
      <Image
        source={{ uri }}
        resizeMode="contain"
        accessible={alt !== ''}
        accessibilityRole="image"
        accessibilityLabel={alt || 'Picture'}
        importantForAccessibility={alt === '' ? 'no' : 'yes'}
        style={[
          { width: shown, height },
          drawn ? (paper.dark ? styles.inkOnDark : styles.inkOnLight) : paper.dark && styles.dimmed,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { marginTop: BLANK.heading[0], marginBottom: BLANK.heading[1], textAlign: 'center' },
  // An even left edge and even gaps between words are easier to follow than two straight sides.
  paragraph: { marginVertical: BLANK.text[0] },
  code: { marginVertical: BLANK.code[0] },
  /** A wash reaches a little past its letters. */
  washed: { overflow: 'visible' },
  picture: { alignSelf: 'center', marginVertical: BLANK.image[0] },
  caption: { marginTop: -space.xs, marginBottom: space.gutter, opacity: 0.8 },
  inkOnDark: { filter: [{ grayscale: 1 }, { invert: 1 }, { sepia: 0.45 }], mixBlendMode: 'screen', opacity: 0.92 },
  inkOnLight: { mixBlendMode: 'multiply' },
  dimmed: { filter: [{ brightness: 0.86 }] },
  rule: { height: 1, marginVertical: BLANK.rule[0], marginHorizontal: '30%' },
});
