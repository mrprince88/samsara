import { JACKETS } from './jackets';

/** The colours of the voices on the dial, after those of the covers the app draws: one to see, and one to write on it. */
const DARK_INK = '#1C1413';
const ON_DARK = [0, 1, 2, 3, 4, 5, 9].map(i => ({ color: JACKETS[i].shape, ink: DARK_INK }));
const ON_LIGHT = [0, 1, 2, 3, 4, 5, 9].map(i => ({ color: JACKETS[i].ground, ink: JACKETS[i].ink }));

export const voiceColors = (dark: boolean) => (dark ? ON_DARK : ON_LIGHT);
