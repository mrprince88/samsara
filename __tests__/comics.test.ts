import { createElement } from 'react';
import { Image } from 'react-native';
import { act, create } from 'react-test-renderer';
import { coverOfIssue, detailOfIssue, keyOf, nameIssues, partOf, titleOfIssue, toIssues } from '../src/data/issues';
import {
  addBooks,
  byBook,
  findOnSubject,
  getDetail,
  nameOf,
  issueToRead,
  keepIssue,
  keepPage,
  otherForm,
  refreshDetail,
  useIssuesRead,
} from '../src/data/library';
import { isLeftOut } from '../src/data/comicsLeftOut';
import { mapDetail } from '../src/data/mappers';
import { booksNamed, comics, dressed, ownComics, ownManga } from '../src/data/ours';
import { COMICS, isComics, subjectQuery } from '../src/data/query';
import { loadScans } from '../src/data/scans';
import type { ItemDetail } from '../src/data/types';

const named = (...names: string[]) => nameIssues(names).map(({ number, title }) => [number, title]);

describe('what an issue is called', () => {
  test('its number and its name, without the series', () => {
    expect(
      named('Nagraj 001 - Nagraj', 'Nagraj 002 - Nagraj Ki Kabra [Rescan]', 'Nagraj 010 - Nagraj Aur Bugaku'),
    ).toEqual([
      ['1', 'Nagraj'],
      ['2', 'Nagraj Ki Kabra'],
      ['10', 'Nagraj Aur Bugaku'],
    ]);
  });

  test('only a number, if nothing else is said', () => {
    const only = ['1', '2', '3'].map(number => [number, '']);
    expect(named('Tintin_01', 'Tintin_02', 'Tintin_03')).toEqual(only);
    expect(named('Batman 001 (1940) (Digital)', 'Batman 002 (1940)', 'Batman 003 (1941) c2c')).toEqual(only);
    expect(named('Cisco Kid 01', 'Cisco Kid02', 'Cisco Kid03')).toEqual(only);
    expect(named('Fables 1 of 3', 'Fables 2 of 3', 'Fables 3 of 3')).toEqual(only);
  });

  test('a number in the name of the series is not the number of the issue', () => {
    expect(named('X-Men v1 001', 'X-Men v1 002', 'X-Men v1 003').map(([number]) => number)).toEqual(['1', '2', '3']);
  });

  test('only a name, if it has no number', () => {
    expect(named('Bandron ka Desh', 'Rajkumari Aza', 'Triple Nine')).toEqual([
      [null, 'Bandron ka Desh'],
      [null, 'Rajkumari Aza'],
      [null, 'Triple Nine'],
    ]);
  });

  test('the series is not named again before each', () => {
    const later = ['A', 'B', 'C', 'D'].map((name, i) => `03${i} Nagraj - ${name}`);
    expect(named('001 Nagraj', '002 Khooni Khoj', ...later)).toEqual([
      ...[
        ['1', 'Nagraj'],
        ['2', 'Khooni Khoj'],
      ],
      ...[
        ['30', 'A'],
        ['31', 'B'],
        ['32', 'C'],
        ['33', 'D'],
      ],
    ]);
  });

  test('a volume by its number, whatever is said of its chapters', () => {
    const volumes = ['1', '2', '3'].map(number => [number, '']);
    expect(
      named('Monster - c001-008 (v01) [MS]', 'Monster - c009-016 (v02) [MS]', 'Monster - c017-024 (v03) [MS]'),
    ).toEqual(volumes);
    expect(named('Beck v01 c01-03', 'Beck v02 c04-06', 'Beck v03 c07-09 + Extra')).toEqual(volumes);
    expect(named('Pluto (v1) 1-7', 'Pluto (v2) 8-15', 'Pluto (v3) 16-23')).toEqual(volumes);
    expect(named('Buddha (v01)', 'Buddha (v02)', 'Buddha (v03)')).toEqual(volumes);
  });

  test('a chapter by its own number, if there are several to a volume', () => {
    expect(named('Kaguya - v01 c001', 'Kaguya - v01 c002', 'Kaguya - v02 c011')).toEqual([
      ['1', ''],
      ['2', ''],
      ['11', ''],
    ]);
    expect(
      named('BLAME!/Volume 1 Chapter 1 Net', 'BLAME!/Volume 1 Chapter 2 Land', 'BLAME!/Volume 2 Chapter 3 Toha'),
    ).toEqual([
      ['1', 'Net'],
      ['2', 'Land'],
      ['3', 'Toha'],
    ]);
  });

  test('two numbers that are no chapters stay', () => {
    expect(named('Nagraj 136 - Aatank', 'Nagraj 137 - 26-11', 'Nagraj 138 - Ice')[1]).toEqual(['137', '26-11']);
  });

  test('none is ever without both', () => {
    const odd = ['(Digital)', '1986', '1987', '___', 'भाग 1', 'भाग 2', '12', '12'];
    for (const [number, title] of named(...odd)) expect(`${number ?? ''}${title}`).not.toBe('');
  });

  test('the series stands before a number that stands alone', () => {
    const [first] = toIssues('t', ['Tintin_01', 'Tintin_02'], []);
    expect(titleOfIssue('Tintin', first)).toBe('Tintin 1');
  });
});

