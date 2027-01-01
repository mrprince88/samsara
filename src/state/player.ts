import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { getPlayable } from '../data/library';
import { playableFiles } from '../data/mappers';
import { showOf } from '../data/ours';
import { partTitle } from '../data/text';
import type { BookFile } from '../data/types';
import { Player, type PlayerSnapshot } from '../native';
import { navigationRef } from '../nav/actions';
import { knownLook } from '../theme/looks';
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
  /** The address of a picture of the cover, where the app draws it. Empty until there is one. */
  art?: string;
  /** One of a show's, which is marked when it has been heard. */
  episode?: boolean;
  /** Where it stands in the whole show. */
  number?: number;
  /** For one that the phone reads aloud: which paragraphs of the text it's made of. */
  aloud?: { from: number; to: number };
}

/** A text that's being read aloud: a book's file, or an article. */
export interface AloudSource {
  /** The file's id, or the article's. */
  key: string;
  kind: 'book' | 'article';
  /** The book it's from, if it opens straight from the archive. */
  itemId?: string;
  /** How many paragraphs there are. */
  blocks: number;
  /** For a scan: how many pages it has. */
  pages?: number;
  /** There's more of it, which is still on its way. */
  partial?: boolean;
  /** The language it's read in: two letters. */
  language: string;
}

interface Queue {
  title: string;
  tracks: Track[];
  aloud?: AloudSource;
}

/** Whether the menu of voices is open. */
export const useVoiceMenu = create(() => ({ open: false }));

/** Opens the player, with the voices the phone has and those it can get. */
export function chooseVoice() {
  navigationRef.navigate('Player');
  useVoiceMenu.setState({ open: true });
}

const EMPTY: Queue = { title: '', tracks: [] };
const saved = Player.savedQueue();

/** What was lined up by an older version may still have the archive's numbers and strokes in its names. */
const tidied = (queue: Queue): Queue => ({
  ...queue,
  tracks: queue.tracks.map(track => (track.episode ? track : { ...track, title: partTitle(track.title, track.album) })),
});

export const usePlayer = create<PlayerSnapshot & { queue: Queue }>(() => ({
  ...Player.snapshot(),
  queue: saved ? tidied(JSON.parse(saved) as Queue) : EMPTY,
}));

