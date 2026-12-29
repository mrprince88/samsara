import { colorsFromCover, darkColors, lightColors } from '../src/theme/colors';
import { openingWords, piecesOfScan } from '../src/data/beginning';
import type { Block } from '../src/data/epub';
import { chapterAt, chapterName, minutesInto, minutesLeft, sayMinutes } from '../src/data/place';
import { parsePlainText } from '../src/data/textBook';
import { PAPERS } from '../src/theme/papers';

const FILLER =
  'He walked along the river until the lamps were lit, and nobody he met could tell him the way to the old mill.';

describe('how a scanned book begins', () => {
  const scan = (...pieces: string[]) => openingWords(piecesOfScan(pieces.join('\n\n')));

  it('is what follows the first chapter, not the list of chapters', () => {
    const words = scan(
      'CHAPTER I',
      'The River .... 1',
      'CHAPTER II',
      'The Mill .... 20',
      'CHAPTER  I',
      'THE  RIVER',
      `IT  was  a  cold  evening  in  the  month  of  March  when  Tom\nset  out  from  the  vil-\nlage  with  a  basket  under  his  arm.  ${FILLER}`,
    );
    expect(words).toMatch(/^It was a cold evening in the month of March when Tom set out from the village with/);
  });

  it('gets back a large first letter that was not read, if the book leaves no doubt', () => {
    const rest = `You don't know him. "You don't," said she. You don't mind? ${FILLER}`;
    expect(scan('CHAPTER I', `OU don't know about me, but that is no matter. ${FILLER} ${FILLER}`, rest)).toMatch(
      /^You don't know about me/,
    );
  });

  it('is nothing at all when the first paragraph is a smudge, though the second is clean', () => {
    expect(
      scan('CHAPTER I', `T | ^e m*n ca~e d<wn t{e st%irs and we|t aw_y into t#e n@ght ${FILLER}`, FILLER),
    ).toBeNull();
  });

  it('is nothing in a book that has no first chapter', () => {
    expect(scan('A LIST OF PLANTS', FILLER, FILLER)).toBeNull();
  });
});

test('a typed book begins after its verse and its summary', () => {
  const { blocks } = parsePlainText(
    [
      'CHAPTER I',
      '  O who will go,\n  And who will stay,\n  And who will ride',
      'Summary: A boy leaves.',
      '“Tom!”',
      'No answer.',
      `“Tom!” ${FILLER} ${FILLER}`,
      FILLER,
    ].join('\n\n'),
    false,
  );
  const words = openingWords(
    blocks.map(block => ('text' in block ? block.text : '')),
    blocks.map(block => block.type !== 'text'),
  );
  expect(words).toMatch(/^“Tom!”\nNo answer\.\n“Tom!” He walked/);
});

describe('a place in a book', () => {
  const text = (length: number): Block => ({ type: 'text', text: 'four '.repeat(length / 5) });
  const blocks: Block[] = [
    { type: 'heading', text: 'I' },
    text(1330),
    text(2660),
    { type: 'heading', text: 'II' },
    text(1330),
  ];
  const contents = [
    { title: 'I', index: 0 },
    { title: 'II', index: 3 },
  ];
  const sums = minutesInto(blocks);

  it('knows its chapter', () => {
    expect([0, 2, 3, 4].map(block => chapterAt(contents, block))).toEqual([0, 0, 1, 1]);
    expect(chapterAt([{ title: 'I', index: 2 }], 0)).toBe(-1);
  });

  it('knows how long there is to the end of the chapter, and of the book without any', () => {
    expect(minutesLeft(sums, contents, 0)).toBeCloseTo(3, 1);
    expect(minutesLeft(sums, contents, 2)).toBeCloseTo(2, 1);
    expect(minutesLeft(sums, contents, 4)).toBeCloseTo(1, 1);
    expect(minutesLeft(sums, [], 0)).toBeCloseTo(4, 1);
  });

  it('is said the way people say it', () => {
    expect([0.2, 4.4, 59, 131, 180].map(sayMinutes)).toEqual([
      'Under a minute',
      '4 min',
      '59 min',
      '2 h 10 min',
      '3 h',
    ]);
  });
});

test('chapters are named, not shouted', () => {
  expect(chapterName('CHAPTER I.\nDOWN THE RABBIT-HOLE')).toBe('Chapter I. Down the Rabbit-Hole');
  expect(chapterName('I—DOWN THE RABBIT-HOLE')).toBe('I—Down the Rabbit-Hole');
  expect(chapterName("SAM'L GABRIEL'S SONS")).toBe("Sam'l Gabriel's Sons");
  expect(chapterName('CHAPTER XLII.')).toBe('Chapter XLII');
  expect(chapterName("Transcriber's Notes:")).toBe("Transcriber's Notes");
  expect(chapterName('Mr. Bennet goes to town')).toBe('Mr. Bennet goes to town');
  expect(chapterName('I.')).toBe('I');
});

describe.each(Object.values(PAPERS))('$name paper', ({ color, ink, dark }) => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  it('has ink that is easy to read', () => expect(contrast(ink, color)).toBeGreaterThanOrEqual(10));
  it('shows the small print and the line at its foot, whatever the cover', () => {
    const all = [dark ? darkColors : lightColors];
    for (const cover of ['#B3261E', '#0B57D0', '#146C2E', '#F9AB00', '#7B1FA2', '#808080', '#5D4037', '#00ACC1'])
      all.push(colorsFromCover(cover, dark));
    for (const { muted, accent, text } of all) {
      expect(contrast(muted, color)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(text, color)).toBeGreaterThanOrEqual(7);
      expect(contrast(accent, color)).toBeGreaterThanOrEqual(3);
    }
  });
});