const files = (...sets: string[]) =>
  sets.flatMap(set => [{ name: `${set}_jp2.zip`, size: '9' }, { name: `${set}_scandata.xml` }, { name: `${set}.pdf` }]);
const upload = (id: string, list: { name: string }[], metadata = {}) => ({
  server: 'ia1.us.archive.org',
  dir: `/1/items/${id}`,
  metadata: { identifier: id, title: 'Hero', mediatype: 'texts', collection: ['comics'], ...metadata },
  files: list,
});
const series = () => mapDetail(upload('hero', files('Hero 10', 'Hero 2', 'Hero 1')), null)!.detail;

describe('a series in one upload', () => {
  test('has its issues in the order of their numbers, and begins with the first', () => {
    const detail = series();
    expect(detail.issues).toBe(3);
    expect(detail.inside!.map(issue => issue.number)).toEqual(['1', '2', '10']);
    expect(detail.mainFile).toBe('hero/Hero 1.pdf');
    expect(detail.scans).toBe('Hero 1');
  });

  test('a single comic and a book in several files are none', () => {
    const one = mapDetail(upload('one', files('Hero 1')), null)!.detail;
    expect([one.comic, one.inside, one.issues]).toEqual([true, undefined, undefined]);
    const book = mapDetail(upload('b', files('Vol 1', 'Vol 2'), { collection: ['opensource'] }), null)!.detail;
    expect([book.comic, book.inside]).toEqual([false, undefined]);
    const cosmic = mapDetail(upload('b', files('Vol 1'), { collection: [], title: 'Cosmicomics' }), null)!.detail;
    expect(cosmic.comic).toBe(false);
  });

  test('each issue is a book of its own to the reader', () => {
    const detail = series();
    const [first, second] = detail.inside!.map(issue => detailOfIssue(detail, issue));
    expect([first.title, first.scans, first.mainFile]).toEqual(['Hero 1', 'Hero 1', 'hero/Hero 1.pdf']);
    expect(keyOf(first)).not.toBe(keyOf(second));
    expect(keyOf(detail)).toBe('hero');
    expect(first.inside).toBeUndefined();
  });

  test('its cover is asked for in full, whatever the name', () => {
    const { detail } = mapDetail(upload('a', files('A & B #1', 'A & B #2')), null)!;
    const url = new URL(coverOfIssue(detail, detail.inside![0]));
    expect(url.searchParams.get('subPrefix')).toBe('A & B #1');
    expect(url.searchParams.get('page')).toBe('n0_w300.jpg');
    // Its address is the same whichever server the archive names first, so the phone has it already.
    const [one, other] = ['ia6', 'ia8'].map(server => ({
      ...detail,
      home: { server, twin: server === 'ia6' ? 'ia8' : 'ia6', dir: '/1' },
    }));
    for (const second of [false, true])
      expect(coverOfIssue(one, detail.inside![0], 0, second)).toBe(coverOfIssue(other, detail.inside![0], 0, second));
  });
});

/** Answers by what's in the address. */
function archive(answers: Record<string, { status?: number; body: string }>) {
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input));
    asked.push(url);
    const { status = 200, body } = answers[Object.keys(answers).find(part => url.includes(part))!];
    return { ok: status < 400, status, text: async () => body } as Response;
  });
  return asked;
}

test('it goes on with the issue that was opened last, and after its end with the next', async () => {
  archive({ metadata: { body: JSON.stringify(upload('hero', files('Hero 1', 'Hero 2'))) } });
  await refreshDetail('hero');
  const detail = getDetail('hero')!;
  const [one, two] = detail.inside!;
  expect(getDetail('hero', two.fileId)).toMatchObject({ title: 'Hero 2', scans: 'Hero 2' });
  // Its file is called something else.
  expect(nameOf({ fileId: two.fileId, itemId: 'hero', title: 'raw name', itemTitle: 'Hero' })).toBe('Hero 2');
  expect(getDetail('hero', 'hero/other.pdf')).toMatchObject({ title: 'Hero', issues: 2 });

  expect(issueToRead(detail)).toEqual({ issue: one, begun: false });
  keepIssue(detail, one);
  keepPage(one.fileId, 5, 30);
  expect(issueToRead(detail)).toEqual({ issue: one, begun: true });
  keepPage(one.fileId, 30, 30);
  expect(issueToRead(detail)).toEqual({ issue: two, begun: false });
  // There's none after the last.
  keepIssue(detail, two);
  keepPage(two.fileId, 30, 30);
  expect(issueToRead(detail)).toEqual({ issue: two, begun: true });

  keepPage('hero2/Hero 1.pdf', 3, 30);
  let read = new Map<string, number>();
  const Page = () => {
    read = useIssuesRead('hero');
    return null;
  };
  let page: ReturnType<typeof create>;
  act(() => {
    page = create(createElement(Page));
  });
  act(() => page.unmount());
  expect([...read]).toEqual([
    [one.fileId, 1],
    [two.fileId, 1],
  ]);
});

