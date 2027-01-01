import {
  asksReaders,
  earlyText,
  keepAsking,
  keepEarly,
  keepText,
  keptText,
  A_DAY,
  allArticles,
  chooseToday,
  fetchArticles,
  findArticles,
  getArticle,
  isFilm,
  keepPart,
  partRead,
  peopleIn,
  pictureOf,
  saveArticle,
  sayWhen,
  siteOf,
  textOf,
  tidyAbout,
  type Article,
} from '../src/data/articles';
import { all, writeBatch } from '../src/data/db';
import { dayOf, refreshArticles } from '../src/state/articles';
import { SUBJECTS } from '../src/theme/subjects';

const listed = (id: string, more: object = {}) => ({
  id,
  title: `Title ${id}`,
  description: null,
  link: `https://aeon.co/essays/${id}`,
  imageUrl: null,
  category: 'Science',
  publishedAt: '2026-12-30T08:00:00.000Z',
  source: { id: 's', name: 'Aeon' },
  ...more,
});

/** The list of articles, in pages of fifty as the real one has it. */
function serve(items: object[]) {
  return jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const page = Number(/page=(\d+)/.exec(String(input))![1]);
    const body = { items: items.slice((page - 1) * 50, page * 50), total: items.length };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) } as Response;
  });
}

beforeEach(() => writeBatch(['articles'], [['DELETE FROM articles'], ['DELETE FROM article_marks']]));
afterEach(() => jest.restoreAllMocks());

const article = (id: string, more: Partial<Article> = {}): Article => ({
  id,
  title: id,
  about: '',
  link: `https://aeon.co/essays/${id}`,
  subject: 'Science',
  source: 'Aeon',
  at: 1000,
  picture: null,
  ...more,
});

test('the whole list is fetched once a day, and again on the same day only if that failed', async () => {
  const items = Array.from({ length: 120 }, (_, i) => listed(`a${i}`));
  const morning = new Date(2027, 0, 5, 9).getTime();
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  await expect(refreshArticles(morning)).rejects.toThrow();
  const asked = serve(items);
  asked.mockClear();
  await refreshArticles(morning);
  expect(asked).toHaveBeenCalledTimes(3);
  expect(allArticles()).toHaveLength(120);
  // Still the same day at three in the night.
  await refreshArticles(new Date(2027, 0, 6, 3).getTime());
  expect(asked).toHaveBeenCalledTimes(3);
  serve([listed('new'), ...items]);
  await refreshArticles(new Date(2027, 0, 6, 9).getTime());
  expect(getArticle('new')?.title).toBe('Title new');
});

test('what is no longer listed goes, but not what was saved or is on the page', async () => {
  serve([listed('gone'), listed('saved'), listed('today')]);
  await fetchArticles([]);
  saveArticle('saved', true);
  keepPart('gone', 0.4);
  serve([listed('b')]);
  await fetchArticles(['today']);
  expect(
    allArticles()
      .map(({ id }) => id)
      .sort(),
  ).toEqual(['b', 'saved', 'today']);
  expect(all('SELECT id FROM article_marks')).toEqual([{ id: 'saved' }]);
});

test('a text is kept for a week, with its article, and for longer if that was saved', async () => {
  const text = { author: 'Ann Smith', blocks: [{ type: 'text' as const, text: 'Once' }] };
  const daysAgo = (days: number) => Date.now() - days * 24 * 60 * 60 * 1000;
  serve(['new', 'old', 'saved', 'asks', 'asked'].map(id => listed(id)));
  await fetchArticles([]);
  saveArticle('saved', true);
  saveArticle('asked', true);
  keepText('new', text, daysAgo(6));
  keepText('old', text, daysAgo(8));
  keepText('saved', text, daysAgo(80));
  // Its website asked for a subscription, which it may not do next week.
  keepText('asks', null, daysAgo(6));
  keepText('asked', null, daysAgo(8));
  serve([listed('b'), listed('asks')]);
  await fetchArticles([]);
  expect(['new', 'old', 'saved', 'asks', 'asked'].map(keptText)).toEqual([text, undefined, text, null, undefined]);
  expect(['new', 'old', 'saved', 'asks', 'asked'].map(id => Boolean(getArticle(id)))).toEqual([
    true,
    false,
    true,
    true,
    true,
  ]);
});

