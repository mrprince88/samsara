import { aloudFrom, aloudText, romanNumber, secondsOf, spokenText, voiceFor } from '../src/data/aloud';
import { align, blockAt, nameOf, secondsAt } from '../src/data/both';
import type { Block } from '../src/data/epub';
import { accentsOf, type Voice } from '../src/data/voices';

const heading = (text: string): Block => ({ type: 'heading', text });
const text = (letters: number, word = 'word'): Block => ({
  type: 'text',
  text: `${word} `.repeat(Math.ceil(letters / (word.length + 1))).slice(0, letters - 1) + '.',
});

describe('what a voice says', () => {
  test('Roman numbers', () => {
    expect(['I', 'iv', 'XIV', 'XLII', 'xcix', 'cxii', 'mix', 'civil', 'ill', ''].map(romanNumber)).toEqual([
      1, 4, 14, 42, 99, 112, 0, 0, 0, 0,
    ]);
  });
  test('headings end like a sentence, with their numbers said as numbers', () => {
    expect(spokenText(heading('CHAPTER XIV\nThe Return'))).toMatch(/^CHAPTER 14\..*The Return\.$/);
    expect(spokenText(heading('IX.'))).toBe('9.');
    expect(spokenText(heading('What now?'))).toBe('What now?');
  });
  test('marks for the eye are left out', () => {
    expect(spokenText({ type: 'text', text: '[Illustration: A mole] He was _very_ tired.[12]' })).toBe(
      'He was very tired.',
    );
    expect(spokenText({ type: 'text', text: '* * *' })).toBe('');
    expect(spokenText({ type: 'rule' })).toBe('');
  });
  test('a text is read in its own language', () => {
    expect(voiceFor('eng', ['Once upon a time'])).toBe('en');
    expect(voiceFor('ger', ['Es war einmal'])).toBe('de');
    expect(voiceFor(null, ['Once upon a time'])).toBe('en');
    expect(voiceFor('eng', ['एक समय की बात है'])).toBe('hi');
  });
});

describe('the parts of a book that is read aloud', () => {
  const blocks = [
    heading('The Mole'), // 0
    heading('Contents'), // 1
    text(100), // 2
    heading('Chapter 1'), // 3
    heading('Spring'), // 4
    text(2000), // 5
    text(2000), // 6
    heading('Chapter 2'), // 7
    text(3000), // 8
  ];
  const contents = [
    { title: 'The Mole', index: 0 },
    { title: 'Contents', index: 1 },
    { title: 'Chapter 1', index: 3 },
    { title: 'Spring', index: 4 },
    { title: 'Chapter 2', index: 7 },
  ];
  const mole = aloudText('The Mole', blocks, contents);

  test('no lists, and a bare number goes with the name after it', () => {
    expect(mole.parts.map(part => [part.title, part.from, part.to])).toEqual([
      ['The Mole', 0, 1],
      ['Chapter 1 · Spring', 3, 7],
      ['Chapter 2', 7, 9],
    ]);
  });
  test('a story under its author’s name is called after itself', () => {
    const { parts } = aloudText('The Cask', [heading('Poe'), text(5000)], [{ title: 'Poe', index: 0 }]);
    expect(parts).toMatchObject([{ title: 'The Cask', from: 0, to: 2 }]);
  });
  test('it begins at the paragraph that was asked for', () => {
    expect(aloudFrom(mole, 6)).toEqual({ part: 1, letters: 10 + 7 + 2000 });
    expect(aloudFrom(mole, 1).part).toBe(1);
    expect(aloudFrom(mole, 99)).toEqual({ part: 0, letters: 0 });
    expect(secondsOf(1700)).toBe(100);
  });
  test('nothing to say makes no parts', () => {
    expect(aloudText('Pictures', [{ type: 'image', path: 'a.jpg' }], []).parts).toEqual([]);
  });
});

describe('a recording and the text it was read from', () => {
  test('names of chapters', () => {
    expect(nameOf('Chapter XIV: Dulce Domum')).toEqual({ number: 14, larger: 0, words: ['dulce', 'domum'] });
    expect(nameOf('Book 2, Chapter 5')).toMatchObject({ number: 5, larger: 2 });
    expect(nameOf('05 - The Twenty-First Day').number).toBe(5);
  });

  const sizes = [9000, 14000, 7000, 20000, 11000, 16000];
  const blocks = sizes.flatMap((size, i) => [heading(`Chapter ${i + 1}`), text(size / 2), text(size / 2)]);
  const book = aloudText(
    'A Book',
    blocks,
    sizes.map((_, i) => ({ title: `Chapter ${i + 1}`, index: i * 3 })),
  );
  const PACE = 14.5;
  const tracks = sizes.map((size, i) => ({ title: `Chapter ${i + 1}`, seconds: size / PACE + 22 }));

  test('a paragraph is found in the recording, and the other way round', () => {
    const way = align(book, tracks)!;
    expect(way).not.toBeNull();
    let before = 0;
    sizes.forEach((size, i) => {
      // The second half of each chapter.
      const real = before + 16 + size / 2 / PACE;
      expect(Math.abs(secondsAt(way, book, i * 3 + 2) - real)).toBeLessThan(20);
      expect(blockAt(way, book, real + 20)).toBe(i * 3 + 2);
      before += tracks[i].seconds;
    });
  });
  test('two chapters may be read in one go', () => {
    const joined = [
      tracks[0],
      { title: 'Chapters 2 and 3', seconds: tracks[1].seconds + tracks[2].seconds - 22 },
      ...tracks.slice(3),
    ];
    const way = align(book, joined)!;
    const before = joined[0].seconds + joined[1].seconds;
    expect(Math.abs(secondsAt(way, book, 9) - before)).toBeLessThan(30);
  });
  test('it isn’t guessed at when they don’t go together', () => {
    expect(align(book, tracks.slice(0, 2))).toBeNull();
    expect(align(book, [])).toBeNull();
    expect(align(book, [{ title: 'Something else', seconds: 60 }])).toBeNull();
    expect(align({ words: [], parts: [] }, tracks)).toBeNull();
  });
});

describe('the menu of voices', () => {
  const voice = (name: string, region: string, here = true): Voice => ({ name, region, place: `(${region})`, here });
  const all = [
    voice('en-us-x-b', 'US'),
    voice('en-us-x-a', 'US'),
    voice('en-in-x-a', 'IN', false),
    voice('en-gb-x-a', 'GB'),
  ];
  test('by accent, those on the phone first, each with a name', () => {
    expect(accentsOf(all, 'en').map(({ title, voices }) => [title, ...voices.map(one => one.title)])).toEqual([
      ['American', 'Avery', 'Riley'],
      ['British', 'Robin'],
      ['Indian', 'Kiran'],
    ]);
  });
  test('a voice keeps its name when it arrives', () => {
    const named = (voices: Voice[]) => accentsOf(voices, 'en').flatMap(a => a.voices.map(v => `${v.name} ${v.title}`));
    const arrived = all.map(one => ({ ...one, here: true })).reverse();
    expect(named(arrived).sort()).toEqual(named(all).sort());
  });
  test('no two in one place share a name, however many there are', () => {
    const many = Array.from({ length: 60 }, (_, i) => voice(`v${i}`, 'US'));
    const titles = accentsOf(many, 'en')[0].voices.map(one => one.title);
    expect(new Set(titles).size).toBe(60);
  });
  test('other languages go by the country', () => {
    expect(accentsOf([voice('hi-in-x-a', 'IN')], 'hi')[0].title).toBe('(IN)');
  });
});
