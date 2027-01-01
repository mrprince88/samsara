import { argbFromHex, Hct, hexFromArgb } from '@material/material-color-utilities';
import { JACKETS } from '../src/theme/jackets';
import { chooseColor, colorsFromCover, darkColors, lightColors, type Colors, givesLight } from '../src/theme/colors';
import { litOf, ON_PEN, PENS, washOf } from '../src/theme/pens';
import { PAPERS } from '../src/theme/papers';
import { VOICES } from '../src/theme/voices';

/** The WCAG contrast ratio between two colours, from 1 to 21. */
function contrast(a: string, b: string): number {
  const light = (hex: string) => {
    const [r, g, b2] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Every pair of colours the app puts text in, and every pair where a shape has to be seen. */
const TEXT: [keyof Colors, keyof Colors][] = [
  ['text', 'background'],
  ['text', 'surface'],
  ['muted', 'background'],
  ['muted', 'surface'],
  ['primary', 'background'],
  ['primary', 'surface'],
  ['onPrimary', 'primary'],
  ['onPrimarySoft', 'primarySoft'],
  ['accent', 'background'],
  ['accent', 'surface'],
  ['danger', 'background'],
  ['danger', 'surface'],
  ['text', 'raised'],
  ['text', 'glow'],
  ['muted', 'glow'],
  ['primary', 'glow'],
  ['primary', 'raised'],
  ['background', 'text'],
];
const SHAPES: [keyof Colors, keyof Colors][] = [
  ['outline', 'background'],
  ['outline', 'surface'],
  ['accent', 'glow'],
  ['accent', 'raised'],
  ['muted', 'raised'],
];

function worst(colors: Colors, pairs: [keyof Colors, keyof Colors][]) {
  return pairs
    .map(([a, b]) => ({
      pair: `${a} on ${b}`,
      ratio: contrast(colors[a] as string, colors[b] as string),
    }))
    .sort((x, y) => x.ratio - y.ratio)[0];
}

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('the %s theme', (_, colors) => {
  it('has readable text', () => expect(worst(colors, TEXT).ratio).toBeGreaterThanOrEqual(4.5));
  it('has visible edges', () => expect(worst(colors, SHAPES).ratio).toBeGreaterThanOrEqual(3));
});

it('keeps text readable whatever colours a cover has', () => {
  let lowest = { ratio: 99, pair: '', cover: '' };
  let shape = { ratio: 99, pair: '', cover: '' };
  const covers: string[] = [];
  for (let hue = 0; hue < 360; hue += 30) {
    for (const chroma of [0, 12, 40, 100]) {
      for (const tone of [5, 50, 95]) covers.push(hexFromArgb(Hct.from(hue, chroma, tone).toInt()));
    }
  }
  for (const cover of covers) {
    for (const dark of [false, true]) {
      const colors = colorsFromCover(cover, dark);
      const text = worst(colors, TEXT);
      const edge = worst(colors, SHAPES);
      if (text.ratio < lowest.ratio) lowest = { ...text, cover: `${cover} ${dark}` };
      if (edge.ratio < shape.ratio) shape = { ...edge, cover: `${cover} ${dark}` };
    }
  }
  expect(lowest.ratio).toBeGreaterThanOrEqual(4.5);
  expect(shape.ratio).toBeGreaterThanOrEqual(3);
});

const hct = (hex: string) => Hct.fromInt(argbFromHex(hex));
const shown = (colors: Colors) => Object.values(colors).filter((value): value is string => typeof value === 'string');
const isGreen = (hex: string) => hct(hex).chroma > 6 && hct(hex).hue > 108 && hct(hex).hue < 212;

const sameHue = (a: string | null, b: string) => a !== null && Math.abs(hct(a).hue - hct(b).hue) < 6;
const coloured = (colors: Colors) => shown(colors).filter(hex => hex !== colors.danger && hct(hex).chroma > 6);

describe('colours come from the cover', () => {
  it('has none of its own', () => {
    for (const theme of [lightColors, darkColors]) expect(coloured(theme)).toEqual([]);
  });

  it('lights a page in one colour, and never in green', () => {
    for (let hue = 0; hue < 360; hue += 4) {
      for (const chroma of [12, 40, 100]) {
        for (const tone of [25, 50, 75]) {
          for (const dark of [false, true]) {
            const colors = colorsFromCover(hexFromArgb(Hct.from(hue, chroma, tone).toInt()), dark);
            expect(shown(colors).filter(isGreen)).toEqual([]);
            const hues = coloured(colors).map(hex => hct(hex).hue);
            const spread = hues.map(h => 180 - Math.abs(Math.abs(h - hues[0]) - 180));
            expect(Math.max(0, ...spread)).toBeLessThan(16);
          }
        }
      }
    }
  });

  it('keeps a faded cover faded', () => {
    expect(hct(colorsFromCover('#cfc6b4', true).glow).chroma).toBeLessThan(14);
  });

  it('takes the one that stands out', () => {
    expect(sameHue(chooseColor('#101010:5000 #f4f0e8:2000 #a01c28:3000 #e0a020:900 #6a6a6a:800'), '#a01c28')).toBe(
      true,
    );
  });

  it('takes another colour over yellow, if there is enough of it', () => {
    expect(sameHue(chooseColor('#e8b420:6000 #243c8c:1500 #ffffff:900'), '#243c8c')).toBe(true);
    expect(sameHue(chooseColor('#e8b420:6000 #243c8c:100 #ffffff:900'), '#e8b420')).toBe(true);
  });

  it('leaves green to the cover', () => {
    expect(chooseColor('#1f6f43:6000 #e6dfc0:3000')).toBeNull();
    expect(isGreen(chooseColor('#e6dfc0:9000 #1f6f63:500 #8a4a2a:700 #202020:1500')!)).toBe(false);
  });

  it('prefers a small strong colour to a large dull one, unless it is a speck', () => {
    const photograph = '#4a4048:5000 #8a8088:4000 #c0b8b0:2000';
    const red = hct('#b02420').hue;
    expect(Math.abs(hct(chooseColor(`${photograph} #b02420:700`)!).hue - red)).toBeLessThan(6);
    expect(Math.abs(hct(chooseColor(`${photograph} #b02420:100`)!).hue - red)).toBeGreaterThan(20);
  });

  it('is only as strong as there is of it', () => {
    const [little, much] = [600, 5000].map(n => hct(chooseColor(`#ffffff:9000 #d06a20:${n}`)!).chroma);
    expect(little).toBeLessThan(24);
    expect(much).toBeGreaterThan(50);
  });

  it('finds nothing in black and white, or in no picture', () => {
    expect(chooseColor('#000000:9000 #ffffff:4000 #808080:500')).toBeNull();
    expect(chooseColor('')).toBeNull();
  });
});

describe('drawn covers', () => {
  it.each(JACKETS.map(jacket => [jacket.ground, jacket] as const))(
    'on %s can be read, and so can their pages',
    (_, j) => {
      expect(contrast(j.ink, j.ground)).toBeGreaterThanOrEqual(7);
      // The large shape has to stand out from what it's on.
      expect(contrast(j.shape, j.ground)).toBeGreaterThanOrEqual(3);
      for (const dark of [false, true]) {
        const colors = colorsFromCover(j.theme, dark);
        expect(worst(colors, TEXT).ratio).toBeGreaterThanOrEqual(4.5);
        expect(worst(colors, SHAPES).ratio).toBeGreaterThanOrEqual(3);
        expect(shown(colors).filter(isGreen)).toEqual([]);
      }
    },
  );
  it('are never green', () => {
    for (const { ground, shape, second } of JACKETS) expect([ground, shape, second].filter(isGreen)).toEqual([]);
  });
});

describe('the voices on the dial', () => {
  it('can be read, chosen or not', () => {
    for (const { color, ink } of VOICES) {
      expect(contrast(color, darkColors.raised)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(ink, color)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('are never green', () => expect(VOICES.filter(({ color }) => isGreen(color))).toEqual([]));
});

describe('the pens', () => {
  /** What a colour looks like over another, given as #aarrggbb. */
  const over = (wash: string, paper: string) => {
    const [alpha, ...top] = [1, 3, 5, 7].map(i => parseInt(wash.slice(i, i + 2), 16));
    const mixed = [1, 3, 5].map((i, n) => (top[n] * alpha + parseInt(paper.slice(i, i + 2), 16) * (255 - alpha)) / 255);
    return `#${mixed.map(part => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
  };

  it('leave the words readable on every paper, and can be told from it', () => {
    for (const { color, ink, dark } of Object.values(PAPERS)) {
      PENS.forEach((_, i) => {
        const washed = over(washOf(i, dark), color);
        expect(contrast(ink, washed)).toBeGreaterThanOrEqual(5.5);
        expect(contrast(washed, color)).toBeGreaterThanOrEqual(1.25);
      });
    }
  });
  it('stand out from the bar they lie on, and so does the check on them', () => {
    for (const { color } of PENS) {
      expect(contrast(color, darkColors.raised)).toBeGreaterThanOrEqual(3);
      expect(contrast(ON_PEN, color)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('leave room for what was found, whatever colours a cover has', () => {
    let [words, shape, both] = [99, 99, 99];
    for (const { color, ink, dark } of Object.values(PAPERS)) {
      for (let hue = 0; hue < 360; hue += 30) {
        for (const chroma of [0, 12, 40, 100]) {
          for (const tone of [5, 50, 95]) {
            const { primary } = colorsFromCover(hexFromArgb(Hct.from(hue, chroma, tone).toInt()), dark);
            for (const soft of [true, false]) {
              const lit = over(litOf(primary, soft), color);
              // What's being chosen has it over the letters, and what was found behind them.
              words = Math.min(words, contrast(ink, lit), contrast(over(litOf(primary, soft), ink), lit));
              shape = Math.min(shape, contrast(lit, color));
            }
            PENS.forEach((_, i) => {
              both = Math.min(both, contrast(ink, over(litOf(primary, false), over(washOf(i, dark), color))));
            });
          }
        }
      }
    }
    expect(words).toBeGreaterThanOrEqual(4.5);
    expect(both).toBeGreaterThanOrEqual(3);
    expect(shape).toBeGreaterThanOrEqual(1.25);
  });
  it('are never green', () => expect(PENS.filter(({ color, deep }) => isGreen(color) || isGreen(deep))).toEqual([]));
});

test('a page takes its light from a cover that gives one', () => {
  expect(['#0c6e5c', '#d6d6d6', null].filter(givesLight)).toEqual([]);
  expect(['#a9263a', '#012f50', '#ffb000'].filter(givesLight)).toHaveLength(3);
});