Player.onSnapshot(snapshot => {
  if (snapshot.error && !usePlayer.getState().error) {
    // A missing download is replaced by the archive's copy, which clears the error by itself.
    setTimeout(() => {
      const { error } = usePlayer.getState();
      if (error === 'NO_VOICE') {
        showMessage('Your phone has no voice for this language yet.', {
          title: 'Get one',
          onPress: chooseVoice,
        });
      } else if (error === 'VOICE_FAILED') showMessage("Your phone's voice stopped. Try again.");
      else if (error) showMessage("This won't play. Check your connection and try again.");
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

/** Tells a drawn cover from others: what it's drawn from, and in which version of the drawings. */
const drawingOf = ({ cover, album, artist }: Pick<Track, 'cover' | 'album' | 'artist'>) =>
  JSON.stringify([1, cover, album, artist]);

/** The picture there is of a drawn cover. */
export const artOf = (track: Track) => Player.artOf(drawingOf(track));

export const makeArt = (track: Track, nativeId: string) => Player.makeArt(drawingOf(track), nativeId);

/** Gives the system a picture of the cover for its own controls. */
export function showArt(itemId: string, art: string) {
  const { queue } = usePlayer.getState();
  const [first] = queue.tracks;
  if (!art || first?.itemId !== itemId || first.art === art) return;
  const next = { ...queue, tracks: queue.tracks.map(track => ({ ...track, art })) };
  usePlayer.setState({ queue: next });
  Player.setArt(JSON.stringify(next), itemId, art);
}

const toTrack = (file: BookFile, place: number): Track => ({
  id: file.fileId,
  itemId: file.itemId,
  title: file.episode ? file.title : partTitle(file.title, file.itemTitle),
  artist: file.creator ?? '',
  album: file.itemTitle,
  cover: file.coverArt,
  uri: localUri(file.fileId) ?? file.url,
  url: file.url,
  seconds: file.seconds,
  ...(file.episode && { episode: true, number: place + 1 }),
});

/** Of a show, only so many episodes line up: that's days of listening, and the whole of one can be a thousand. */
const BEFORE = 5;
const AFTER = 95;

/** Puts a queue in the player, and shows it there before the player has said anything. */
export function showQueue(queue: Queue, index: number, positionMs: number) {
  const { cover } = queue.tracks[index];
  // All of its tracks are from one book, so they have one cover.
  const art = knownLook(cover) === 'plain' ? artOf(queue.tracks[index]) : undefined;
  const shown = art === undefined ? queue : { ...queue, tracks: queue.tracks.map(track => ({ ...track, art })) };
  usePlayer.setState({
    queue: shown,
    index,
    positionMs,
    bufferedMs: 0,
    durationMs: queue.tracks[index].seconds * 1000,
    buffering: true,
    paragraph: -1,
    error: '',
  });
  return JSON.stringify(shown);
}

/** Plays these files, one after another. */
export function playFiles(all: readonly BookFile[], at: number, positionMs: number) {
  const from = all[at].episode ? Math.max(0, at - BEFORE) : 0;
  const files = all[at].episode ? all.slice(from, at + AFTER) : all;
  const index = at - from;
  const tracks = files.map((file, i) => toTrack(file, from + i));
  Player.setQueue(showQueue({ title: files[0].itemTitle, tracks }, index, positionMs), index, positionMs, true);
}

function savedPlace(itemId: string) {
  const [fileId, positionMs] = Player.progressOf(itemId).split('\n');
  return fileId ? { fileId, positionMs: Number(positionMs) || 0 } : null;
}

/** Of an episode that was heard to its end. */
export const TO_THE_END = -1;
/** Nobody waits for the last of the music. */
const CLOSING = 30;

/** How far into each episode of a show someone has got: milliseconds, or `TO_THE_END`. */
export function heardIn(itemId: string): Map<string, number> {
  const lines = Player.heardIn(itemId).split('\n').filter(Boolean);
  const heard = new Map(
    lines.map(line => {
      const [fileId, at] = line.split('\t');
      return [fileId, Number(at)];
    }),
  );
  // If the phone stopped the app in the middle of one, only this knows about it.
  const place = savedPlace(itemId);
  if (place && place.positionMs > 0 && !heard.has(place.fileId)) heard.set(place.fileId, place.positionMs);
  return heard;
}

/** The same, looked up again whenever something starts, stops or makes way. */
export function useHeardIn(itemId: string): Map<string, number> {
  'use no memo';
  // The compiler can't tell that what's written down changes with these.
  usePlayer(s => s.playing);
  usePlayer(s => s.index);
  return heardIn(itemId);
}

/** Where a show goes on: in the episode that was begun last, or else in the first one after it that hasn't been heard. */
function goingOn(itemId: string): { files: BookFile[]; index: number; positionMs: number } | null {
  const place = savedPlace(itemId);
  if (!place) return null;
  const files = getPlayable(itemId);
  const heard = heardIn(itemId);
  const at = files.findIndex(file => file.fileId === place.fileId);
  for (let index = at; index >= 0 && index < files.length; index++) {
    const { fileId, seconds } = files[index];
    const positionMs = index === at ? place.positionMs : heard.get(fileId) ?? 0;
    if (heard.get(fileId) !== TO_THE_END && positionMs < (seconds - CLOSING) * 1000)
      return { files, index, positionMs };
  }
  return null;
}

/** Which of a show's episodes would play next. The first, if none has. */
export const nextEpisode = (itemId: string): number => goingOn(itemId)?.index ?? 0;

/** How much of a recording has been heard, from 0 to 1, and how many seconds are left. Null if it wasn't started. */
export function heardOf(itemId: string): { part: number; left: number } | null {
  if (showOf(itemId)) {
    // Nobody is halfway through a show with a thousand episodes, only through one of them.
    const next = goingOn(itemId);
    if (!next) return null;
    const { seconds } = next.files[next.index];
    return { part: next.positionMs / 1000 / seconds, left: Math.max(0, seconds - next.positionMs / 1000) };
  }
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
  if (queue.tracks[0]?.itemId === itemId && !queue.aloud) {
    Player.play();
    return true;
  }
  const files = getPlayable(itemId);
  if (files.length === 0) return false;
  if (showOf(itemId)) {
    const next = goingOn(itemId);
    playFiles(files, next?.index ?? 0, next?.positionMs ?? 0);
    return true;
  }
  const place = savedPlace(itemId);
  const index = place ? files.findIndex(f => f.fileId === place.fileId) : -1;
  playFiles(files, Math.max(0, index), index >= 0 ? place!.positionMs : 0);
  return true;
}

/** Plays one episode of a show, from where it was left, and then those after it. */
export function playEpisode(files: readonly BookFile[], index: number) {
  const { itemId, fileId } = files[index];
  playFiles(files, index, Math.max(0, heardIn(itemId).get(fileId) ?? 0));
}

/** Plays one file, followed by the rest of its book in the same format. */
export function playFile(file: BookFile, siblings: readonly BookFile[]) {
  if (file.episode)
    return playEpisode(
      siblings,
      siblings.findIndex(other => other.fileId === file.fileId),
    );
  const files = playableFiles(siblings.filter(f => f.extension === file.extension && f.format === file.format));
  const index = files.findIndex(f => f.title === file.title);
  if (index >= 0) playFiles(files, index, 0);
  else playFiles([file], 0, 0);
}
