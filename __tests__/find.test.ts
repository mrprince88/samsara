import type { Block, Contents } from '../src/data/epub';
import { around, canFind, findIn, fold, rowsOf, rowsWithPlaces, wordsToFind } from '../src/data/find';
import { boxesIn } from '../src/data/scans';

const found = (text: string, words: string) => findIn([fold(text)], words).map(({ from, to }) => text.slice(from, to));

describe('a text as a search sees it', () => {
  test('is letter for letter as long as it was', () => {
    for (const text of ['Café — “Ça va?”', 'İstanbul ﬁn', 'क़लम ज़िंदगी', '한국어', '𝒜 naïve', 'ẞtraße', 'Ω ς']) {
      expect(fold(text)).toHaveLength(text.length);
    }
  });

  test('has no accents, capitals or curly quotes', () => {
    expect(fold('Émile’s “Café”')).toBe('emile\'s "cafe"');
    expect(fold('Ἀθῆναι')).toBe('αθηναι');
  });
});

describe('looking for words', () => {
  test('finds them from the start of a word, whatever comes after', () => {
    expect(found('The rabbit, two Rabbits and a jackrabbit.', 'rabbit')).toEqual(['rabbit', 'Rabbit']);
    expect(found('Darcy’s sister', "darcy's")).toEqual(['Darcy’s']);
  });

  test('takes any space or dash between them', () => {
    expect(found('Oh dear!  Oh\n dear! Oh-dear.', 'oh dear')).toEqual(['Oh dear', 'Oh\n dear', 'Oh-dear']);
    expect(found('The Rabbit-Hole', 'rabbit hole')).toEqual(['Rabbit-Hole']);
  });

  test('takes signs for what they are', () => {
    expect(found('What (if) it costs $5.00?', '(if)')).toEqual(['(if)']);
    expect(found('It costs 5500 or 5.00', '5.00')).toEqual(['5.00']);
    expect(found('a [b] c', '[b')).toEqual([]);
  });

  test('finds Hindi with or without the dot below', () => {
    expect(found('उसकी ज़िंदगी और क़लम', 'जिंदगी')).toEqual(['ज़िंदगी']);
    expect(found('उसकी जिंदगी', 'ज़िंदगी')).toEqual(['जिंदगी']);
    expect(found('पढ़ना लिखना', 'पढना')).toEqual(['पढ़ना']);
    expect(found('कलम', 'लम')).toEqual([]);
  });

  test('finds Chinese anywhere in a line', () => {
    expect(found('我是一只猫', '猫')).toEqual(['猫']);
  });

  test('needs more than one letter', () => {
    expect([canFind('a'), canFind(' . '), canFind('oh'), canFind('猫')]).toEqual([false, false, true, true]);
    expect(findIn(['a a a'], 'a')).toEqual([]);
  });

  test('is quick in a long book', () => {
    const page = 'It was the best of times, it was the worst of times, and the rabbit said nothing about it. ';
    const texts = Array.from({ length: 12000 }, () => fold(page.repeat(3)));
    const begun = Date.now();
    expect(findIn(texts, 'rabbit')).toHaveLength(36000);
    expect(Date.now() - begun).toBeLessThan(1500);
  });
});

test('pictures and rules are passed over, and the words of a book are worked out once', () => {
  const blocks = [
    { type: 'heading', text: 'One', level: 1 },
    { type: 'rule' },
    { type: 'text', text: 'Été' },
  ] as unknown as Block[];
  expect(wordsToFind(blocks)).toEqual(['one', '', 'ete']);
  expect(wordsToFind(blocks)).toBe(wordsToFind(blocks));
});

