import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useShallow } from 'zustand/react/shallow';
import { useIsCompleted } from '../data/completed';
import { getFile, getPlayable, useDetail, useIsLoved, useIssueToRead, useProgress } from '../data/library';
import { isAudioType } from '../data/mappers';
import { partOf } from '../data/issues';
import { showOf } from '../data/ours';
import { formatSize } from '../data/text';
import type { Item, ItemDetail } from '../data/types';
import { Downloads, Player } from '../native';
import { navigationRef, openFiles } from '../nav/actions';
import { markOpened, setLoved } from '../state/account';
import { useUnavailable } from '../state/book';
import { startDownload, useDownloads } from '../state/downloads';
import { complete } from '../state/finished';
import { canResume, usePlayer } from '../state/player';
import { playNow, readOn } from '../state/start';
import { radius, useColors, useLayout } from '../theme';
import { Button, ProgressRing } from './base';
import { bookmarkIcon, bookmarkLabel } from './BookmarkButton';
import { completedIcon, completedLabel } from './Completed';
import { DOCK_GAP, TAB_BAR } from './dock';
import { openCover } from './Hinged';
import type { IconName } from './icons';
import { Burst, Press, SwapIcon } from './motion';
import { Dialog } from './overlay';

/** What can be done with a book, where a thumb finds it: read or play it, put a bookmark on it, be done with it, keep it on the phone. */
export function PageActions({ item, style }: { item: Item; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const detail = useDetail(item.itemId);
  const loved = useIsLoved(item.itemId);
  // Until it's known what it is, there's nothing to be done with it.
  if (useUnavailable(item.itemId) || (!detail && !item.title)) return null;
  return (
    <View style={[styles.row, style]}>
      <Start item={item} detail={detail} />
      <Round
        icon={bookmarkIcon(loved)}
        label={bookmarkLabel(loved)}
        color={loved ? colors.accent : colors.text}
        selected={loved}
        onPress={() => setLoved(detail ?? item, !loved)}
        testID="loved"
      >
        <Burst on={loved} colors={[colors.primary, colors.accent, colors.text]} />
      </Round>
      <CompletedRound id={item.itemId} item={detail ?? item} />
      {/* Its place is there from the start, so the others don't move when it's known what can be downloaded. */}
      {(detail ?? item).issues !== undefined ? null : showOf(item.itemId) ? ( // Hundreds of comics would fill the phone. Each has the button on its own pages.
        <EpisodesToKeep itemId={item.itemId} />
      ) : detail && !detail.lent ? (
        <Keep detail={detail} />
      ) : (
        <NothingToKeep known={detail !== null} />
      )}
    </View>
  );
}

function Start({ item, detail }: { item: Item; detail: ItemDetail | null }) {
  const audio = isAudioType((detail ?? item).mediaType);
  const opened = usePlayer(s => audio && s.queue.tracks[0]?.itemId === item.itemId);
  const playing = usePlayer(s => s.playing) && opened;
  const begun = useProgress().has(item.itemId);
  const next = useIssueToRead(detail);
  const [starting, setStarting] = useState(false);

  // A few hold something else entirely, such as a program or a set of pictures.
  const elsewhere = detail && !detail.lent && (audio ? detail.parts === 0 : !detail.mainFile);
  let title: string;
  if (elsewhere) title = 'Open on archive.org';
  else if (audio) title = playing ? 'Pause' : opened || canResume(item.itemId) ? 'Resume' : 'Play';
  else if (next)
    title = next.begun ? 'Read on' : next.issue.number ? `Read ${partOf(detail ?? item)} ${next.issue.number}` : 'Read';
  else title = detail?.lent ? 'Borrow' : begun ? 'Read on' : 'Read';

  const start = () => {
    if (elsewhere) {
      navigationRef.navigate('Web', { url: `https://archive.org/details/${detail.itemId}`, title: detail.title });
      return;
    }
    if (playing) return Player.pause();
    if (detail?.lent) {
      navigationRef.navigate('OnlineReader', { itemId: detail.itemId, fileId: detail.mainFile ?? '' });
      return markOpened(detail);
    }
    if (detail && !audio) return openCover(item.itemId, () => readOn(detail));
    setStarting(true);
    (audio ? playNow : readOn)(detail ?? item).finally(() => setStarting(false));
  };
  return (
    <Button
      icon={audio && !elsewhere ? (playing ? 'pause' : 'play') : 'book'}
      loading={starting}
      onPress={start}
      style={styles.start}
      testID="primary_action"
      title={title}
    />
  );
}

/** Where the download button is, or would have been. */
function NothingToKeep({ known }: { known: boolean }) {
  const colors = useColors();
  return (
    <Round
      icon="download"
      label={known ? "This can't be downloaded" : 'Download'}
      color={colors.muted}
      disabled
      testID="download_off"
    />
  );
}

/** All of a show would fill the phone, so its episodes are kept one by one, on a page of their own. */
function EpisodesToKeep({ itemId }: { itemId: string }) {
  const colors = useColors();
  return (
    <Round
      icon="download"
      label="Download episodes. Shows them all"
      color={colors.text}
      onPress={() => openFiles(itemId)}
      testID="download"
    />
  );
}

/** Puts the whole book on the phone. A recording is many files, so it asks first. */
function Keep({ detail }: { detail: ItemDetail }) {
  const colors = useColors();
  const audio = isAudioType(detail.mediaType);
  const [asking, setAsking] = useState(false);
  const files = useMemo(() => {
    const file = audio ? null : getFile(detail.mainFile ?? '');
    return audio ? getPlayable(detail.itemId) : file ? [file] : [];
  }, [audio, detail]);
  const states = useDownloads(useShallow(s => files.map(file => s.byId[file.fileId]?.status ?? 'REMOVED')));
  const running = states.some(status => status === 'QUEUED' || status === 'DOWNLOADING');
  const part = useDownloads(s => {
    if (!running) return 0;
    const all = files.map(file => s.byId[file.fileId]);
    const size = files.reduce((sum, file, i) => sum + (all[i]?.total || file.size), 0);
    // To the nearest hundredth: that's as much as the ring can show.
    return size > 0 ? Math.round((all.reduce((sum, one) => sum + (one?.done ?? 0), 0) / size) * 100) / 100 : 0;
  });
  if (files.length === 0) return <NothingToKeep known />;

  const done = states.every(status => status === 'COMPLETED');
  const stopped = !running && states.some(status => status === 'PAUSED' || status === 'FAILED');
  const missing = files.filter((_, i) => states[i] === 'REMOVED');
  const showFiles = () => openFiles(detail.itemId);
  const download = () => {
    files.forEach((file, i) => {
      if (states[i] === 'REMOVED') startDownload(file);
      else if (states[i] !== 'COMPLETED') Downloads.resume(file.fileId);
    });
  };
  const press = () => {
    if (done || (running && files.length > 1)) return showFiles();
    if (running) return Downloads.pause(files[0].fileId);
    if (missing.length > 1) return setAsking(true);
    download();
  };
  let icon: IconName = 'download';
  let label = files.length > 1 ? `Download all ${files.length} parts` : 'Download';
  if (done) {
    icon = 'check';
    label = 'Downloaded. Shows its files';
  } else if (running) {
    icon = files.length > 1 ? 'download' : 'pause';
    label = files.length > 1 ? 'Downloading. Shows its files' : 'Downloading. Pause';
  } else if (stopped) label = 'Continue downloading';
  return (
    <>
      <Round icon={icon} label={label} color={done ? colors.accent : colors.text} onPress={press} testID="download">
        {running ? (
          <View style={styles.ring}>
            {part > 0 ? (
              <ProgressRing value={part} size={RING} color={colors.primary} />
            ) : (
              <ActivityIndicator color={colors.primary} size={RING} />
            )}
          </View>
        ) : null}
      </Round>
      <Dialog
        visible={asking}
        title="Download this audiobook?"
        text={`${missing.length} parts, ${formatSize(missing.reduce((sum, file) => sum + file.size, 0))}.`}
        confirm="Download"
        onConfirm={() => {
          setAsking(false);
          download();
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}

const RING = 50;

/** One of the round buttons beside the main one. It shows its icon, or what's inside it if it has none. */
/** Says that someone is done with it. In every bar it's beside the bookmark. */
export function CompletedRound({ id, item }: { id: string; item?: Item }) {
  const colors = useColors();
  const on = useIsCompleted(id);
  return (
    <Round
      icon={completedIcon(on)}
      label={completedLabel(on)}
      color={on ? colors.accent : colors.text}
      selected={on}
      onPress={() => complete(id, !on, item)}
      testID="completed"
    >
      <Burst on={on} colors={[colors.primary, colors.accent, colors.text]} />
    </Round>
  );
}

export function Round({
  icon,
  label,
  color,
  selected,
  disabled,
  onPress,
  testID,
  children,
}: {
  icon?: IconName;
  label: string;
  color?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  testID: string;
  children?: React.ReactNode;
}) {
  const colors = useColors();
  const { width } = useLayout();
  return (
    <Press
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      shrink={0.9}
      style={[
        styles.round,
        width < NARROW && styles.narrow,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
      testID={testID}
    >
      {children}
      {icon ? (
        <View style={disabled && styles.off}>
          <SwapIcon name={icon} size={24} color={color} />
        </View>
      ) : null}
    </Press>
  );
}

/** On a phone this narrow the main button needs some of their room. */
const NARROW = 350;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: DOCK_GAP },
  // Its words are in the middle, and beside three round ones they need all of it.
  start: { flex: 1, height: TAB_BAR, paddingHorizontal: 10 },
  round: {
    width: TAB_BAR,
    height: TAB_BAR,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  narrow: { width: 50 },
  off: { opacity: 0.45 },
  ring: { position: 'absolute', width: RING, height: RING },
});
