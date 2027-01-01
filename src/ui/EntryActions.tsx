import React, { useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { KIND, nuvioLink, playsAt } from '../data/entryLook';
import { itemsById } from '../data/library';
import { useCopies, useEntry, type Placed } from '../data/lists';
import { Player } from '../native';
import { useHasNuvio } from '../state/nuvio';
import { canResume, usePlayer } from '../state/player';
import { playNow, readOn } from '../state/start';
import { useColors, useLayout } from '../theme';
import { Button } from './base';
import { DOCK_GAP, TAB_BAR } from './dock';
import { markEntry, openLink } from './entry';
import { Burst } from './motion';
import { Round } from './PageActions';

/**
 * What can be done with something on a curated list. A book that's free is there to be read, and a talk to be watched; of
 * everything else one can only say that it's done, that it's up next, or that it's nothing for oneself.
 */
export function EntryActions({ id, style }: { id: string; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const { width } = useLayout();
  const entry = useEntry(id);
  const copies = useCopies(id);
  const hasNuvio = useHasNuvio();
  if (!entry) return null;
  const { kind, mark } = entry;
  const { read = null, listen = null } = copies ?? {};
  const done = KIND[kind].done;
  const isFree = Boolean(read || listen);
  const both = Boolean(read && listen);
  const bookmark = (
    <Round
      key="next"
      icon={mark === 'next' ? 'bookmark_filled' : 'bookmark'}
      label="Up next"
      color={mark === 'next' ? colors.accent : colors.text}
      selected={mark === 'next'}
      onPress={() => markEntry(entry, 'next')}
      testID="entry_next"
    />
  );
  const cross = (
    <Round
      key="no"
      icon="close"
      label="Not for me"
      color={mark === 'no' ? colors.accent : colors.text}
      selected={mark === 'no'}
      onPress={() => markEntry(entry, 'no')}
      testID="entry_no"
    />
  );
  const link = playsAt(entry)?.url;
  const nuvio = hasNuvio ? nuvioLink(entry) : null;
  const opens = nuvio ?? link;
  if (!isFree && !opens) {
    const isDone = mark === 'done';
    return (
      <View style={[styles.row, style]}>
        <Button
          icon="check"
          inBar
          onPress={() => markEntry(entry, 'done')}
          quiet={isDone}
          selected={isDone}
          style={styles.main}
          testID="entry_done"
          title={isDone ? done : MARK_AS[done] ?? done}
        />
        {bookmark}
        {cross}
      </View>
    );
  }
  const tick = (
    <Round
      key="done"
      icon="check"
      label={done}
      color={mark === 'done' ? colors.accent : colors.text}
      selected={mark === 'done'}
      onPress={() => markEntry(entry, 'done')}
      testID="entry_done"
    >
      <Burst on={mark === 'done'} colors={[colors.primary, colors.accent, colors.text]} />
    </Round>
  );
  // On a narrow phone there's only room for the two that matter most.
  const rounds = [
    both ? <Hear key="hear" id={listen!} entry={entry} round /> : null,
    tick,
    bookmark,
    both ? null : cross,
  ];
  return (
    <View style={[styles.row, style]}>
      {read ? (
        <Read id={read} entry={entry} />
      ) : listen ? (
        <Hear id={listen} entry={entry} />
      ) : (
        <Button
          accessibilityHint={nuvio ? 'Opens it in Nuvio' : 'Leaves the app'}
          icon={kind === 'podcast' ? 'audio' : 'play'}
          inBar
          onPress={() => openLink(opens!)}
          style={styles.main}
          testID="entry_open"
          title={nuvio ? 'Nuvio' : kind === 'podcast' ? 'Listen' : 'Watch'}
        />
      )}
      {rounds.filter(Boolean).slice(0, width < 350 ? 2 : 3)}
    </View>
  );
}

/** As long as it isn't done, the button says what it does, and then what was done. */
const MARK_AS: Record<string, string> = {
  Finished: 'Mark as finished',
  Watched: 'Mark as watched',
  Heard: 'Mark as heard',
  Read: 'Mark as read',
};

/** The copy at the archive, or what the list knows of it if that isn't on the phone any more. */
const itemOf = (id: string, entry: Placed, mediaType: string) =>
  itemsById([id], true).get(id) ?? {
    itemId: id,
    title: entry.title,
    creator: entry.creator,
    mediaType,
    coverArt: entry.cover ?? '',
  };

function Read({ id, entry }: { id: string; entry: Placed }) {
  const [starting, setStarting] = useState(false);
  return (
    <Button
      icon="book"
      inBar
      loading={starting}
      onPress={() => {
        setStarting(true);
        readOn(itemOf(id, entry, 'texts')).finally(() => setStarting(false));
      }}
      style={styles.main}
      testID="entry_read"
      title="Read"
    />
  );
}

function Hear({ id, entry, round }: { id: string; entry: Placed; round?: boolean }) {
  const colors = useColors();
  const opened = usePlayer(s => s.queue.tracks[0]?.itemId === id);
  const playing = usePlayer(s => s.playing) && opened;
  const [starting, setStarting] = useState(false);
  const title = playing ? 'Pause' : opened || canResume(id) ? 'Resume' : 'Listen';
  const press = () => {
    if (playing) return Player.pause();
    if (starting) return;
    setStarting(true);
    playNow(itemOf(id, entry, 'audio')).finally(() => setStarting(false));
  };
  return round ? (
    <Round
      icon={playing ? 'pause' : 'audio'}
      label={title}
      color={starting ? colors.muted : colors.text}
      onPress={press}
      testID="entry_listen"
    />
  ) : (
    <Button
      icon={playing ? 'pause' : 'audio'}
      inBar
      loading={starting}
      onPress={press}
      style={styles.main}
      testID="entry_listen"
      title={title}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: DOCK_GAP },
  main: { flex: 1, height: TAB_BAR },
});
