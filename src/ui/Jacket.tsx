import React, { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { TEXT } from '../theme';
import { jacketOf, motifOf, type Jacket as Colours, type Motif } from '../theme/jackets';

/** How wide an average letter is, for its size. */
const LETTER = 0.57;

/** The largest type that keeps the longest word whole and the title within its lines. */
export function fitTitle(title: string, across: number, most: number, lines: number): { size: number; lines: number } {
  const words = title.split(/\s+/);
  const longest = Math.max(...words.map(word => word.length));
  let size = Math.min(most, across / (longest * LETTER));
  for (;;) {
    const needed = linesOf(words, Math.floor(across / (size * LETTER)));
    if (needed <= lines || size <= most * 0.5) return { size, lines: Math.min(needed, lines) };
    size *= 0.93;
  }
}

function linesOf(words: string[], letters: number): number {
  let lines = 1;
  let used = 0;
  for (const { length } of words) {
    if (used > 0 && used + 1 + length > letters) {
      lines++;
      used = length;
    } else used += (used > 0 ? 1 : 0) + length;
  }
  return lines;
}

/**
 * The cover drawn for a book that came without one: its title in heavy type over one large, simple shape. Small
 * enough that the title couldn't be read, it's the shape alone.
 */
export const Jacket = memo(function Jacket({
  seed,
  title,
  creator,
  audio,
  width,
  height,
}: {
  /** Decides the colours and the shape, so a book looks the same wherever it's shown. */
  seed: string;
  title?: string;
  creator?: string | null;
  audio: boolean;
  width: number;
  height: number;
}) {
  const colours = jacketOf(seed);
  const worded = title !== undefined && title !== '' && width >= 88;
  const inset = Math.round(width * 0.085);
  const square = height < width * 1.2;
  const { size, lines } = fitTitle(title ?? '', width - inset * 2, width * 0.135, square ? 3 : 5);
  const small = Math.max(10, width * 0.068);
  const words = worded ? inset + lines * size * 1.08 + (creator ? small * 1.9 : 0) : 0;
  return (
    <View style={[styles.jacket, { width, height, backgroundColor: colours.ground }]}>
      <View style={[styles.art, { top: words + width * 0.05 }]}>
        <Art motif={motifOf(seed, audio)} colours={colours} width={width} height={height - words - width * 0.05} />
      </View>
      {worded ? (
        <View style={{ padding: inset }}>
          <Text
            allowFontScaling={false}
            numberOfLines={lines}
            style={[styles.title, { color: colours.ink, fontSize: size, lineHeight: size * 1.08 }]}
          >
            {title}
          </Text>
          {creator ? (
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.creator, { color: colours.ink, fontSize: small, marginTop: small * 0.5 }]}
            >
              {creator}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

/** A disc, by its middle. */
const disc = (x: number, y: number, across: number, backgroundColor: string) => ({
  position: 'absolute' as const,
  left: x - across / 2,
  top: y - across / 2,
  width: across,
  height: across,
  borderRadius: across / 2,
  backgroundColor,
});

function Art({
  motif,
  colours,
  width: w,
  height: h,
}: {
  motif: Motif;
  colours: Colours;
  width: number;
  height: number;
}) {
  const { ground, shape, second } = colours;
  const room = Math.min(w, h * 1.15);
  switch (motif) {
    case 'sun':
      return (
        <>
          <View style={disc(w / 2, h, Math.min(w * 1.12, h * 1.7), shape)} />
          <View style={disc(w / 2, h, Math.min(w * 0.62, h), second)} />
        </>
      );
    case 'rings':
      return [1.75, 1.35, 0.95, 0.55].map((part, i) => (
        <View key={part} style={disc(w, h, room * part, [shape, ground, second, ground][i])} />
      ));
    case 'moon':
      return (
        <>
          <View style={disc(w * 0.62, h * 0.52, room * 0.72, shape)} />
          <View style={disc(w * 0.62 - room * 0.2, h * 0.52 - room * 0.12, room * 0.6, ground)} />
          <View style={disc(w * 0.24, h * 0.78, room * 0.1, second)} />
        </>
      );
    case 'steps':
      return [0, 1, 2, 3].map(i => {
        const tall = (h * 0.9 * (i + 1)) / 4;
        return (
          <View
            key={i}
            style={[
              styles.piece,
              { left: (w * i) / 4, width: w / 4 + 1, height: tall },
              { backgroundColor: i % 2 ? second : shape },
            ]}
          />
        );
      });
    case 'arch':
      return [0.86, 0.58, 0.3].map((part, i) => {
        const across = w * part;
        return (
          <View
            key={part}
            style={[
              styles.piece,
              {
                left: (w - across) / 2,
                width: across,
                height: Math.min(h * (0.35 + part * 0.62), across * 1.3),
                borderTopLeftRadius: across / 2,
                borderTopRightRadius: across / 2,
                backgroundColor: [shape, ground, second][i],
              },
            ]}
          />
        );
      });
    case 'bars':
      return [0.35, 0.7, 0.5, 0.95, 0.6, 0.8, 0.4].map((part, i) => {
        const each = w / 7;
        return (
          <View
            key={i}
            style={[
              styles.piece,
              {
                left: i * each + each * 0.2,
                width: each * 0.6,
                height: h * 0.82 * part,
                borderTopLeftRadius: each * 0.3,
                borderTopRightRadius: each * 0.3,
                backgroundColor: i % 3 === 1 ? second : shape,
              },
            ]}
          />
        );
      });
  }
}

const styles = StyleSheet.create({
  jacket: { overflow: 'hidden' },
  art: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  piece: { position: 'absolute', bottom: 0 },
  title: { fontFamily: TEXT, fontWeight: '800', letterSpacing: -0.5, includeFontPadding: false },
  creator: { fontFamily: TEXT, fontWeight: '600', opacity: 0.86, includeFontPadding: false },
});
