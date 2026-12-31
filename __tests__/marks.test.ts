import { keepMark, marksIn, nextId, removeMark, sayMark, sayMarks, settle, type Mark } from '../src/data/marks';
import { sentenceAt, sentencesOf } from '../src/data/sentences';

const split = (text: string) => sentencesOf(text).map(([from, to]) => text.slice(from, to));

describe('the sentences of a paragraph', () => {
  test('end where they end', () => {
    const text = 'Down, down, down! Would the fall never come to an end? There was nothing else to do.';
    expect(split(text)).toEqual([
      'Down, down, down!',
      'Would the fall never come to an end?',
      'There was nothing else to do.',
    ]);
  });

  test('keep their quotation marks', () => {
    expect(split('"Dinah\'ll miss me!" (Dinah was the cat.) "I hope so."')).toEqual([
      '"Dinah\'ll miss me!"',
      '(Dinah was the cat.)',
      '"I hope so."',
    ]);
  });

  test("don't end after a name's short form", () => {
    expect(split('Mr. Bennet and Mrs. J. R. Long met Dr. Who at St. James. He left.')).toEqual([
      'Mr. Bennet and Mrs. J. R. Long met Dr. Who at St. James.',
      'He left.',
    ]);
    expect(split('It is I. Open the door.')).toEqual(['It is I.', 'Open the door.']);
  });

  test("don't end before what's said about them", () => {
    expect(split('“Hush!” said the Rabbit. “Oh dear… oh dear!” It ran.')).toEqual([
      '“Hush!” said the Rabbit.',
      '“Oh dear… oh dear!”',
      'It ran.',
    ]);
  });

  test('end in Hindi too, even where a scan has a bar for it', () => {
    expect(split('वह घर गया। उसने क्या देखा? सब चुप थे | फिर वह हँसा।')).toEqual([
      'वह घर गया।',
      'उसने क्या देखा?',
      'सब चुप थे |',
      'फिर वह हँसा।',
    ]);
  });

  test('take in everything but the spaces', () => {
    const text = '  First.  Second?   And a third without an end ';
    expect(split(text)).toEqual(['First.', 'Second?', 'And a third without an end']);
    expect(sentencesOf('   ')).toEqual([]);
  });

  test('are found by any of their letters', () => {
    const text = 'One is. Two is.';
    expect([0, 6, 7, 8, 14, 99].map(at => text.slice(...sentenceAt(text, at)!))).toEqual([
      'One is.',
      'One is.',
      'One is.',
      'Two is.',
      'Two is.',
      'Two is.',
    ]);
    expect(text.slice(...sentenceAt(`  ${text}`, 0)!)).toBeTruthy();
    expect(sentenceAt('', 0)).toBeNull();
  });
});

const mark = (over: Partial<Mark> = {}): Mark => ({
  id: nextId(),
  fileId: 'alice/a.epub',
  itemId: 'alice',
  block: 3,
  from: 5,
  to: 12,
  quote: 'nothing',
  note: '',
  color: 0,
  chapter: 'I. Down the Rabbit-Hole',
  ...over,
});

describe('marks', () => {
  test('are kept in the order of the book', () => {
    const [last, first, other] = [mark({ block: 9 }), mark(), mark({ fileId: 'other' })];
    [last, first, other].forEach(keepMark);
    expect(marksIn('alice/a.epub')).toEqual([first, last]);
    keepMark({ ...first, note: 'Why?', color: 2 });
    expect(marksIn('alice/a.epub')[0]).toEqual({ ...first, note: 'Why?', color: 2 });
    removeMark(last.id);
    expect(marksIn('alice/a.epub')).toHaveLength(1);
  });

  test('each have a number of their own, however fast they come', () => {
    const ids = Array.from({ length: 50 }, nextId);
    expect(new Set(ids).size).toBe(50);
  });

  test('stay with their words when those move', () => {
    const texts = ['', '', '', 'Now a line came in.', 'There was nothing else.'];
    expect(settle([mark()], texts)[0]).toMatchObject({ block: 4, from: 10, to: 17 });
    expect(settle([mark({ block: 4, from: 10, to: 17 })], texts)[0]).toMatchObject({ block: 4, from: 10 });
  });

  test('say so when their words are gone, but only once the whole book is there', () => {
    expect(settle([mark()], ['Something else.'])[0].block).toBe(-1);
    expect(settle([mark()], ['Something else.'], false)[0].block).toBe(3);
  });

  test('can be sent', () => {
    expect(sayMark(mark({ note: 'Why?' }), 'Alice', 'Lewis Carroll')).toBe('“nothing”\nAlice, Lewis Carroll\n\nWhy?');
    expect(sayMark(mark({ quote: '“Oh dear!”' }), 'Alice')).toBe('“Oh dear!”\nAlice');
    expect(sayMarks([mark(), mark({ chapter: 'II', note: 'Hm' })], 'Alice', 'Lewis Carroll')).toBe(
      'Alice\nLewis Carroll\n\nI. Down the Rabbit-Hole\n\n“nothing”\n\nII\n\n“nothing”\nHm',
    );
  });
});
