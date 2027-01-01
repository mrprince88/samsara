import { entryLabel, librariesFor, nuvioLink, opensAt, playsAt, scoredBy, wholePage } from '../src/data/entryLook';
import type { EntryKind, Placed } from '../src/data/lists';

const entry = (kind: EntryKind, links: [name: string, url: string][] = []) => ({
  kind,
  links: links.map(([name, url]) => ({ name, url })),
});
const IMDB: [string, string] = ['IMDb', 'https://www.imdb.com/title/tt0000001/'];

test('a talk or a podcast plays wherever its link leads', () => {
  expect(playsAt(entry('talk', [['YouTube', 'https://youtu.be/abc']]))?.name).toBe('YouTube');
  expect(playsAt(entry('talk', [['Series website', 'https://talks.example/one']]))?.name).toBe('Series website');
  expect(playsAt(entry('podcast', [['Podcast', 'https://show.example']]))?.name).toBe('Podcast');
  expect(playsAt(entry('talk'))).toBeNull();
});

test('a film or a documentary only plays where it can be seen', () => {
  expect(playsAt(entry('film', [IMDB, ['Letterboxd', 'https://letterboxd.com/film/one/']]))).toBeNull();
  expect(playsAt(entry('doc', [IMDB, ['YouTube', 'https://www.youtube.com/watch?v=abc']]))?.name).toBe('YouTube');
  expect(playsAt(entry('doc', [['Watch', 'https://shop.example/film']]))?.name).toBe('Watch');
  expect(playsAt(entry('doc', [IMDB, ['About', 'https://notyoutube.com.example/']]))).toBeNull();
  // A book is read at the archive, whatever its links say.
  expect(playsAt(entry('book', [['Watch', 'https://www.youtube.com/watch?v=abc']]))).toBeNull();
});

test('films and shows have a page in Nuvio, by their number at IMDb', () => {
  const at = (kind: EntryKind, links: [string, string][], episodes: number | null = null) =>
    nuvioLink({ ...entry(kind, links), episodes });
  const boxd: [string, string] = ['Letterboxd', 'https://letterboxd.com/film/one/'];
  expect(at('film', [IMDB, boxd])).toBe('nuvio://meta?type=movie&id=tt0000001');
  expect(at('tv', [IMDB])).toBe('nuvio://meta?type=series&id=tt0000001');
  expect(at('anime', [IMDB])).toBe('nuvio://meta?type=series&id=tt0000001');
  expect(at('anime', [IMDB, boxd])).toBe('nuvio://meta?type=movie&id=tt0000001');
  expect(at('doc', [IMDB])).toBe('nuvio://meta?type=movie&id=tt0000001');
  expect(at('doc', [IMDB], 6)).toBe('nuvio://meta?type=series&id=tt0000001');
  expect(at('talk', [IMDB])).toBeNull();
  expect(at('film', [boxd])).toBeNull();
});

test('a picture for a whole page is asked for by the size in its address', () => {
  expect(wholePage('https://pictures.example/M/one._V1_QL75_UX400_.jpg')).toBe(
    'https://pictures.example/M/one._V1_QL75_UX1000_.jpg',
  );
  expect(wholePage('https://i.ytimg.com/vi/abc/mqdefault.jpg')).toBe('https://i.ytimg.com/vi/abc/maxresdefault.jpg');
  expect(wholePage('https://pictures.example/one.jpg')).toBe('https://pictures.example/one.jpg');
});

test('a score is named after the website it is from', () => {
  expect(scoredBy(entry('film', [IMDB]))).toBe('IMDb');
  expect(scoredBy(entry('book', [['Goodreads', 'https://books.example']]))).toBe('Goodreads');
  expect(scoredBy(entry('talk', [['YouTube', 'https://youtu.be/abc']]))).toBeNull();
});

test('a screen reader hears what it is and what was said of it', () => {
  const film = { ...entry('film'), title: 'Nosferatu', creator: null, kept: false, free: false, aloud: false };
  expect(entryLabel(film as unknown as Placed)).toBe('Nosferatu, Film');
  const book = { ...film, kind: 'book', title: 'Walden', creator: 'Henry David Thoreau', kept: true, free: true };
  expect(entryLabel(book as unknown as Placed)).toBe('Walden, Henry David Thoreau, Book, bookmarked, free to read');
});

it('opens a film in Nuvio for who has it, and otherwise where it plays', () => {
  const film = entry('film', [
    ['IMDb', 'https://www.imdb.com/title/tt0000001/'],
    ['YouTube', 'https://youtu.be/abc'],
  ]);
  expect(opensAt({ ...film, episodes: null }, true)).toMatch(/^nuvio:/);
  expect(opensAt({ ...film, episodes: null }, false)).toBe('https://youtu.be/abc');
  expect(opensAt({ ...entry('book', [['Goodreads', 'https://books.example']]), episodes: null }, true)).toBeNull();
});

test('a book that isn’t free is looked for by its title and first author, and nothing else', () => {
  const asked = (title: string, creator: string | null) =>
    librariesFor({ title, creator }).map(({ url }) => new URL(url).searchParams.get('q'));
  expect(asked('Batman: Knightfall', 'Chuck Dixon, Doug Moench')).toEqual(
    Array(2).fill('Batman Knightfall Chuck Dixon'),
  );
  expect(asked('What If?', 'Ann Lee & Bo Ray')).toEqual(Array(2).fill('What If Ann Lee'));
  expect(asked('गोदान', null)).toEqual(Array(2).fill('गोदान'));
  expect(librariesFor({ title: 'A & B', creator: null })[1].url).toBe('https://search.worldcat.org/search?q=A%20B');
});
