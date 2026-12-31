import { dayOf, episodesOf, stretchesOf } from '../src/data/episodes';
import { getDetail, getFile, getFiles, getPlayable, refreshDetail } from '../src/data/library';
import { mapSearchDoc } from '../src/data/mappers';
import { dressed, hindiBooks, hindiBooksNamed, ownHindiBooks, showOf, showsIn, showsNamed } from '../src/data/ours';
import { Player } from '../src/native';
import {
  heardIn,
  heardOf,
  nextEpisode,
  playEpisode,
  playItem,
  showArt,
  TO_THE_END,
  usePlayer,
  type Track,
} from '../src/state/player';
import { isDrawn, jacketOf, motifOf, wordsOn } from '../src/theme/jackets';

const shows = [...showsIn('radio'), ...showsIn('hindi')];
const suspense = showOf('OTRR_Suspense_Singles')!;
const queued = () => {
  const [json, index, positionMs] = jest.mocked(Player.setQueue).mock.lastCall!;
  return { tracks: (JSON.parse(json) as { tracks: Track[] }).tracks, index, positionMs };
};

const nothingOn = () => usePlayer.setState({ queue: { title: '', tracks: [] }, index: -1 });

beforeEach(() => {
  jest.mocked(Player.setQueue).mockClear();
  jest.mocked(Player.progressOf).mockReturnValue('');
  jest.mocked(Player.heardIn).mockReturnValue('');
  nothingOn();
});