describe('what stands around a find', () => {
  const text =
    'Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do.';
  const at = (word: string) => ({ from: text.indexOf(word), to: text.indexOf(word) + word.length });

  test('begins with a whole word', () => {
    expect(around(text, at('bank'))[0]).toBe('…sitting by her sister on the ');
  });

  test('is all there at the start of a paragraph', () => {
    expect(around(text, at('Alice'))).toEqual(['', 'Alice', text.slice(5, 115)]);
    expect(around(text, at('beginning'))[0]).toBe('Alice was ');
  });

  test('ends with a whole word, and says that it goes on', () => {
    const long = text.repeat(3);
    expect(around(long, at('Alice'))[2]).toMatch(/^ was beginning .* \S+…$/);
    expect(long).toContain(around(long, at('Alice'))[2].slice(0, -1));
    expect(long[5 + around(long, at('Alice'))[2].length - 1]).toBe(' ');
  });

  test('never cuts what was found', () => {
    for (let from = 0; from < text.length; from++) {
      expect(around(text, { from, to: from + 1 })[1]).toBe(text[from]);
    }
  });
});

describe('the list of finds', () => {
  const contents: Contents[] = [
    { title: 'I. The Rabbit', index: 1 },
    { title: 'II. The Pool', index: 5 },
  ];
  const texts = ['rabbit', 'I. THE RABBIT', 'rabbit rabbit', 'rabbit rabbit rabbit', '', 'II. THE POOL', 'a rabbit'];
  const finds = findIn(texts.map(fold), 'rabbit');
  const rows = (open: number[]) => rowsOf(finds, texts, contents, new Set(open));

  test('is under its chapters, a few of each', () => {
    expect(rows([]).map(({ type }) => type)).toEqual([
      'chapter',
      'find',
      'chapter',
      'find',
      'find',
      'find',
      'more',
      'chapter',
      'find',
    ]);
  });

  test("leaves out a chapter's own name, unless there's nothing else", () => {
    expect(rows([])).toContainEqual(expect.objectContaining({ type: 'chapter', count: 5 }));
    const only = rowsOf(findIn(texts.map(fold), 'pool'), texts, contents, new Set());
    expect(only.map(({ type }) => type)).toEqual(['chapter', 'find']);
  });

  test('shows a chapter whole once asked', () => {
    expect(rows([0]).filter(({ type }) => type === 'find')).toHaveLength(7);
    expect(rows([0]).some(({ type }) => type === 'more')).toBe(false);
  });

  test('has a key for each', () => {
    const keys = rows([0]).map(({ key }) => key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test('says where each is in a book without chapters', () => {
    expect(rowsWithPlaces(finds.slice(0, 1), block => `Page ${block + 1}`)).toEqual([
      expect.objectContaining({ type: 'find', place: 'Page 1' }),
    ]);
  });
});

describe('words on the picture of a page', () => {
  const word = (text: string, [left, bottom, right, top]: number[]) =>
    `<WORD coords="${left},${bottom},${right},${top}" x-confidence="80">${text}</WORD>`;
  const xml =
    '<OBJECT data="x" type="image/x.djvu" width="1000" height="2000"><PARAGRAPH><LINE>' +
    `${word('The ', [100, 220, 180, 200])}${word('White ', [200, 220, 300, 200])}${word(
      'Rabbit ',
      [310, 224, 420, 200],
    )}` +
    `</LINE><LINE>${word('white ', [100, 320, 200, 300])}</LINE><LINE>${word('rabbit&apos;s', [100, 420, 200, 400])}` +
    '</LINE></PARAGRAPH></OBJECT>';

  test('are found with their places', () => {
    expect(boxesIn(xml, 'rabbit')).toEqual([
      [0.31, 0.1, 0.42, 0.112],
      [0.1, 0.2, 0.2, 0.21],
    ]);
  });

  test('are in one box on a line, and in two over two lines', () => {
    expect(boxesIn(xml, 'white rabbit')).toEqual([
      [0.2, 0.1, 0.42, 0.112],
      [0.1, 0.15, 0.2, 0.16],
      [0.1, 0.2, 0.2, 0.21],
    ]);
  });

  test('are nowhere if the page has no size', () => {
    expect(boxesIn('<OBJECT></OBJECT>', 'rabbit')).toEqual([]);
  });
});
