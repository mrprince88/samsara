import { FlashList } from '@shopify/flash-list';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { sayMinutes } from '../data/place';
import { sayClock } from '../data/text';
import { Player } from '../native';
import { heardIn, usePlayer, usePosition, type Track } from '../state/player';
import { space, useColors } from '../theme';
import { Icon, Txt } from './base';
import { Bars } from './Bars';
import { Choice } from './Choice';
import { Sheet, SHEET_SIDE, SheetTitle } from './overlay';

/** More than this fill the sheet, and only those in sight are drawn. */
const LONG = 12;

/** What the parts of what's playing are called. Nobody knows where the chapters of a scan begin. */
export const usePartsName = () =>
  usePlayer(s => (s.queue.tracks[0]?.episode ? 'Episodes' : s.queue.aloud?.pages ? 'Pages' : 'Chapters'));

/** The parts of what's playing, from the button at the top of the player. */
export function ChaptersSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const count = usePlayer(s => s.queue.tracks.length);
  const index = usePlayer(s => s.index);
  const name = usePartsName();
  return (
    <Sheet visible={visible} onClose={onClose} tall={count > LONG}>
      <View style={styles.head}>
        <SheetTitle>{name}</SheetTitle>
        <Txt kind="label" tone="muted">
          {index + 1} of {count}
          {count > 0 ? <BookLeft /> : null}
        </Txt>
      </View>
      <Chapters onChosen={onClose} scrolls={count > LONG} />
    </Sheet>
  );
}

export function Chapters({ onChosen, scrolls }: { onChosen?: () => void; scrolls: boolean }) {
  const insets = useSafeAreaInsets();
  const tracks = usePlayer(s => s.queue.tracks);
  const index = usePlayer(s => s.index);
  const speed = usePlayer(s => s.speed);
  const position = usePosition(15_000);
  const [first] = tracks;
  // It's looked up when the list opens, and nothing in it is heard to its end while it's open but the one playing.
  const heard = useMemo(() => (first?.episode ? heardIn(first.itemId) : null), [first]);
  const rowOf = (track: Track, i: number) => (
    <Chapter
      key={track.id}
      track={track}
      index={i}
      left={i === index ? Math.max(0, track.seconds - position / 1000) / speed : null}
      // A book is heard from its beginning. Episodes are heard in any order, and marked one by one.
      heard={heard ? heard.get(track.id) === -1 : i < index}
      onPress={() => {
        if (i !== index) Player.skipTo(i);
        onChosen?.();
      }}
    />
  );
  if (!scrolls) return tracks.map(rowOf);
  return (
    <FlashList
      contentContainerStyle={{ paddingHorizontal: SHEET_SIDE, paddingBottom: insets.bottom + space.l }}
      data={tracks}
      extraData={index + position}
      initialScrollIndex={Math.max(0, index - 3)}
      keyExtractor={track => track.id}
      renderItem={({ item, index: i }) => rowOf(item, i)}
      style={styles.list}
      testID="player_queue"
    />
  );
}

function Chapter({
  track,
  index,
  left,
  heard,
  onPress,
}: {
  track: Track;
  index: number;
  /** Seconds to go in the one that's playing, at this speed. */
  left: number | null;
  heard: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const current = left !== null;
  const number = track.number ?? index + 1;
  return (
    <Choice
      title={track.title}
      note={
        track.seconds <= 0
          ? undefined
          : left === null
          ? sayMinutes(track.seconds / 60)
          : `${sayMinutes(left / 60)} left`
      }
      mark={
        current ? (
          <Bars color={colors.onPrimarySoft} />
        ) : heard ? (
          <Icon name="check" size={18} color={colors.accent} />
        ) : (
          <Txt kind="label" tone="muted" maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.number}>
            {number}
          </Txt>
        )
      }
      selected={current}
      quiet={heard}
      label={[
        `${current ? 'Now playing, part' : heard ? 'Heard, part' : 'Part'} ${number}`,
        track.title,
        track.seconds > 0 ? sayClock(track.seconds) : '',
      ]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      testID="queue_row"
    />
  );
}

/** How long the whole book still takes at this speed. Not for a show, which nobody hears in one go. */
function BookLeft() {
  const tracks = usePlayer(s => s.queue.tracks);
  const index = usePlayer(s => s.index);
  const speed = usePlayer(s => s.speed);
  const position = usePosition(15_000);
  if (tracks[0].episode || tracks.some(track => track.seconds <= 0)) return null;
  const rest = tracks.slice(index).reduce((sum, track) => sum + track.seconds, 0) - position / 1000;
  return ` · ${sayMinutes(Math.max(0, rest) / 60 / speed)} left`;
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: space.s },
  // The rows reach further out than the sheet's title, and a list cuts off what's outside.
  list: { flex: 1, marginHorizontal: -SHEET_SIDE },
  // A hundred and more is wider than its place.
  number: { marginHorizontal: -8 },
});