test('only the last few texts that nobody is certain of are at hand', () => {
  const text = { author: '', blocks: [] };
  ['a', 'b', 'c', 'd', 'e', 'f'].forEach(id => keepEarly(id, text));
  keepEarly('f', null);
  expect(['a', 'b', 'e', 'f'].map(earlyText)).toEqual([null, text, text, null]);
});

test('an empty answer takes nothing away, and a broken entry is left out', async () => {
  serve([listed('a'), listed('b', { category: 'Gardening' }), listed('c', { link: 'javascript:alert(1)' })]);
  await fetchArticles([]);
  serve([]);
  await expect(fetchArticles([])).rejects.toThrow();
  expect(allArticles().map(({ id }) => id)).toEqual(['a']);
});

test('saving and the place in an article do not undo each other', () => {
  keepPart('a', 0.5);
  saveArticle('a', true);
  expect(partRead('a')).toBe(0.5);
  keepPart('a', 0.7);
  saveArticle('a', false);
  expect(partRead('a')).toBe(0.7);
});

test('a search needs every word, forgives accents and puts titles first', async () => {
  serve([
    listed('1', { title: 'On rivers', description: 'What Simone de Beauvoir knew about café life' }),
    listed('2', { title: 'Café society', description: '' }),
    listed('3', { title: '100% true' }),
  ]);
  await fetchArticles([]);
  expect(findArticles('cafe').map(({ id }) => id)).toEqual(['2', '1']);
  expect(findArticles('cafe beauvoir').map(({ id }) => id)).toEqual(['1']);
  expect(findArticles('%').length).toBe(0);
  expect(findArticles('zebra').length).toBe(0);
});

test('a day has one article on each subject, none of them seen before', () => {
  const articles = SUBJECTS.flatMap(subject =>
    [3, 2, 1].map(at => article(`${subject}${at}`, { subject, at, source: subject })),
  );
  const first = chooseToday(articles, new Set(), 0);
  expect(first.map(({ id }) => id)).toEqual(SUBJECTS.map(subject => `${subject}3`));
  const second = chooseToday(articles, new Set(first.map(({ id }) => id)), 1);
  expect(second).toHaveLength(A_DAY);
  expect(second[0].id).toBe('Science2');
  expect(new Set(second.map(({ subject }) => subject)).size).toBe(A_DAY);
});

test('publishers take turns, films stay out, and a subject with nothing new gives its place away', () => {
  const articles = [
    ...SUBJECTS.slice(0, 7).flatMap(subject => [
      article(`${subject}-aeon`, { subject, at: 9 }),
      article(`${subject}-other`, { subject, at: 8, source: 'Nautilus' }),
    ]),
    article('film', { subject: 'Politics', link: 'https://aeon.co/videos/film', at: 10 }),
  ];
  const chosen = chooseToday(articles, new Set(), 0);
  expect(chosen).toHaveLength(A_DAY);
  expect(chosen.map(({ id }) => id)).not.toContain('film');
  expect(chosen.filter(({ source }) => source === 'Aeon')).toHaveLength(4);
});

test('when everything has been shown, the newest come round again', () => {
  const articles = [article('a', { at: 2 }), article('b', { at: 1 })];
  expect(chooseToday(articles, new Set(['a', 'b']), 5).map(({ id }) => id)).toEqual(['a', 'b']);
  expect(chooseToday([], new Set(), 5)).toEqual([]);
});

test('the day turns at four in the morning', () => {
  const at = (hour: number) => new Date(2026, 11, 31, hour).getTime();
  expect(dayOf(at(3))).toBe(dayOf(at(3)));
  expect(dayOf(at(5))).toBe(dayOf(at(3)) + 1);
  expect(dayOf(at(23))).toBe(dayOf(at(5)));
});

