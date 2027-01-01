import { useEffect, useState } from 'react';
import { aloudFrom, secondsOf, voiceFor, type AloudText } from '../data/aloud';
import { keepPart } from '../data/articles';
import { keepPage } from '../data/library';
import { pageAt } from '../data/scanText';
import { Player } from '../native';
import { positionOf, showQueue, usePlayer, type AloudSource, type Track } from './player';

export interface AloudBook {
  source: Omit<AloudSource, 'language'>;
  title: string;
  author: string;
  cover: string;
  language?: string | null;
  text: AloudText;
}

const tracksOf = ({ source, title, author, cover, text }: AloudBook) =>
  text.parts.map(
    ({ title: name, from, to, letters }): Track => ({
      id: `${source.key}#${from}`,
      itemId: source.itemId ?? source.key,
      title: name,
      artist: author,
      album: title,
      cover,
      uri: `aloud:${from}`,
      url: '',
      seconds: secondsOf(letters),
      aloud: { from, to },
    }),
  );

/** Reads a text aloud from this paragraph on. False if there's nothing in it to say. */
export function readAloud(book: AloudBook, block: number): boolean {
  const { source, title, language, text } = book;
  if (text.parts.length === 0) return false;
  const { part, letters } = aloudFrom(text, block);
  // A letter in, so that rounding doesn't lead back to the paragraph before.
  const positionMs = secondsOf(letters + (letters > 0 ? 1 : 0)) * 1000;
  const voice = voiceFor(language, text.words);
  const queue = showQueue({ title, tracks: tracksOf(book), aloud: { ...source, language: voice } }, part, positionMs);
  Player.readAloud(queue, JSON.stringify({ language: voice, paragraphs: text.words }), part, positionMs);
  return true;
}

/** Puts the rest of a text around the part that's being read, which goes on. */
export function readOn(book: AloudBook) {
  const { queue, index } = usePlayer.getState();
  const now = queue.tracks[index];
  if (!now || queue.aloud?.key !== book.source.key) return;
  const all = tracksOf(book);
  const at = all.findIndex(track => track.id === now.id);
  if (at < 0) return;
  const tracks = all.map((track, i) => (i === at ? now : { ...track, art: now.art }));
  const { language } = queue.aloud;
  const extended = { ...queue, tracks, aloud: { ...book.source, language } };
  usePlayer.setState({ queue: extended, index: at });
  Player.readOn(JSON.stringify(extended), JSON.stringify({ language, paragraphs: book.text.words }), at);
}

/** Whether this text is in the player, playing or not. */
export const useIsAloud = (key: string) => usePlayer(s => s.index >= 0 && s.queue.aloud?.key === key);

/** The paragraph of this text that's being read now, or -1. */
export const useSpoken = (key: string) => usePlayer(s => (s.queue.aloud?.key === key && s.playing ? s.paragraph : -1));

/** How much of the paragraph has been said, from 0 to 1, going by the clock. */
function saidOf(words: readonly string[]): { paragraph: number; part: number } | null {
  const state = usePlayer.getState();
  const track = state.queue.tracks[state.index];
  const { paragraph } = state;
  if (!track?.aloud || paragraph < 0) return null;
  const { from, to } = track.aloud;
  let before = 0;
  let all = 0;
  for (let i = from; i < to; i++) {
    if (i < paragraph) before += words[i].length;
    all += words[i].length;
  }
  const said = (positionOf(state) / 1000 / track.seconds) * all - before;
  return { paragraph, part: Math.max(0, Math.min(1, said / Math.max(1, words[paragraph].length))) };
}

/** Tells where the voice is, whenever it goes on to another paragraph and every second in between. */
export function useFollow(
  key: string,
  words: readonly string[] | undefined,
  onMove: (block: number, part: number) => void,
) {
  const spoken = useSpoken(key);
  const [latest] = useState(() => ({ onMove }));
  useEffect(() => {
    latest.onMove = onMove;
  });
  useEffect(() => {
    if (spoken < 0 || !words) return;
    latest.onMove(spoken, 0);
    const timer = setInterval(() => {
      const said = saidOf(words);
      if (said) latest.onMove(said.paragraph, said.part);
    }, 1000);
    return () => clearInterval(timer);
  }, [latest, spoken, words]);
}

/** Whoever puts the phone away while it reads finds their page where the voice left off. */
usePlayer.subscribe(({ paragraph, queue: { aloud } }, before) => {
  if (!aloud || paragraph < 0 || paragraph === before.paragraph) return;
  if (aloud.pages) keepPage(aloud.key, pageAt(paragraph), aloud.pages);
  else if (aloud.kind === 'book') keepPage(aloud.key, paragraph + 1, aloud.blocks);
  else keepPart(aloud.key, paragraph / aloud.blocks);
});