test('what an earlier version kept of a series is not shown', async () => {
  const list = files('Tintin 1', 'Tintin 2');
  archive({ metadata: { body: JSON.stringify(upload('tintin_201806', list.slice(0, 3))) } });
  await refreshDetail('tintin_201806');
  expect(getDetail('tintin_201806')).toBeNull();
  archive({ metadata: { body: JSON.stringify(upload('tintin_201806', list)) } });
  await refreshDetail('tintin_201806');
  expect(getDetail('tintin_201806')?.inside).toHaveLength(2);
});

describe('pages the archive has no list of', () => {
  const zip = ['0000', '0001', '0002'].map(n => `<a href="x">Chacha &amp; Sabu_jp2/Chacha &amp; Sabu_${n}.jp2</a>`);
  const chacha = (id: string, bare: boolean): ItemDetail => {
    const list = files('Chacha & Sabu', 'Other').filter(file => !bare || !file.name.endsWith('.xml'));
    const { detail } = mapDetail(upload(id, list), null)!;
    return detailOfIssue(detail, detail.inside![0]);
  };
  beforeEach(() => jest.spyOn(Image, 'getSize').mockResolvedValue({ width: 250, height: 330 } as never));

  test('are found in the file they are in', async () => {
    const asked = archive({ view_archive: { body: zip.join('\n') } });
    const { pages, total } = await loadScans(chacha('bare', true));
    expect(asked).toHaveLength(1);
    expect(total).toBe(3);
    const [url, width, height] = pages[1];
    expect([width, height]).toEqual([1000, 1320]);
    expect(new URL(url).searchParams.get('file')).toBe('Chacha & Sabu_jp2/Chacha & Sabu_0001.jp2');
  });

  test('also when that turns out only now', async () => {
    archive({
      BookReaderJSIA: { status: 400, body: 'ScanData file not found!' },
      view_archive: { body: zip.join('\n') },
    });
    expect((await loadScans(chacha('later', false))).pages).toHaveLength(3);
  });
});

test('a comic is not the text of a recording, nor an edition of the book', () => {
  const macbeth = ownComics('eng').find(({ title }) => title === 'Macbeth')!;
  const book = { ...macbeth, itemId: 'macbeth-1901', issues: undefined };
  expect(byBook([macbeth, book]).map(({ others }) => others.length)).toEqual([0, 0]);
  addBooks([{ identifier: macbeth.itemId, title: 'Macbeth', creator: 'William Shakespeare', mediatype: 'texts' }]);
  expect(otherForm('Macbeth', 'audio', 'William Shakespeare')).toBeNull();
});

describe('manga', () => {
  test('has only the volumes that belong together, where an upload has them twice', () => {
    const own = comics().find(({ title }) => title === 'Yotsuba&!')!;
    const list = files(
      `${own.only}/Yotsuba&! v01`,
      `${own.only}/Yotsuba&! v02`,
      'Yotsubato! - c008-014 (v02)',
      'raw 11',
    );
    const { detail } = mapDetail(upload(own.identifier, list, { collection: ['manga'] }), null)!;
    expect(detail.inside!.map(({ number }) => number)).toEqual(['1', '2']);
    expect([detail.issues, partOf(detail)]).toEqual([2, 'volume']);
  });

  test('has volumes or chapters, and other comics have issues', () => {
    const part = (title: string) => partOf(ownComics().find(comic => comic.title === title)!);
    expect(['Berserk', 'Blame!', 'Nagraj'].map(part)).toEqual(['volume', 'chapter', 'issue']);
    const chapters = upload('y', files('Y/chapter-1-en', 'Y/chapter-2-en', 'Y/extra'), {
      title: 'Y',
      collection: ['manga'],
    });
    expect(partOf(mapDetail(chapters, null)!.detail)).toBe('chapter');
    // Another upload says by itself what it is. The novels that manga is made of are books.
    const other = (collection: string) =>
      mapDetail(upload('x', files('X v01', 'X v02'), { title: 'X', collection: [collection] }), null)!.detail;
    expect(['manga', 'comics', 'manga_novels'].map(name => [other(name).issues, partOf(other(name))])).toEqual([
      [2, 'volume'],
      [2, 'issue'],
      [undefined, 'issue'],
    ]);
  });

  test('is all in English, and is found by its Japanese name as well', () => {
    expect(ownManga().length).toBeGreaterThan(40);
    const english = new Set(ownComics('eng').map(({ itemId }) => itemId));
    expect(ownManga().filter(({ itemId }) => !english.has(itemId))).toEqual([]);
    expect(booksNamed('shingeki no kyojin').map(({ title }) => title)).toEqual(['Attack on Titan']);
  });

  test('has its cover by a name the archive understands', () => {
    const cover = (title: string) => ownManga().find(manga => manga.title === title)!.coverArt;
    expect(cover('A Silent Voice')).toMatch(/\/A%20Silent%20Voice\/asilentvoicevol1\/page\/n0_w400\.jpg$/);
    expect(cover('Yotsuba&!')).toMatch(/_jp2\.zip\/Yotsuba%26!%20v01[^/]*_jp2%2FYotsuba[^/]*_0000\.jp2&ext=jpg$/);
  });
});

