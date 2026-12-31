import { JACKETS } from './jackets';

/**
 * The colours of the voices on the dial, after those of the covers the app draws: one to see, and one to write on it.
 * The dial is part of the player, which is always dark.
 */
export const VOICES = [0, 1, 2, 3, 4, 5, 9].map(i => ({ color: JACKETS[i].shape, ink: '#1C1413' }));
