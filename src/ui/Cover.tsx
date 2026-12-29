import React, { useState, type RefObject } from 'react';
import { Image, StyleSheet, View, type ViewInstance } from 'react-native';
import { isAudioType } from '../data/mappers';
import { radius, useColors } from '../theme';
import { wordsOn } from '../theme/jackets';
import { lookAt, useLook } from '../theme/looks';
import { Jacket } from './Jacket';

/** A book's cover, or the jacket drawn for it when its own is missing or has nothing on it. */
export function Cover({
  uri,
  width,
  height,
  mediaType,
  title,
  creator,
  round = radius.s,
  shadow,
  box,
  instant,
}: {
  uri: string | null;
  width: number;
  height: number;
  mediaType?: string | null;
  /** Written on the jacket that's drawn for a book whose own cover is missing or blank. */
  title?: string;
  creator?: string | null;
  round?: number;
  /** Lifts a large cover off the page. */
  shadow?: boolean;
  /** To find out where on the screen it is. */
  box?: RefObject<ViewInstance | null>;
  /** For a picture that's already on the screen somewhere else. */
  instant?: boolean;
}) {
  const colors = useColors();
  const look = useLook(uri);
  // Remembering which address failed, not just that one did, keeps recycled rows honest.
  const [failed, setFailed] = useState<string | null>(null);
  const drawn = !uri || failed === uri || look === 'plain';
  const words = uri ? wordsOn(uri) : undefined;
  return (
    <View
      ref={box}
      // Whatever the cover belongs to already says its name.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { width, height, borderRadius: round, backgroundColor: colors.raised },
        shadow && { boxShadow: `0px 18px 44px ${colors.dark ? '#000000A6' : '#00000040'}` },
      ]}
    >
      <View style={[styles.cover, { borderRadius: round, borderColor: colors.dark ? '#FFFFFF1F' : '#0000001F' }]}>
        {drawn ? (
          <Jacket
            seed={uri ?? title ?? ''}
            // A small one has no title, as there's no room for it.
            title={title && (words ?? title)}
            creator={words === undefined ? creator : null}
            audio={isAudioType(mediaType)}
            width={width}
            height={height}
          />
        ) : (
          <Image
            accessibilityIgnoresInvertColors
            fadeDuration={instant ? 0 : 200}
            onError={() => setFailed(uri)}
            onLoad={() => {
              if (!look) lookAt(uri);
            }}
            resizeMethod="resize"
            resizeMode="cover"
            source={{ uri }}
            style={{ width, height }}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The hairline keeps a dark cover from dissolving into the page.
  cover: { flex: 1, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
});
