import React, { useEffect, useState, type RefObject } from 'react';
import { Image, StyleSheet, View, type ViewInstance } from 'react-native';
import { isAudioType } from '../data/mappers';
import { radius, useColors } from '../theme';
import { lookAt, useLook } from '../theme/looks';
import { Icon } from './icon';
import { DrawnCover } from './Jacket';

/** The archive is too busy at times. A picture that failed is asked for once more after this long. */
const AGAIN = 4000;
const askedAgain = new Set<string>();

export interface CoverProps {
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
  /** Told how high the picture is for its width, once it's here. */
  onShape?: (ratio: number) => void;
  /** Called when the picture won't load. True if there's another to try. */
  onFail?: () => boolean;
  /** Shows the picture even if it looks as if there's nothing on it. A page of manga is mostly white. */
  plainToo?: boolean;
  /** Where books and recordings are side by side, a recording has headphones on it. */
  signed?: boolean;
  /** For a picture that's already on the screen somewhere else. */
  instant?: boolean;
  /** How large it is there. The phone has it ready at that size, and it's shown until there's a sharper one. */
  stands?: { width: number; height: number };
}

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
  stands,
  onShape,
  onFail,
  plainToo,
  signed,
}: CoverProps) {
  const colors = useColors();
  const look = useLook(uri);
  // Remembering which address failed, not just that one did, keeps recycled rows honest.
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!failed || askedAgain.has(failed)) return;
    const timer = setTimeout(() => {
      askedAgain.add(failed);
      Image.prefetch(failed).then(
        () => setFailed(now => (now === failed ? null : now)),
        () => {},
      );
    }, AGAIN);
    return () => clearTimeout(timer);
  }, [failed]);
  const drawn = !uri || failed === uri || (look === 'plain' && !plainToo);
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
          <DrawnCover
            uri={uri}
            title={title}
            creator={creator}
            audio={isAudioType(mediaType)}
            width={width}
            height={height}
          />
        ) : (
          <>
            {stands && uri ? (
              <Image
                accessibilityIgnoresInvertColors
                fadeDuration={0}
                resizeMethod="resize"
                resizeMode="cover"
                source={{ uri }}
                style={[
                  styles.ready,
                  {
                    width: stands.width,
                    height: stands.height,
                    transform: [{ scaleX: width / stands.width }, { scaleY: height / stands.height }],
                  },
                ]}
              />
            ) : null}
            <Image
              accessibilityIgnoresInvertColors
              fadeDuration={instant ? 0 : 200}
              onError={() => {
                if (!onFail?.()) setFailed(uri);
              }}
              onLoad={({ nativeEvent: { source } }) => {
                // A view that's used again may still hear of the picture it had before.
                if (source?.uri === uri && source.width > 0) onShape?.(source.height / source.width);
                if (!look && !plainToo) lookAt(uri);
              }}
              resizeMethod="resize"
              resizeMode="cover"
              source={{ uri }}
              style={{ width, height }}
            />
          </>
        )}
      </View>
      {signed && isAudioType(mediaType) ? (
        <View style={styles.sign}>
          <Icon name="audio" size={17} color="#FFFFFF" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The hairline keeps a dark cover from dissolving into the page.
  cover: { flex: 1, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  ready: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
  // Dark enough to be seen on a white cover.
  sign: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    backgroundColor: '#141210D9',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