describe('the comics of the app', () => {
  test('are in both languages, each with a cover, and none twice', () => {
    expect(ownComics('hin').length).toBeGreaterThan(30);
    expect(ownComics('eng').length).toBeGreaterThan(30);
    expect(new Set(comics().map(comic => comic.identifier)).size).toBe(comics().length);
    for (const comic of ownComics()) expect(() => new URL(comic.coverArt)).not.toThrow();
  });

  test('are found in Hindi letters and in English ones', () => {
    const found = (term: string) => booksNamed(term).map(book => book.title);
    expect(found('nagraj').some(title => /nagraj|नागराज/i.test(title))).toBe(true);
    expect(found('नागराज')).toEqual(found('nagraj'));
    expect(found('tintin')).not.toHaveLength(0);
  });

  test('keep their name and count when the archive sends them too', () => {
    const [own] = ownComics().filter(comic => comic.issues);
    const { title, issues, coverArt } = own;
    expect(dressed({ ...own, title: 'x', coverArt: 'y', issues: undefined })).toMatchObject({
      title,
      issues,
      coverArt,
    });
  });
});

describe('the other comics', () => {
  test('are asked for by language, without explicit ones and manga nobody has looked at', () => {
    for (const which of Object.values(COMICS)) {
      const query = subjectQuery(which, 'texts');
      expect(isComics(which)).toBe(true);
      expect(query).toMatch(/NOT subject:\(adult .*hentai.* manga /);
      expect(query.split('(')).toHaveLength(query.split(')').length);
    }
    expect(subjectQuery(COMICS.hin, 'texts')).not.toContain('language:(eng');
    expect(subjectQuery(COMICS.eng, 'texts')).not.toContain('language:(hin');
    expect(isComics('Comics')).toBe(false);
  });

  test('explicit titles are left out, and those that only look alike stay', () => {
    const left = [
      'Velamma Episode 103',
      'Zap Comix',
      'The Pin-Up Art',
      'Katy Keene Pin Up Parade',
      'Some Manga vol. 1',
    ];
    for (const title of left) expect([title, isLeftOut({ itemId: 'x', title })]).toEqual([title, true]);
    for (const title of ['Middlesex Comics', 'Superman', 'Essex County', 'Adulthood is a myth', 'Batman'])
      expect([title, isLeftOut({ itemId: 'x', title })]).toEqual([title, false]);
    expect(isLeftOut({ itemId: 'The_Pervert', title: 'x' })).toBe(true);
    for (const comic of ownComics()) expect([comic.title, isLeftOut(comic)]).toEqual([comic.title, false]);
  });

  test('the archive takes the question, which mustn’t be too long', () => {
    for (const which of Object.values(COMICS))
      expect(encodeURIComponent(subjectQuery(which, 'texts')).length).toBeLessThan(2500);
  });

  test('several issues show as a pile, and what is too long a list to go through is left out', async () => {
    const doc = (identifier: string, count: number, collection: string[] = ['comics']) => ({
      ...{ identifier, title: identifier, mediatype: 'texts', language: 'eng', files_count: count, collection },
    });
    const docs = [doc('single', 14), doc('many', 300), doc('endless', 9000), doc('bad', 14, ['comics', 'adult_x'])];
    archive({
      // It's asked as well which of them aren't suitable.
      'fl[]=identifier&sort': { body: JSON.stringify({ response: { docs: docs.slice(3) } }) },
      advancedsearch: { body: JSON.stringify({ response: { docs } }) },
    });
    const found = await findOnSubject(COMICS.eng, 'read', false);
    expect(found.map(({ itemId, issues }) => [itemId, issues])).toEqual([
      ['single', undefined],
      ['many', 0],
    ]);
  });
});
