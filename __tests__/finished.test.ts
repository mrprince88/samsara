import { isCompleted, setCompleted } from '../src/data/completed';
import { setValue, write } from '../src/data/db';
import { getPlayable, isLeftAtEnd, keepPage } from '../src/data/library';
import { partRead } from '../src/data/articles';
import { showsIn } from '../src/data/ours';
import type { ItemDetail } from '../src/data/types';
import { Player } from '../src/native';
import { complete, finish, finishBook, watchPlayer } from '../src/state/finished';
import { clearMessage, useMessage } from '../src/state/messages';
import { usePlayer, type AloudSource, type Track } from '../src/state/player';

const said = () => useMessage.getState().message?.text ?? '';

const keepDetail = (detail: Partial<ItemDetail> & { itemId: string }) =>
  write('details', "INSERT OR REPLACE INTO details (itemId, title, coverArt, json) VALUES (?,?,'',?)", [
    detail.itemId,
    detail.title ?? detail.itemId,
    JSON.stringify({ title: detail.itemId, creator: null, mediaType: 'texts', coverArt: '', ...detail }),
  ]);

const track = (itemId: string, more: Partial<Track> = {}) =>
  ({
    id: `${itemId}/1`,
    itemId,
    title: 'One',
    artist: '',
    album: '',
    cover: '',
    uri: '',
    url: '',
    seconds: 600,
    ...more,
  } as Track);

/** What the phone tells the app when something stops playing. */
function ends(itemId: string, tracks = [track(itemId)], aloud?: Partial<AloudSource>) {
  const queue = { title: 'What was on', tracks, aloud: aloud as AloudSource | undefined };
  usePlayer.setState({ queue, index: tracks.length - 1, playing: true });
  jest.mocked(Player.takeFinished).mockReturnValueOnce(itemId);
  usePlayer.setState({ playing: false });
}

beforeEach(() => {
  for (const table of ['completed', 'entry_copies', 'places', 'details', 'article_marks'])
    write(table, `DELETE FROM ${table}`);
  setValue('notCompleted', []);
  clearMessage();
});

test('the end of something completes it, and says so with a way back', () => {
  finish('essay', 'An Essay');
  expect(isCompleted('essay')).toBe(true);
  expect(said()).toBe('You’ve finished An Essay. It’s marked as completed.');
  useMessage.getState().message!.action!.onPress();
  expect(isCompleted('essay')).toBe(false);
});

test('whoever took it back is not overruled, until they complete it themselves', () => {
  finish('essay', 'An Essay');
  complete('essay', false);
  finish('essay', 'An Essay');
  expect(isCompleted('essay')).toBe(false);
  expect(said()).toBe('Not completed any more');
  complete('essay', true);
  write('completed', 'DELETE FROM completed');
  finish('essay', 'An Essay');
  expect(isCompleted('essay')).toBe(true);
});

test('it says nothing about what was completed before', () => {
  setCompleted('essay', true);
  finish('essay', 'An Essay');
  expect(said()).toBe('');
});

test('a book on a list and the copy of it that was read are one', () => {
  write('entry_copies', 'INSERT INTO entry_copies VALUES (?,?,?,1)', ['on-a-list', 'copy', null]);
  finishBook('copy', 'A Book');
  expect(['copy', 'on-a-list', 'another'].map(isCompleted)).toEqual([true, true, false]);
  complete('on-a-list', false);
  expect(['copy', 'on-a-list'].map(isCompleted)).toEqual([false, false]);
  finishBook('copy', 'A Book');
  expect(isCompleted('on-a-list')).toBe(false);
});

test('a scan may be left at the empty pages that come last', () => {
  const left = (page: number, pages: number) => {
    keepPage('book/a.pdf', page, pages);
    return isLeftAtEnd('book/a.pdf');
  };
  expect([left(300, 300), left(297, 300), left(296, 300)]).toEqual([true, true, false]);
  expect([left(35, 36), left(34, 36)]).toEqual([true, false]);
  expect([left(5, 5), left(4, 5)]).toEqual([true, false]);
  expect(isLeftAtEnd('never/opened.pdf')).toBe(false);
});

test('a series of comics is completed with the last of its issues, whichever that is', () => {
  const inside = ['1', '2', '3'].map(number => ({ fileId: `hero/${number}.cbz`, number, title: '' }));
  keepDetail({ itemId: 'hero', title: 'Hero', inside: inside as ItemDetail['inside'] });
  for (const number of [3, 1]) {
    keepPage(`hero/${number}.cbz`, 30, 30);
    finishBook('hero', 'Hero 3');
    expect(isCompleted('hero')).toBe(false);
  }
  keepPage('hero/2.cbz', 29, 30);
  finishBook('hero', 'Hero 2');
  expect(isCompleted('hero')).toBe(true);
  expect(said()).toContain('You’ve finished Hero.');
});

describe('what is played', () => {
  let stop = () => {};
  beforeEach(() => {
    stop = watchPlayer();
  });
  afterEach(() => stop());

  test('a recording that was heard to its end', () => {
    keepDetail({ itemId: 'rec', title: 'A Recording', mediaType: 'audio' });
    ends('rec');
    expect(isCompleted('rec')).toBe(true);
    expect(said()).toContain('A Recording');
  });

  test('one that ended while the app was closed', () => {
    stop();
    keepDetail({ itemId: 'rec', title: 'A Recording', mediaType: 'audio' });
    jest.mocked(Player.takeFinished).mockReturnValueOnce('rec');
    stop = watchPlayer();
    expect(isCompleted('rec')).toBe(true);
  });

  test('pausing in the middle completes nothing', () => {
    keepDetail({ itemId: 'rec', mediaType: 'audio' });
    ends('');
    expect(isCompleted('rec')).toBe(false);
  });

  test('an article that was read aloud counts as read, too', () => {
    ends('news', [track('news')], { key: 'news', kind: 'article' });
    expect(isCompleted('news')).toBe(true);
    expect(partRead('news')).toBe(1);
  });

  test('a book that was read aloud, unless the rest of it never came', () => {
    ends('book', [track('book')], { key: 'book/a.pdf', kind: 'book', partial: true });
    expect(isCompleted('book')).toBe(false);
    ends('book', [track('book')], { key: 'book/a.pdf', kind: 'book' });
    expect(isCompleted('book')).toBe(true);
  });

  test('a show once every episode has been heard', () => {
    const show = showsIn('radio')[0].item.itemId;
    const episodes = getPlayable(show).map(({ fileId }) => fileId);
    const heard = (ids: string[]) =>
      jest.mocked(Player.heardIn).mockReturnValueOnce(ids.map(id => `${id}\t-1`).join('\n'));
    const last = track(show, { episode: true });
    heard(episodes.slice(1));
    ends('', [last]);
    expect(isCompleted(show)).toBe(false);
    heard(episodes);
    ends('', [last]);
    expect(isCompleted(show)).toBe(true);
  });
});
