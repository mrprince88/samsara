import type { PaperName } from '../state/prefs';

/** What a book is printed on, and in. Dark paper takes light letters, whatever the rest of the app looks like. */
export const PAPERS: Record<PaperName, { name: string; color: string; ink: string; dark: boolean }> = {
  night: { name: 'Night', color: '#0C0C0C', ink: '#E9E3D7', dark: true },
  midnight: { name: 'Midnight', color: '#1B2330', ink: '#DCE3EE', dark: true },
  umber: { name: 'Umber', color: '#2E241B', ink: '#EEE1D2', dark: true },
  sepia: { name: 'Sepia', color: '#F3E7CE', ink: '#33291C', dark: false },
  white: { name: 'White', color: '#FAFAF8', ink: '#1C1C1B', dark: false },
};
