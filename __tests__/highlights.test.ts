import {
  BREAK,
  highlightsIn,
  holds,
  keepHighlight,
  nextId,
  overlap,
  partIn,
  plainQuote,
  quoteOf,
  removeHighlight,
  sayHighlight,
  sayHighlights,
  settle,
  spanning,
  type Highlight,
} from '../src/data/highlights';

const highlight = (over: Partial<Highlight> = {}): Highlight => ({
  id: nextId(),
  fileId: 'alice/a.epub',
  itemId: 'alice',
  block: 3,
  from: 5,
  lastBlock: 3,
  to: 12,
  quote: 'nothing',
  note: '',
  color: 0,
  chapter: 'I. Down the Rabbit-Hole',
  ...over,
});

const at = (block: number, from: number, lastBlock: number, to: number) => ({ block, from, lastBlock, to });

describe('a stretch of a book', () => {
  const texts = ['“Hush!” said the Rabbit.', '', 'Alice was silent.', 'It ran away.'];

  test('has the words from one letter up to another', () => {
    expect(quoteOf(texts, at(0, 1, 0, 6))).toBe('Hush!');
    expect(quoteOf(texts, at(0, 17, 2, 5))).toBe(`Rabbit.${BREAK}Alice`);
    expect(quoteOf(texts, at(0, 0, 3, 12))).toBe([texts[0], texts[2], texts[3]].join(BREAK));
    expect(quoteOf(texts, at(9, 0, 9, 4))).toBe('');
    expect(quoteOf(texts, at(2, 3, 9, 4))).not.toBe('');
  });

  test('covers the paragraphs in the middle from side to side', () => {
    const one = at(4, 10, 6, 7);
    expect([4, 5, 6].map(block => partIn(one, block, 50))).toEqual([
      [10, 50],
      [0, 50],
      [0, 7],
    ]);
    expect(partIn(at(4, 10, 4, 20), 4, 50)).toEqual([10, 20]);
  });

  test('touches another only if they share a letter', () => {
    expect(overlap(at(1, 0, 1, 5), at(1, 5, 1, 9))).toBe(false);
    expect(overlap(at(1, 0, 1, 6), at(1, 5, 1, 9))).toBe(true);
    expect(overlap(at(1, 0, 3, 2), at(2, 7, 2, 9))).toBe(true);
    expect(overlap(at(1, 0, 3, 2), at(3, 2, 4, 9))).toBe(false);
    expect(holds(at(1, 4, 3, 2), at(2, 0, 2, 900))).toBe(true);
    expect(holds(at(1, 4, 3, 2), at(1, 3, 1, 9))).toBe(false);
  });

  test('can be joined with another', () => {
    expect(spanning(at(1, 4, 1, 9), at(1, 2, 1, 6))).toEqual(at(1, 2, 1, 9));
    expect(spanning(at(2, 4, 2, 9), at(1, 8, 2, 6))).toEqual(at(1, 8, 2, 9));
    expect(spanning(at(1, 4, 5, 1), at(2, 0, 2, 3))).toEqual(at(1, 4, 5, 1));
  });
});

describe('highlights', () => {
  test('are kept in the order of the book', () => {
    const [last, first, other] = [highlight({ block: 9, lastBlock: 11 }), highlight(), highlight({ fileId: 'other' })];
    [last, first, other].forEach(keepHighlight);
    expect(highlightsIn('alice/a.epub')).toEqual([first, last]);
    keepHighlight({ ...first, note: 'Why?', color: 2 });
    expect(highlightsIn('alice/a.epub')[0]).toEqual({ ...first, note: 'Why?', color: 2 });
    removeHighlight(last.id);
    expect(highlightsIn('alice/a.epub')).toHaveLength(1);
  });

  test('each have a number of their own, however fast they come', () => {
    const ids = Array.from({ length: 50 }, nextId);
    expect(new Set(ids).size).toBe(50);
  });

  test('stay with their words when those move', () => {
    const texts = ['', '', '', 'Now a line came in.', 'There was nothing else.'];
    expect(settle([highlight()], texts)[0]).toMatchObject(at(4, 10, 4, 17));
    expect(settle([highlight({ block: 4, lastBlock: 4, from: 10, to: 17 })], texts)[0]).toMatchObject({
      block: 4,
      from: 10,
    });
  });

  test('stay with their words over more than one paragraph', () => {
    const texts = ['New.', 'It was all', 'over in a', 'moment. And then', 'nothing.'];
    const one = highlight({ ...at(0, 7, 2, 7), quote: ['all', 'over in a', 'moment.'].join(BREAK) });
    expect(settle([one], texts)[0]).toMatchObject(at(1, 7, 3, 7));
    expect(settle([one], texts.slice(0, 3))[0]).toMatchObject({ block: -1, lastBlock: -1 });
  });

  test('say so when their words are gone, but only once the whole book is there', () => {
    expect(settle([highlight()], ['Something else.'])[0].block).toBe(-1);
    expect(settle([highlight()], ['Something else.'], false)[0].block).toBe(3);
  });

  test('keep their paragraphs apart when they are shown, copied or sent', () => {
    const quote = `It  was\nall${BREAK}over.`;
    expect(plainQuote(quote)).toBe('It was all\nover.');
    expect(sayHighlight({ quote, note: '' }, 'Alice')).toBe('“It was all\nover.”\nAlice');
  });

  test('can be sent', () => {
    expect(sayHighlight(highlight({ note: 'Why?' }), 'Alice', 'Lewis Carroll')).toBe(
      '“nothing”\nAlice, Lewis Carroll\n\nWhy?',
    );
    expect(sayHighlight(highlight({ quote: '“Oh dear!”' }), 'Alice')).toBe('“Oh dear!”\nAlice');
    expect(sayHighlights([highlight(), highlight({ chapter: 'II', note: 'Hm' })], 'Alice', 'Lewis Carroll')).toBe(
      'Alice\nLewis Carroll\n\nI. Down the Rabbit-Hole\n\n“nothing”\n\nII\n\n“nothing”\nHm',
    );
  });
});
