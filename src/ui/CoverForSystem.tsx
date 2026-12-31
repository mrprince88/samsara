import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { artOf, makeArt, showArt, useCurrentTrack, type Track } from '../state/player';
import { lookAt } from '../theme/looks';
import { DrawnCover } from './Jacket';

/** About as wide as in the player, so that the words on it break the same way. */
const WIDTH = 320;
const ID = 'cover_for_system';

/**
 * The system's playback controls show a picture, and can't draw a cover as the app does. So where a drawn one is in the
 * player, it's rendered once more where nobody sees it, and a picture is made of that. It's kept for the next time.
 */
export function CoverForSystem() {
  const track = useCurrentTrack();
  const [drawing, setDrawing] = useState<Track | null>(null);
  // Every track of a book has the same cover.
  const cover = track && `${track.itemId}\n${track.cover}`;
  useEffect(() => {
    if (!track) return;
    let isOver = false;
    lookAt(track.cover).then(look => {
      // One that doesn't load is drawn in the player too.
      if (isOver || (look && look !== 'plain')) return;
      const art = artOf(track);
      if (art) showArt(track.itemId, art);
      else setDrawing(track);
    });
    return () => {
      isOver = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cover]);
  useEffect(() => {
    if (!drawing) return;
    makeArt(drawing, ID).then(art => {
      showArt(drawing.itemId, art);
      setDrawing(now => (now === drawing ? null : now));
    });
  }, [drawing]);
  if (!drawing) return null;
  return (
    <View
      key={drawing.cover}
      accessibilityElementsHidden
      collapsable={false}
      importantForAccessibility="no-hide-descendants"
      nativeID={ID}
      style={styles.away}
    >
      <DrawnCover
        uri={drawing.cover}
        title={drawing.album}
        creator={drawing.artist}
        audio
        width={WIDTH}
        height={WIDTH}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  away: { position: 'absolute', left: -WIDTH * 4, top: 0, width: WIDTH, height: WIDTH, pointerEvents: 'none' },
});
