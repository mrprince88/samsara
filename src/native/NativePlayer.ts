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

  setQueue(queueJson: string, index: CodegenTypes.Int32, positionMs: number, play: boolean): void;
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
