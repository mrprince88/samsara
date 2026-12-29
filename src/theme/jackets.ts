export type Motif = 'sun' | 'rings' | 'moon' | 'steps' | 'arch' | 'bars';
const MOTIFS: readonly Motif[] = ['sun', 'rings', 'moon', 'steps', 'arch'];

export interface Jacket {
  ground: string;
  /** The large shape, and the one that goes with it. */
  shape: string;
  second: string;
  ink: string;
  /** What the book's page takes its colour from. */
  theme: string;
}

const jacket = (ground: string, shape: string, second: string, ink: string, theme = ground): Jacket => ({
  ground,
  shape,
  second,
  ink,
  theme,
});

/** `ink` has to be readable on `ground`; the contrast test sees to it. */
export const JACKETS: readonly Jacket[] = [
  jacket('#1B2A5B', '#F2805E', '#F7C59B', '#FFF3E6'),
  jacket('#4A1942', '#F29CB7', '#C2447E', '#FFE9F1'),
  jacket('#8A371C', '#F4C58A', '#DB7440', '#FFF1DE'),
  jacket('#1F3FAE', '#9CC2FF', '#F6B8D0', '#F2F6FF'),
  jacket('#5C1226', '#F0A35E', '#B8304A', '#FFEFE2'),
  jacket('#3A2A78', '#B9A4F7', '#F58CA8', '#F5F0FF'),
  jacket('#EBDCC4', '#C0492B', '#1D2340', '#241A12', '#C0492B'),
  jacket('#F3C6C4', '#7A1F3D', '#D8566B', '#3B0E1F', '#7A1F3D'),
  jacket('#232326', '#E4572E', '#F2B134', '#F6F1E9', '#E4572E'),
  jacket('#28405E', '#E8C39E', '#86AEDD', '#F1F6FB'),
];

/** The same book always gets the same jacket. */
function pick(seed: string): number {
  let hash = 7;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return hash;
}

export const jacketOf = (seed: string) => JACKETS[pick(seed) % JACKETS.length];
export const motifOf = (seed: string, audio: boolean): Motif => {
  const n = Math.floor(pick(seed) / JACKETS.length);
  // Recordings get sound now and then, which nothing else does.
  return audio && n % 3 === 0 ? 'bars' : MOTIFS[n % MOTIFS.length];
};
