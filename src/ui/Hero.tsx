import React, { useRef, type ReactNode } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isAudioType } from '../data/mappers';
import type { Item } from '../data/types';
import { space, useColors, useLayout } from '../theme';
import { useLook } from '../theme/looks';
import { Txt } from './base';
import { Cover } from './Cover';
import { coverPlace, pageCorners, useInFlight } from './flight';
import { Glow } from './Glow';
import { Hinged } from './Hinged';
import { Appear, glideTo, isStill } from './motion';
import { Pile } from './Pile';
import { useReadFirst } from './voice';

/** The cover in its own light, with what there is to know beside it, the title under it, and whatever goes under that. */
export function Hero({
  book,
  facts,
  scroll,
  onTitle,
  children,
}: {
  book: Item;
  /** Null until they're known. */
  facts: readonly [value: string, name: string][] | null;
  scroll: Animated.Value;
  onTitle: (end: number) => void;
  children?: ReactNode;
}) {
  const { width, wide } = useLayout();
  const insets = useSafeAreaInsets();
  const audio = isAudioType(book.mediaType);
  const place = coverPlace(wide ? 420 : width, insets, audio);
  const arriving = useInFlight(book.itemId);
  const first = useReadFirst(book.itemId);
  const leaving = { inputRange: [0, place.height], extrapolate: 'clamp' } as const;
  const long = book.title.length;
  const size = long > 70 ? 25 : long > 34 ? 29 : 35;
  return (
    <View style={{ paddingTop: place.y }}>
      {wide ? null : audio ? (
        <Backdrop uri={book.coverArt} height={place.y + place.height + 250} />
      ) : (
        <Glow height={place.y + place.height + 170} />
      )}
      <View style={styles.top}>
        <View style={arriving && styles.hidden}>
          <Animated.View
            // It fades as one picture. Otherwise the shapes of a drawn cover would show through each other.
            needsOffscreenAlphaCompositing
            style={[
              styles.standing,
              {
                opacity: scroll.interpolate({ ...leaving, outputRange: [1, 0.2] }),
                transform: [{ scale: scroll.interpolate({ ...leaving, outputRange: [1, 0.76] }) }],
              },
            ]}
          >
            {book.issues === undefined ? null : (
              <Pile uri={book.coverArt} width={place.width} round={pageCorners(false)} large hidden={arriving} />
            )}
            <Hinged itemId={book.itemId} width={place.width} height={place.height} round={pageCorners(audio)}>
              <Cover
                uri={book.coverArt}
                width={place.width}
                height={place.height}
                mediaType={book.mediaType}
                title={book.title}
                creator={book.creator}
                round={pageCorners(audio)}
                shadow
              />
            </Hinged>
          </Animated.View>
        </View>
        {facts ? (
          <View style={styles.facts}>
            {facts.map(([value, name], i) => (
              <Appear key={name} delay={80 + i * 60}>
                <View accessible accessibilityLabel={`${name}: ${value}`}>
                  <Txt
                    adjustsFontSizeToFit
                    kind="title"
                    maxFontSizeMultiplier={1.3}
                    minimumFontScale={0.6}
                    numberOfLines={1}
                  >
                    {value}
                  </Txt>
                  <Txt
                    adjustsFontSizeToFit
                    kind="small"
                    maxFontSizeMultiplier={1.5}
                    minimumFontScale={0.7}
                    numberOfLines={1}
                    tone="muted"
                  >
                    {name}
                  </Txt>
                </View>
              </Appear>
            ))}
          </View>
        ) : null}
      </View>
      <View onLayout={e => onTitle(e.nativeEvent.layout.y + e.nativeEvent.layout.height)} style={styles.titleBox}>
        <Appear delay={60}>
          <Txt
            ref={first}
            accessibilityRole="header"
            kind="display"
            style={{ fontSize: size, lineHeight: Math.round(size * 1.24) }}
            testID="item_title"
          >
            {book.title}
          </Txt>
        </Appear>
      </View>
      <Appear delay={110} style={styles.under}>
        {children}
      </Appear>
    </View>
  );
}

/** A recording's cover, out of focus, fills the top of its page. */
function Backdrop({ uri, height }: { uri: string; height: number }) {
  const { background, dark } = useColors();
  const plain = useLook(uri) === 'plain';
  const shown = useRef(new Animated.Value(0)).current;
  if (plain) return <Glow height={height} />;
  return (
    <View pointerEvents="none" style={[styles.backdrop, { height }]}>
      <Glow height={height} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]}>
        <Image
          accessibilityIgnoresInvertColors
          blurRadius={24}
          onLoad={() => glideTo(shown, dark ? 0.5 : 0.4, isStill() ? 0 : 420)}
          resizeMode="cover"
          source={{ uri }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundImage: `linear-gradient(180deg, ${background}73 0%, ${background}99 45%, ${background}E0 76%, ${background} 100%)`,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'flex-end', gap: 26, paddingHorizontal: space.l },
  hidden: { opacity: 0 },
  // It shrinks towards the title, not away from it.
  standing: { transformOrigin: 'bottom left' },
  facts: { flex: 1, gap: 15, paddingBottom: 2 },
  titleBox: { marginTop: 26, paddingHorizontal: space.l, maxWidth: 640 },
  under: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: space.gutter,
    paddingHorizontal: space.l,
    maxWidth: 640,
  },
  backdrop: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
});