test('what an article says about itself is put plainly', () => {
  expect(tidyAbout('A tale &amp; a half. The post A tale appeared first on Nautilus.')).toBe('A tale & a half.');
  expect(tidyAbout('Bees dance. Read more')).toBe('Bees dance.');
  expect(tidyAbout('What risk is - by Ann Smith Read on Aeon')).toBe('What risk is');
  expect(tidyAbout('Life in the desert - by Aeon Video Watch on Aeon')).toBe('Life in the desert');
  expect(tidyAbout('What to read on Mars')).toBe('What to read on Mars');
  expect(tidyAbout(null)).toBe('');
  const now = new Date(2026, 11, 31, 9).getTime();
  expect(sayWhen(new Date(2026, 11, 31, 1).getTime(), now)).toBe('Today');
  expect(sayWhen(new Date(2026, 11, 30, 23).getTime(), now)).toBe('Yesterday');
  expect(sayWhen(new Date(2026, 11, 24).getTime(), now)).toBe('24 December');
  expect(sayWhen(new Date(2025, 5, 2).getTime(), now)).toBe('June 2025');
  expect(siteOf('https://www.theatlantic.com/a?b=c')).toBe('theatlantic.com');
  expect(isFilm({ link: 'https://aeon.co/videos/x' })).toBe(true);
  expect(isFilm({ link: 'https://aeon.co/essays/videos-of-x' })).toBe(false);
});

test('pictures are asked for in the size they are shown in, and the heavy ones are not asked for at all', () => {
  const newYorker = 'https://media.newyorker.com/photos/6b34/master/pass/Cuba.jpg';
  expect(pictureOf(newYorker, 'large')).toBe('https://media.newyorker.com/photos/6b34/master/w_960,c_limit/Cuba.jpg');
  expect(pictureOf(newYorker.replace('.jpg', '.gif'), 'large')).toBeNull();
  expect(pictureOf('https://images.aeonmedia.co/images/fd/a.jpg?width=1200&quality=75', 'small')).toBe(
    'https://images.aeonmedia.co/images/fd/a.jpg?width=240&quality=75',
  );
  expect(pictureOf('https://lede-admin.nautil.us/up/x.jpg?w=564', 'large')).toMatch(/w=960$/);
  expect(pictureOf('https://webapi.project-syndicate.org/library/a.16-9-xlarge.1.jpg', 'small')).toMatch(/16-9-small/);
  const atlantic = 'https://cdn.theatlantic.com/thumbor/x=/media/original.png';
  expect(pictureOf(atlantic, 'large')).toBe(atlantic);
  expect(pictureOf(atlantic, 'small')).toBeNull();
  expect(pictureOf(null, 'large')).toBeNull();
});

test('the label of an ad that is not there is left out', () => {
  const { blocks } = textOf(
    '<p>Advertisements</p><p>One.</p><p>ADVERTISEMENT</p><p>Ads are everywhere.</p>',
    '',
    'Ads',
  );
  expect(blocks.map(block => 'text' in block && block.text)).toEqual(['One.', 'Ads are everywhere.']);
});

test('the text of an article keeps its pictures and what they show, and does not repeat its title', () => {
  const text = textOf(
    `<h2>On walking</h2><p>First.</p><img src="https://a.org/x.jpg" alt="A path" data-caption="By someone">
     <img src="http://a.org/y.jpg"><h2>Part two</h2><p>Second.</p><hr>`,
    'By Ann Smith',
    'On Walking',
  );
  expect(text).toEqual({
    author: 'Ann Smith',
    blocks: [
      { type: 'text', text: 'First.' },
      { type: 'image', path: 'https://a.org/x.jpg', alt: 'A path', caption: 'By someone' },
      { type: 'heading', text: 'Part two' },
      { type: 'text', text: 'Second.' },
    ],
  });
});

test('the people an article keeps coming back to are found, and its author is not one of them', () => {
  const blocks = [
    'Henry David Thoreau walked. Thoreau wrote about it, and Thoreau’s friends read it.',
    'Mary Shelley is mentioned once. Ann Smith, Smith and Smith again.',
  ].map(text => ({ type: 'text' as const, text }));
  expect(peopleIn('Walking', { author: 'Ann Smith', blocks })).toEqual(['Henry David Thoreau']);
});

test('a website counts as one that asks its readers to subscribe if it did the last time', () => {
  const [aeon, newYorker] = ['https://aeon.co/essays/x', 'https://www.newyorker.com/culture/x'];
  expect([aeon, newYorker].map(asksReaders)).toEqual([false, true]);
  keepAsking(aeon, true);
  keepAsking(aeon, true);
  keepAsking(newYorker, false);
  expect([aeon, newYorker, 'https://aeon.co/videos/y'].map(asksReaders)).toEqual([true, false, true]);
  keepAsking(aeon, false);
  keepAsking(newYorker, true);
  expect([aeon, newYorker].map(asksReaders)).toEqual([false, true]);
});
