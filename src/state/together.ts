import { StackActions } from '@react-navigation/native';
import { features } from '../config';
import { aloudText, type AloudText } from '../data/aloud';
import { align, blockAt, secondsAt } from '../data/both';
import type { Book } from '../data/epub';
import { getDetail, getPlayable, refreshDetail } from '../data/library';
import { partTitle } from '../data/text';
import type { BookFile } from '../data/types';
import { Player } from '../native';
import { navigationRef } from '../nav/actions';
import { markOpened } from './account';
import { showMessage } from './messages';
import { playFiles, positionOf, usePlayer } from './player';

/** Reading and listening to one book, and going from one to the other without losing the place. */

/** Where someone was in a recording when they asked to read on. */
export interface HeardAt {
  recording: string;
  track: number;
  positionMs: number;
}

let known: { texts: Map<string, string>; recordings: Map<string, string> } | null = null;

/** Every recording whose text the archive has, checked chapter by chapter by scripts/both/pairs.mjs. */
function pairs() {
  if (!known) {
    const all = Object.entries(require('../data/pairs.json') as Record<string, string>);
    // Of several recordings of a text, the one that comes first is heard the most.
    const byText = all.map(([recording, text]): [string, string] => [text, recording]).reverse();
    known = { texts: new Map(all), recordings: new Map(byText) };
  }
  return known;
}

/** The recording that was read from this text, and the text a recording was read from. */
export const recordingOf = (textId: string): string | undefined => pairs().recordings.get(textId);
export const textOf = (recording: string): string | undefined => pairs().texts.get(recording);

const texts = new WeakMap<Book, AloudText>();

/** What's said of a book. It takes a moment to work out for a long one, so it's only done once. */
export function aloudOf(title: string, book: Book): AloudText {
  let text = texts.get(book);
  if (!text) texts.set(book, (text = aloudText(title, book.blocks, book.contents)));
  return text;
}

const partsOf = (files: readonly BookFile[]) =>
  files.map(({ title, itemTitle, seconds }) => ({ title: partTitle(title, itemTitle), seconds }));

/** Plays a recording from where a block of the text is said. False if that can't be told. */
export async function listenFrom(recording: string, text: AloudText, block: number): Promise<boolean> {
  let files = getPlayable(recording);
  if (files.length === 0) {
    await refreshDetail(recording);
    files = getPlayable(recording);
  }
  const way = align(text, partsOf(files));
  if (!way) return false;
  let seconds = secondsAt(way, text, block);
  let track = 0;
  while (track + 1 < files.length && seconds >= files[track].seconds) seconds -= files[track++].seconds;
  playFiles(files, track, seconds * 1000);
  const detail = getDetail(recording);
  if (detail) markOpened(detail);
  return true;
}

/** Which block was being said, or null if that can't be told. */
export function blockHeard({ recording, track, positionMs }: HeardAt, text: AloudText): number | null {
  const files = getPlayable(recording);
  const way = align(text, partsOf(files));
  if (!way) return null;
  const before = files.slice(0, track).reduce((sum, file) => sum + file.seconds, 0);
  return blockAt(way, text, before + positionMs / 1000);
}

/** Opens the text of the recording that's on, where it is now. */
export async function readFromHere() {
  const { queue, index } = usePlayer.getState();
  const recording = queue.tracks[index]?.itemId;
  const textId = recording && textOf(recording);
  if (!textId) return;
  try {
    const detail = getDetail(textId) ?? (await refreshDetail(textId));
    if (!detail.mainFile) throw new Error('Nothing to read');
    const state = usePlayer.getState();
    Player.pause();
    navigationRef.dispatch(
      StackActions.popTo('Reader', {
        fileId: detail.mainFile,
        itemId: features.onlineReader ? textId : undefined,
        heard: { recording, track: state.index, positionMs: positionOf(state) },
      }),
    );
    markOpened(detail);
  } catch {
    showMessage("This won't open. Check your connection and try again.");
  }
}

/** Opens what's being read aloud, at the paragraph the voice is at. */
export function openAloud() {
  const { aloud } = usePlayer.getState().queue;
  if (!aloud) return;
  if (aloud.kind === 'article') {
    navigationRef.navigate('Tabs', { screen: 'ArticlesTab', params: { screen: 'Article', params: { id: aloud.key } } });
  } else {
    // A scan that shows its printed pages has to go over to their text, each time it's asked for.
    const follow = aloud.pages ? Date.now() : undefined;
    navigationRef.dispatch(StackActions.popTo('Reader', { fileId: aloud.key, itemId: aloud.itemId, follow }));
  }
}
