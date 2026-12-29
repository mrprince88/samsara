import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { getPlayable } from '../data/library';
import { playableFiles } from '../data/mappers';
import { partTitle } from '../data/text';
import type { BookFile } from '../data/types';
import { Player, type PlayerSnapshot } from '../native';
import { localUri } from './downloads';
import { showMessage } from './messages';

export interface Track {
  id: string;
  itemId: string;
  title: string;
  artist: string;
  album: string;
  cover: string;
  uri: string;
  /** The archive's own copy, for when `uri` is a download that has since been deleted. */
  url: string;
  seconds: number;
}

interface Queue {
  title: string;
  tracks: Track[];
}

const EMPTY: Queue = { title: '', tracks: [] };
const saved = Player.savedQueue();

export const usePlayer = create<PlayerSnapshot & { queue: Queue }>(() => ({
  ...Player.snapshot(),
  queue: saved ? (JSON.parse(saved) as Queue) : EMPTY,
}));

Player.onSnapshot(snapshot => {
  if (snapshot.error && !usePlayer.getState().error) {
    // A missing download is replaced by the archive's copy, which clears the error by itself.
    setTimeout(() => {
      if (usePlayer.getState().error) showMessage("This won't play. Check your connection and try again.");
    }, 1000);
  }
  usePlayer.setState(snapshot.index < 0 ? { ...snapshot, queue: EMPTY } : snapshot);
});

export const useCurrentTrack = () => usePlayer(s => s.queue.tracks[s.index] as Track | undefined);

/** Between events the position is worked out from the clock, so nothing crosses to native for it. */
export function positionOf(s: PlayerSnapshot, now = Date.now()): number {
  const position = s.playing ? s.positionMs + (now - s.at) * s.speed : s.positionMs;
  return s.durationMs > 0 ? Math.min(position, s.durationMs) : position;
}

export function usePosition(everyMs: number): number {
  const playing = usePlayer(s => s.playing);
  const at = usePlayer(s => s.at);
  const [position, setPosition] = useState(() => positionOf(usePlayer.getState()));
  useEffect(() => {
    const read = () => setPosition(positionOf(usePlayer.getState()));
    read();
    if (!playing) return;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') read();
    }, everyMs);
    return () => clearInterval(timer);
  }, [playing, at, everyMs]);
  return position;
}

const toTrack = (file: BookFile): Track => ({
  id: file.fileId,
  itemId: file.itemId,
  title: partTitle(file.title, file.itemTitle),
  artist: file.creator ?? '',
  album: file.itemTitle,
  cover: file.coverArt,
  uri: localUri(file.fileId) ?? file.url,
  url: file.url,
  seconds: file.seconds,
});

function playFiles(files: BookFile[], index: number, positionMs: number) {
  const queue: Queue = { title: files[0].itemTitle, tracks: files.map(toTrack) };
  usePlayer.setState({
    queue,
    index,
    positionMs,
    bufferedMs: 0,
    durationMs: files[index].seconds * 1000,
    buffering: true,
  });
  Player.setQueue(JSON.stringify(queue), index, positionMs, true);
}

function savedPlace(itemId: string) {
  const [fileId, positionMs] = Player.progressOf(itemId).split('\n');
  return fileId ? { fileId, positionMs: Number(positionMs) || 0 } : null;
}

/** How much of a recording has been heard, from 0 to 1, and how many seconds are left. Null if it wasn't started. */
export function heardOf(itemId: string): { part: number; left: number } | null {
  const place = savedPlace(itemId);
  if (!place) return null;
  const files = getPlayable(itemId);
  const at = files.findIndex(file => file.fileId === place.fileId);
  const total = files.reduce((sum, file) => sum + file.seconds, 0);
  if (at < 0 || total === 0) return null;
  const heard = files.slice(0, at).reduce((sum, file) => sum + file.seconds, 0) + place.positionMs / 1000;
  return { part: Math.min(1, heard / total), left: Math.max(0, total - heard) };
}

export const canResume = (itemId: string) => savedPlace(itemId) !== null;

/** Plays an item from where it was left, or from the start. False if it has nothing to play. */
export function playItem(itemId: string): boolean {
  const { queue } = usePlayer.getState();
  if (queue.tracks[0]?.itemId === itemId) {
    Player.play();
    return true;
  }
  const files = getPlayable(itemId);
  if (files.length === 0) return false;
  const place = savedPlace(itemId);
  const index = place ? files.findIndex(f => f.fileId === place.fileId) : -1;
  playFiles(files, Math.max(0, index), index >= 0 ? place!.positionMs : 0);
  return true;
}

/** Plays one file, followed by the rest of its book in the same format. */
export function playFile(file: BookFile, siblings: readonly BookFile[]) {
  const files = playableFiles(siblings.filter(f => f.extension === file.extension && f.format === file.format));
  const index = files.findIndex(f => f.title === file.title);
  if (index >= 0) playFiles(files, index, 0);
  else playFiles([file], 0, 0);
}
