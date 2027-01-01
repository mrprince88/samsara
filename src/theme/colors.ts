import { argbFromHex, Hct, hexFromArgb, Score } from '@material/material-color-utilities';

export interface Colors {
  dark: boolean;
  background: string;
  /** Cards, fields and the tab bar. */
  surface: string;
  /** Things to press that sit on the page or on a card. */
  raised: string;
  /** Decoration only. */
  border: string;
  /** The edge of something you can type in. */
  outline: string;
  text: string;
  muted: string;
  primary: string;
  onPrimary: string;
  primarySoft: string;
  onPrimarySoft: string;
  accent: string;
  danger: string;
  /** The light a cover throws on the top of its page. Text and buttons stand on it. */
  glow: string;
}

/** The choice for anyone who'd rather read on white. */
export const lightColors: Colors = {
  dark: false,
  background: '#FCFCFC',
  surface: '#F3F3F2',
  raised: '#E8E7E5',
  border: '#DDDCDA',
  outline: '#7D7B78',
  text: '#181716',
  muted: '#55534F',
  primary: '#2C2B2A',
  onPrimary: '#FFFFFF',
  primarySoft: '#E0DFDC',
  onPrimarySoft: '#22211F',
  accent: '#55524E',
  danger: '#B3261E',
  glow: '#DCDAD6',
};

/**
 * How the app looks unless you choose otherwise. Neither theme has a colour of its own: everything coloured takes
 * its colour from a cover, and these greys stand in until there is one.
 */
export const darkColors: Colors = {
  dark: true,
  background: '#0E0E0E',
  surface: '#1A1A1A',
  raised: '#282828',
  border: '#323232',
  outline: '#858585',
  text: '#F5F3EF',
  muted: '#B8B5B0',
  primary: '#E9E6E0',
  onPrimary: '#1C1B1A',
  primarySoft: '#383735',
  onPrimarySoft: '#EFECE6',
  accent: '#D2CFC9',
  danger: '#F4B9B4',
  glow: '#333336',
};

/** Brown to straw. Dark enough for white text, these turn to mud. */
const isYellow = (hue: number) => hue > 62 && hue <= 112;
/** Moss to teal. */
const isGreen = (hue: number) => hue > 112 && hue < 215;

const apart = (a: number, b: number) => 180 - Math.abs(Math.abs(a - b) - 180);

/**
 * Chooses a cover's colour from what `coverColors` in the device module found. Returns null for a cover with no
 * colour in it, and for a green one: green is left to the cover itself, on a plain dark page.
 */
export function chooseColor(found: string): string | null {
  const swatches: { argb: number; hue: number; chroma: number; count: number }[] = [];
  let all = 0;
  for (const part of found.split(' ')) {
    const [hex, count] = part.split(':');
    if (!count) continue;
    const { hue, chroma } = Hct.fromInt(argbFromHex(hex));
    if (chroma >= 5) swatches.push({ argb: argbFromHex(hex), hue, chroma, count: Number(count) });
    all += Number(count);
  }
  type Swatch = (typeof swatches)[number];
  const amount = (among: Swatch[]) => among.reduce((sum, s) => sum + s.count, 0);
  const candidates = swatches.filter(s => !isGreen(s.hue));
  if (amount(candidates) * 2 < amount(swatches)) return null;
  /** How much of the cover is about this colour. */
  const share = (hue: number, among = candidates) => amount(among.filter(s => apart(s.hue, hue) < 20)) / all;
  // The red title on a grey photograph is the colour you remember, so strong colours go first, if they aren't specks.
  const strong = candidates.filter(s => s.chroma >= 24);
  const memorable = strong.filter(s => share(s.hue, strong) >= 0.04);
  const from = memorable.length > 0 ? memorable : candidates;
  if (from.length === 0) return null;
  const [first, second] = Score.score(new Map(from.map(s => [s.argb, s.count])), { desired: 2, fallbackColorARGB: 0 });
  if (first === 0) return null;
  // Yellow makes a muddy page, so it gives way to another colour there's enough of.
  const hue = (argb: number) => Hct.fromInt(argb).hue;
  const better = second !== undefined && isYellow(hue(first)) && !isYellow(hue(second)) && share(hue(second)) >= 0.08;
  const chosen = Hct.fromInt(better ? second : first);
  // A cover that's mostly white with a little orange lights its page only a little orange.
  const most = 8 + share(chosen.hue) * 200;
  return hexFromArgb(Hct.from(chosen.hue, Math.min(chosen.chroma, most), chosen.tone).toInt());
}

