import { chosenOn, coversOf, genreBooks } from '../src/data/chosen';
import genres from '../src/data/genres.json';
import home from '../src/data/home.json';
import { oncePerTitle } from '../src/data/library';
import type { Side } from '../src/data/types';

const subjects = home.sections.flatMap(section => (section.type === 'subjects' ? section.ids : []));

test.each<Side>(['read', 'listen'])('every subject has books to %s, and none twice', side => {
  expect(Object.keys(genres[side])).toEqual(subjects);
  for (const subject of subjects) {
    const books = chosenOn(subject, side);
    expect([subject, books.length >= 8]).toEqual([subject, true]);
    expect(oncePerTitle(books, '')).toEqual(books);
    expect(new Set(books.map(book => book.mediaType))).toEqual(new Set([side === 'read' ? 'texts' : 'audio']));
  }
});

test('the books are all in the list, and all of them are used', () => {
  const used = new Set([...Object.values(genres.read), ...Object.values(genres.listen)].flat());
  expect(
    genreBooks()
      .map(book => book.identifier)
      .sort(),
  ).toEqual([...used].sort());
});

test('a subject nobody chose books for has none', () => {
  expect(chosenOn('Beekeeping', 'read')).toEqual([]);
  expect(chosenOn('constructor', 'read')).toEqual([]);
});

test('no cover stands for two subjects', () => {
  for (const side of ['read', 'listen'] as const) {
    const covers = coversOf(subjects, side).flat();
    expect(covers.length).toBe(subjects.length * 3);
    expect(new Set(covers.map(book => book.itemId)).size).toBe(covers.length);
  }
});

test('no module shares its name with a data file, which the bundler would take instead', () => {
  const names: string[] = jest.requireActual('fs').readdirSync('src/data');
  expect(names.filter(name => name.endsWith('.json') && names.includes(name.replace('.json', '.ts')))).toEqual([]);
});
