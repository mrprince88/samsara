import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export type PlayerSnapshot = {
  /** Position of the current track in the queue; -1 when nothing is loaded. */
  index: number;
  playing: boolean;
  buffering: boolean;
  positionMs: number;
  bufferedMs: number;
  durationMs: number;
  speed: number;
  /** 0 none, 1 all, 2 one. */
  repeat: CodegenTypes.Int32;
  /** Wall-clock time at which the sleep timer stops playback; 0 when off. */
  sleepAt: number;
  /** Which paragraph of a text is being read aloud. -1 when nothing is. */
  paragraph: CodegenTypes.Int32;
  /** Wall-clock time of this snapshot, for working out the position between events. */
  at: number;
  error: string;
};

export interface Spec extends TurboModule {
  /** The queue survives the process: this returns the last one, or an empty string. */
  savedQueue(): string;
  snapshot(): PlayerSnapshot;
  /** Where listening stopped in an item: "fileId\npositionMs\ndurationMs", or an empty string. */
  progressOf(itemId: string): string;
  /**
   * How far each episode of a show has been heard: "fileId\tpositionMs" on a line of its own, with -1 for one that was
   * heard to its end.
   */
  heardIn(itemId: string): string;
  /** The items that were played to their end since this was last asked, each on a line of its own. */
  takeFinished(): string;

  setQueue(queueJson: string, index: CodegenTypes.Int32, positionMs: number, play: boolean): void;
  /**
   * Has the phone's own voice read what's in this queue. Its tracks say which paragraphs they are made of, and `wordsJson`
   * has all of those: `{ language, paragraphs }`.
   */
  readAloud(queueJson: string, wordsJson: string, index: CodegenTypes.Int32, positionMs: number): void;
  /** The same with more tracks around the one that's being read, which is now at `index`. The voice goes on. */
  readOn(queueJson: string, wordsJson: string, index: CodegenTypes.Int32): void;
  /**
   * The phone's voices for a language, that is the first two letters of it, and those it can get: `{ voices: [{ name,
   * region, place, here }], now }`.
   */
  voices(language: string): Promise<string>;
  /** Has the phone get a voice it doesn't have yet. `voices` says when it's there. */
  fetchVoice(name: string): void;
  /** Reads on in this voice, now and from then on. */
  setVoice(language: string, name: string): void;
  /** Where another voice can be added to the phone. */
  openVoiceSettings(): void;
  /** The address of the picture that was made of a drawn cover, or an empty string. */
  artOf(cover: string): string;
  /** Makes one of what's rendered with this `nativeID`. Resolves to its address, or an empty string if that failed. */
  makeArt(cover: string, nativeId: string): Promise<string>;
  /** Shows it with everything in the queue that's from this item, without stopping what plays. */
  setArt(queueJson: string, itemId: string, art: string): void;
  play(): void;
  pause(): void;
  stop(): void;
  next(): void;
  previous(): void;
  skipTo(index: CodegenTypes.Int32): void;
  seekTo(positionMs: number): void;
  seekBy(deltaMs: number): void;
  setSpeed(speed: number): void;
  setRepeat(mode: CodegenTypes.Int32): void;
  /** Zero minutes turns the timer off. */
  setSleepTimer(minutes: number): void;

  readonly onSnapshot: CodegenTypes.EventEmitter<PlayerSnapshot>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('SamsaraPlayer');