/** The hue a page is lit in. Dark yellow becomes chestnut, and the blues next to teal become blue. */
function pageHue(hue: number): number {
  if (isYellow(hue)) return 45 + (hue - 62) * 0.25;
  return hue >= 215 && hue < 248 ? 248 : hue;
}

const known = new Map<string, Colors>();

/**
 * Colours for everything on one book's page. All of them are one hue, the cover's, and only the light at the top and
 * the main button are strong in it, so nothing on a page can clash. How light or dark each one is stays fixed, which
 * keeps text readable whatever the picture. `__tests__/contrast.test.ts` checks both.
 */
export function colorsFromCover(cover: string, dark: boolean): Colors {
  const key = `${cover}${dark}`;
  const cached = known.get(key);
  if (cached) return cached;
  const { hue, chroma } = Hct.fromInt(argbFromHex(cover));
  // A faded cover gives a faded page. A drawn or stored green, which `chooseColor` wouldn't pick, gives a grey one.
  const strength = isGreen(hue) ? 0 : chroma;
  const shade = (tone: number, most: number) =>
    hexFromArgb(Hct.from(pageHue(hue), Math.min(strength, most), tone).toInt());
  const colors: Colors = dark
    ? {
        ...darkColors,
        primary: shade(90, 11),
        onPrimary: shade(12, 16),
        primarySoft: shade(27, 12),
        onPrimarySoft: shade(93, 8),
        accent: shade(80, 24),
        glow: shade(26, 34),
      }
    : {
        ...lightColors,
        primary: shade(32, 44),
        primarySoft: shade(89, 10),
        onPrimarySoft: shade(18, 20),
        accent: shade(38, 44),
        glow: shade(87, 18),
      };
  known.set(key, colors);
  return colors;
}

/** Black or white, whichever can be read on a colour. */
export const inkOn = (ground: string): string => (Hct.fromInt(argbFromHex(ground)).tone > 58 ? '#1C1B1A' : '#FFFFFF');

const spines = new Map<string, string>();

/** A cover's colour as it is on cloth: not as loud, and neither black nor white. */
export function spineOf(cover: string): string {
  let spine = spines.get(cover);
  if (!spine) {
    const { hue, chroma, tone } = Hct.fromInt(argbFromHex(cover));
    spine = hexFromArgb(Hct.from(hue, Math.min(chroma, 40), Math.min(82, Math.max(24, tone))).toInt());
    spines.set(cover, spine);
  }
  return spine;
}

const edges = new Map<string, [near: string, far: string]>();

/** The edges of what lies under a cover: in its colour, and further from the light. */
export function edgesOf(cover: string | null, dark: boolean): [near: string, far: string] {
  if (!cover) return dark ? ['#4B4947', '#32302F'] : ['#B9B6B2', '#D6D3CF'];
  const key = `${cover}${dark}`;
  let found = edges.get(key);
  if (!found) {
    const { hue, chroma } = Hct.fromInt(argbFromHex(cover));
    const shade = (tone: number) => hexFromArgb(Hct.from(hue, Math.min(chroma, 44), tone).toInt());
    found = dark ? [shade(37), shade(24)] : [shade(64), shade(79)];
    edges.set(key, found);
  }
  return found;
}