test('every show has the episodes it says it has, and every list has its show', () => {
  const names: string[] = jest.requireActual('fs').readdirSync('android/app/src/main/assets/episodes');
  const lists = names.map(name => name.replace('.tsv', ''));
  expect(lists.sort()).toEqual(shows.map(show => show.id).sort());
  for (const show of shows) {
    const episodes = episodesOf(show);
    expect([show.id, episodes.length]).toEqual([show.id, show.parts]);
    expect(new Set(episodes.map(episode => episode.fileId)).size).toBe(episodes.length);
    for (const { title, url, seconds, size, date } of episodes) {
      expect(title.trim()).not.toBe('');
      expect(url).toMatch(/^https:\/\/archive\.org\/download\/[^/]+\/[^?#]+\.mp3$/i);
      expect(seconds).toBeGreaterThan(0);
      expect(size).toBeGreaterThan(0);
      expect(date).toMatch(/^(\d{4}(-\d\d(-\d\d)?)?)?$/);
    }
  }
});

test('every one of them has a drawn cover with its name on it', () => {
  for (const { coverArt, title } of [...shows.map(show => show.item), ...ownHindiBooks()]) {
    expect(isDrawn(coverArt)).toBe(true);
    expect([title, wordsOn(coverArt)]).toEqual([title, expect.stringMatching(/\S/)]);
    expect(jacketOf(coverArt)).toBeDefined();
    expect(motifOf(coverArt, true)).toMatch(/^(sun|rings|moon|steps|arch|bars|planet|hills|waves)$/);
  }
});

test('the Hindi books are named in Hindi, and none is there twice', () => {
  const names = ownHindiBooks().map(({ title, creator }) => `${title}/${creator}`);
  expect(names.length).toBeGreaterThan(90);
  expect(new Set(names).size).toBe(names.length);
  expect(names.filter(name => !/^[\u0900-\u097f]/.test(name))).toEqual([]);
  expect(hindiBooks().map(doc => mapSearchDoc(doc)?.title)).toEqual(ownHindiBooks().map(book => book.title));
});

test('the archive’s own names for them give way to the app’s', () => {
  const found = mapSearchDoc({
    identifier: 'OTRR_Suspense_Singles',
    title: 'Suspense - Single Episodes',
    creator: 'Old Time Radio Researchers Group',
    mediatype: 'audio',
  })!;
  expect(found).toMatchObject({ title: 'Suspense', creator: '908 episodes' });
  const other = { itemId: 'emma', title: 'Emma', creator: 'Jane Austen', mediaType: 'texts', coverArt: '' } as const;
  expect(dressed(other)).toBe(other);
});

test('stretches cover a show from its first episode to its last', () => {
  for (const show of shows) {
    const episodes = episodesOf(show);
    const stretches = stretchesOf(episodes);
    expect(stretches.length).not.toBe(1);
    if (stretches.length === 0) continue;
    expect(stretches[0].from).toBe(0);
    expect(stretches[stretches.length - 1].to).toBe(episodes.length);
    stretches.slice(1).forEach(({ from }, i) => expect(from).toBe(stretches[i].to));
    expect(new Set(stretches.map(({ name }) => name)).size).toBe(stretches.length);
    for (const { name } of stretches) expect(name).toMatch(show.years ? /^\d{4}(–\d\d)?$/ : /\S/);
  }
  expect(stretchesOf(episodesOf(showOf('hindi-premchand')!)).map(({ name }) => name)).toEqual([
    'Stories',
    'Novels',
    'From Tolstoy',
  ]);
});

test('a date says as much as is known', () => {
  expect(['1942-08-19', '1949', '1949-03', ''].map(dayOf)).toEqual(['19 August 1942', '1949', 'March 1949', '']);
});

test('a show’s page needs neither the internet nor the database', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch');
  fetch.mockClear();
  expect(await refreshDetail(suspense.id)).toMatchObject({ title: 'Suspense', parts: 908, mainFile: null });
  expect(getDetail(suspense.id)?.description).toBe(suspense.about);
  // Two episodes can have one title. Both are played.
  expect(getPlayable(suspense.id)).toHaveLength(908);
  const [, , third] = getFiles(suspense.id);
  expect(getFile(third.fileId)).toBe(third);
  expect(getFile(`${suspense.id}/nothing.mp3`)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('a gathered recording plays from the item it belongs to', () => {
  const [first] = getFiles('hindi-premchand');
  expect(first.fileId.startsWith('hindi-premchand/')).toBe(true);
  expect(first.url).not.toContain('hindi-premchand');
  expect(first.episode).toBe(true);
});

test('shows are found by their name, in either language', () => {
  const found = (term: string) => showsNamed(term).map(item => item.title);
  expect(found('suspense')).toEqual(['Suspense']);
  expect(found('johnny dollar')).toEqual(['Yours Truly, Johnny Dollar']);
  expect(found('प्रेमचंद')).toEqual(['Premchand']);
  expect(found('premchand')).toEqual(['Premchand']);
  expect(found('radio').length).toBeGreaterThanOrEqual(45);
  expect([found('the'), found(''), found('of'), found('the show')]).toEqual([[], [], [], []]);
});

test('Hindi books are found in Hindi letters and in English ones, however they are spelled', () => {
  const found = (term: string, by?: 'any' | 'title' | 'author') => hindiBooksNamed(term, by).map(item => item.title);
  for (const term of ['कामायनी', 'kamayani', 'Kaamaayani']) expect(found(term)).toEqual(['कामायनी']);
  for (const term of ['गबन', 'ग़बन', 'gaban']) expect(found(term)).toEqual(['ग़बन']);
  for (const term of ['चन्द्रकान्ता', 'चंद्रकांता', 'chandrakanta'])
    expect(found(term)).toEqual(['चंद्रकांता', 'चंद्रकांता संतति']);
  expect(found('प्रेमचंद').length).toBeGreaterThan(15);
  expect(found('premchand')).toEqual(found('प्रेमचन्द'));
  expect(found('godan premchand')).toEqual(['गोदान']);
  expect(found('तुलसीदास', 'title')).toEqual(['तुलसीदास']);
  expect(found('तुलसीदास', 'author')).toEqual(['श्रीरामचरितमानस', 'विनय पत्रिका', 'कवितावली']);
  expect([found('emma'), found('ki'), found('')]).toEqual([[], [], []]);
});

/* ---- Playing ---- */

const files = () => getFiles(suspense.id);

test('an episode is followed by those after it, and not by all thousand', () => {
  playEpisode(files(), 300);
  const { tracks, index, positionMs } = queued();
  expect(tracks).toHaveLength(100);
  expect(tracks[index]).toMatchObject({ id: files()[300].fileId, episode: true, title: files()[300].title });
  expect(positionMs).toBe(0);
  playEpisode(files(), 0);
  expect(queued()).toMatchObject({ index: 0 });
  playEpisode(files(), 907);
  expect(queued().tracks[queued().index].id).toBe(files()[907].fileId);
});

test('an episode goes on from where it was left, unless it was heard to the end', () => {
  jest.mocked(Player.heardIn).mockReturnValue(`${files()[4].fileId}\t600000\n${files()[5].fileId}\t-1`);
  expect(heardIn(suspense.id).get(files()[5].fileId)).toBe(TO_THE_END);
  playEpisode(files(), 4);
  expect(queued().positionMs).toBe(600000);
  playEpisode(files(), 5);
  expect(queued().positionMs).toBe(0);
});

test('a show goes on in the episode that was begun, or in the next one that hasn’t been heard', () => {
  expect(nextEpisode(suspense.id)).toBe(0);
  expect(heardOf(suspense.id)).toBeNull();
  jest.mocked(Player.progressOf).mockReturnValue(`${files()[4].fileId}\n600000`);
  expect(nextEpisode(suspense.id)).toBe(4);
  expect(heardOf(suspense.id)!.left).toBeCloseTo(files()[4].seconds - 600);
  playItem(suspense.id);
  expect(queued()).toMatchObject({ positionMs: 600000 });

  // The fifth was heard to the end, and the sixth on another day.
  jest.mocked(Player.heardIn).mockReturnValue(`${files()[4].fileId}\t-1\n${files()[5].fileId}\t-1`);
  expect(nextEpisode(suspense.id)).toBe(6);
  nothingOn();
  playItem(suspense.id);
  expect(queued().tracks[queued().index].id).toBe(files()[6].fileId);
  expect(queued().positionMs).toBe(0);
});

test('after the last episode it starts again', () => {
  const last = files()[907].fileId;
  jest.mocked(Player.progressOf).mockReturnValue(`${last}\n0`);
  jest.mocked(Player.heardIn).mockReturnValue(`${last}\t-1`);
  expect(nextEpisode(suspense.id)).toBe(0);
  playItem(suspense.id);
  expect(queued()).toMatchObject({ index: 0, positionMs: 0 });
});

test('the system gets a picture of a drawn cover, as soon as there is one', () => {
  const list = getFiles(suspense.id);
  const sent = () => queued().tracks;
  jest.mocked(Player.artOf).mockReturnValue('');
  playEpisode(list, 0);
  // Empty, and not the picture that archive.org has for it: a sound wave.
  expect(new Set(sent().map(track => track.art))).toEqual(new Set(['']));

  showArt('another-book', 'content://covers/a.png');
  expect(Player.setArt).not.toHaveBeenCalled();
  showArt(suspense.id, 'content://covers/a.png');
  showArt(suspense.id, 'content://covers/a.png');
  expect(Player.setArt).toHaveBeenCalledTimes(1);
  const [json, itemId, art] = jest.mocked(Player.setArt).mock.lastCall!;
  expect([itemId, art]).toEqual([suspense.id, 'content://covers/a.png']);
  expect((JSON.parse(json).tracks as Track[]).every(track => track.art === art)).toBe(true);

  // The next time it's there from the start.
  jest.mocked(Player.artOf).mockReturnValue('content://covers/a.png');
  playEpisode(list, 3);
  expect(sent()[0].art).toBe('content://covers/a.png');
});
