import { createElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { aboutWork } from '../src/data/archive';
import { all, getValue, setValue, useLive, write, writeBatch } from '../src/data/db';
import { buildSections, makeShuffle } from '../src/data/homepage';
import * as library from '../src/data/library';
import {
  extensionOf,
  isExplicit,
  isForbidden,
  isSafe,
  mapDetail,
  mapSearchDoc,
  parseRuntime,
  playableFiles,
  toReadOnline,
} from '../src/data/mappers';
import { onlinePageOf, onlineReaderUrl } from '../src/data/onlineReader';
import { loadBeginning, loadBook } from '../src/data/openBook';
import {
  creatorQuery,
  looksForeign,
  POPULAR,
  searchQuery,
  subjectQuery,
  withoutOtherLanguages,
} from '../src/data/query';
import type { Item, ItemDetail } from '../src/data/types';
import { Device } from '../src/native';

type Doc = Record<string, unknown>;

const doc = (identifier: string, more: Doc = {}): Doc => ({
  identifier,
  title: identifier,
  mediatype: 'texts',
  ...more,
});
const later = (ms = 5) => new Promise<void>(done => setTimeout(() => done(), ms));
const ids = (items: readonly Item[]) => items.map(item => item.itemId);

/**
 * Answers each address with what `body` makes of it, or fails if that's an error. Returns the addresses asked for.
 * Which books aren't for every shelf is a question of its own, beside each search: `unsuitable` answers it.
 */
function web(body: (url: string) => unknown, unsuitable: string[] = []) {
  const asked: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = decodeURIComponent(String(input));
    const aside = url.includes('collection:no-preview');
    if (!aside) asked.push(url);
    const answer = aside ? found(unsuitable.map(identifier => ({ identifier }))) : await body(url);
    if (answer instanceof Error) throw answer;
    return { ok: true, status: 200, text: async () => JSON.stringify(answer) } as Response;
  });
  return asked;
}

const found = (docs: Doc[]) => ({ response: { numFound: docs.length, docs } });

/** Runs a hook in a component, and keeps everything it returned. */
function run<T>(hook: () => T) {
  const results: T[] = [];
  const Probe = () => {
    results.push(hook());
    return null;
  };
  let page: ReactTestRenderer;
  act(() => {
    page = create(createElement(Probe));
  });
  return {
    results,
    last: () => results[results.length - 1],
    again: () => act(() => page.update(createElement(Probe))),
    close: () => act(() => page.unmount()),
  };
}

beforeEach(async () => {
  for (const table of ['books', 'details', 'works', 'files', 'loved', 'opened', 'places', 'cover_look'])
    write(table, `DELETE FROM ${table}`);
});

describe('live results', () => {
  const count = () => all<{ n: number }>('SELECT COUNT(*) AS n FROM loved')[0].n;
  const love = (id: string) =>
    library.addLoved({ itemId: id, title: id, creator: null, mediaType: 'texts', coverArt: '' });

  test('are read again only when one of their tables is written', () => {
    const read = jest.fn(() => ({ loved: count() }));
    const probe = run(() => useLive(['loved'], read, []));
    probe.again();
    expect(read).toHaveBeenCalledTimes(1);
    expect(probe.results[1]).toBe(probe.results[0]);
    act(() => setValue('something', 1));
    expect(read).toHaveBeenCalledTimes(1);
    act(() => love('a'));
    expect(read).toHaveBeenCalledTimes(2);
    expect(probe.last()).toEqual({ loved: 1 });
    probe.close();
    love('b');
    expect(read).toHaveBeenCalledTimes(2);
  });
  test('stay the same object when nothing in them changed', () => {
    const probe = run(() => useLive(['loved'], () => new Map([['of', [count() > 0]]]), []));
    act(() => love('a'));
    act(() => love('b'));
    expect(probe.results).toHaveLength(2);
    probe.close();
  });
  test('follow what they depend on', () => {
    let id = 'a';
    love('a');
    const probe = run(() => library.useIsLoved(id));
    expect(probe.last()).toBe(true);
    id = 'b';
    probe.again();
    expect(probe.last()).toBe(false);
    probe.close();
  });
  test('a batch tells once, when all of it is there', async () => {
    const read = jest.fn(count);
    const probe = run(() => useLive(['loved', 'opened'], read, []));
    const add = (id: string) => `INSERT INTO loved VALUES ('${id}', 't', NULL, NULL, '', 1)`;
    await act(() => writeBatch(['loved', 'opened'], [[add('a')], [add('b')]]));
    expect(read.mock.results.map(result => result.value)).toEqual([0, 2]);
    probe.close();
  });
  test('small values come back as they were, and nothing is a value too', () => {
    expect(getValue('new', 'fallback')).toBe('fallback');
    setValue('new', null);
    expect(getValue('new', 'fallback')).toBeNull();
    setValue('new', { a: [1] });
    expect(getValue('new', null)).toEqual({ a: [1] });
  });
});

describe('questions for the archive', () => {
  test('browsing leaves out what anyone can add, and what can only be borrowed', () => {
    expect(subjectQuery('Fairy tales', 'texts')).toBe(
      '(subject:Fairy) (subject:tales) AND mediatype:(texts) AND language:(eng OR english OR en OR hin OR hindi OR hi)' +
        ' AND NOT collection:(opensource OR inlibrary OR printdisabled)',
    );
    expect(subjectQuery('Sea', 'audio')).toContain('NOT collection:(opensource_audio)');
    expect(subjectQuery('?!', 'texts')).toBe('');
  });
  test('other languages are kept out, but not books that don’t say what they’re in', async () => {
    expect(withoutOtherLanguages('title:godan')).toBe(
      'title:godan AND NOT (language:* AND NOT language:(eng OR english OR en OR hin OR hindi OR hi))',
    );
    const browsing = subjectQuery('Sea', 'texts');
    expect(withoutOtherLanguages(browsing)).toBe(browsing);
    const asked = web(url =>
      found(url.includes('no-preview') ? [] : [doc('godan', { title: 'गोदान' }), doc('arab', { title: 'كتاب' })]),
    );
    const items = await library.findBooks('godan', [], 'books', false);
    expect(asked.every(url => url.includes('NOT (language:*'))).toBe(true);
    expect(ids(items)).toEqual(['godan']);
  });
  test('small words are left out of a subject, unless there are no others', () => {
    expect(searchQuery('History of the World', ['subject'], ['texts'])).toBe(
      '(subject:History) (subject:World) AND mediatype:(texts)',
    );
    expect(searchQuery('of the', ['subject'], ['texts'])).toBe('(subject:of) (subject:the) AND mediatype:(texts)');
    expect(searchQuery('of', ['title', 'subject'], ['texts'])).toContain('title:of OR subject:of');
  });
  test('no punctuation gets through that could break one', () => {
    for (const typed of [
      'a && b || !c',
      '[x TO y}',
      'C:\\books/war',
      'Pride & Prejudice',
      '"unclosed (',
      '~^*?',
      '<=>',
    ]) {
      const asked = searchQuery(typed, ['title'], ['texts']);
      expect(asked.replace(/\(title:[\p{L}\p{N}]+\)| AND mediatype:\(texts\)$| /gu, '')).toBe('');
    }
    expect(searchQuery('उपन्यास “गोदान”', ['title'], ['texts'])).toContain('(title:उपन्यास) (title:गोदान)');
    expect(creatorQuery('?!')).toBe('');
  });
  test('a book’s own pages are told from others', () => {
    expect(onlinePageOf('https://archive.org/details/book/page/23/mode/2up')).toBeNull();
    expect(onlinePageOf('https://archive.org/details/book/page/n0/mode/2up')).toBe(1);
    expect(onlinePageOf('https://example.org/details/book/page/n4')).toBeNull();
    expect(onlineReaderUrl('book', null, 3)).toBe('https://archive.org/details/book/page/n2/mode/1up?view=theater');
  });
});

describe('what a title says outright', () => {
  test.each([
    'Hindi Sex Stories',
    'antarvasna-hindi-kahaniya.pdf',
    'Antarvasna Ki Kahani',
    'Bhabhi Ki Chudai',
    'BHABHI KI CHUDAYI (Part 2)',
    'Savita Bhabhi Episode 12',
    'Sexy Aunty',
    'Desi sex kahani',
    'Kamukta stories',
    'Urdu Sexy Kahaniyan',
    'Gandi_Kahani',
    'Mastram Ki Kitab',
    'Victorian Erotica',
    'Erotic Stories For Couples',
    'Kamasutra Sex Positions',
    'Vintage porn',
    'Hot XXX video',
    'Story for adults (18+)',
    'Adult Comics 4',
    'Playboy 1975 05',
    'Penthouse Letters',
    'Mamu Ki Gand Chud Gai',
    'Devar Se Chudi',
    'भाभी की चुदाई',
    'पति से चुदवाया',
    'हिंदी ऑडियो सेक्स स्टोरी',
    'सेक्सी कहानियाँ',
    'कामुक कहानी',
    'अन्तर्वासना',
    'अंतर्वासना हिंदी',
    'सविता भाभी 12',
    'मस्तराम की कहानियाँ',
    'देसी सेक्स वीडियो',
    'Sabita Bhabhi Bengali Episode 6',
    'Letters to Penthouse XXXXVIII: Down and Dirty Lust',
    'Weekly Playboy',
    '[rutor.is] PLAYBOY archive 1953-2020 (93GB)',
    'Playboy',
    'Penthouse USA, 1994-09',
    'Hustler 1980 All Issues',
    'Truyen Sex Audio Cong So',
    'Bhabhi ki Pussy ka Water',
  ])('%s', title => expect(isExplicit(title)).toBe(true));
  test.each([
    'Sussex',
    'The Essex Serpent',
    'A History of Middlesex',
    'Sex and Character',
    'The Second Sex',
    'Studies in the Psychology of Sex, Volume 1',
    'Selection in Relation to Sex',
    'The Fair Sex: Stories',
    'Sex Education for Parents',
    'Kamasutra',
    'The Kama Sutra of Vatsyayana',
    'Gandhi',
    'Mahatma Gandhi Ki Kahani',
    'Gandhari',
    'Desire Under the Elms',
    'Chudail Ki Kahani',
    'Hari Chudiyan',
    'Chudasama Rajputs',
    'Bhabhi',
    'Niki Lauda',
    'Lund University Library',
    'Achut Kanya',
    'Naked Lunch',
    'The Naked and the Dead',
    'Of Human Bondage',
    'The Playboy of the Western World',
    'Young Adult Stories',
    'The Harvard Classics Volume XXX',
    'Super Bowl XXX',
    'Moby Dick',
    'Pussy in Boots',
    'Dick Whittington and His Cat',
    'Go the Fuck to Sleep',
    'A History of Erotica',
    'Lust for Life',
    'Mastram Kapoor',
    'Cock Robin',
    'Hot Milk',
    'Kanch Ki Chudi',
    'The Teen Girl’s Survival Guide',
    'गोदान',
    'भाभी - कहानी - हिंदी',
    'देवर भाभी',
    'आजा होजा - मस्तराम कपूर - हिंदी बालसाहित्य',
    'मस्तराम कपूर की कहानियाँ',
    'चुड़ैल की कहानी',
    'काँच की चूड़ी',
    'चुड़ासमा राजपूत',
    'लौंडा बदनाम हुआ',
    'यूरी लंड - नरसंहार',
    'सेक्स और दानव',
    'सेक्स शिक्षा',
    'यौन शिक्षा का भूत',
    'सम्पूर्ण कामसूत्र',
    'गांडीव',
    'अच्युतानंद',
    'भोसले राजवंश',
    // The word the Mimamsa has for what the Vedas ask of us.
    'चोदना और धर्म',
    'Playboy Interview: Timothy Leary',
    'The Death of the Playboy',
    'The Shot in the Penthouse',
    'Penthouse Murder Mystery',
  ])('and doesn’t: %s', title => expect(isExplicit(title)).toBe(false));
});

describe('safe mode', () => {
  const safe = (title: string, adult = false) => isSafe({ title, adult });
  test.each([
    'Playboy 1975 05',
    'The Kama Sutra of Vatsyayana',
    'KAMASUTRA',
    'सम्पूर्ण कामसूत्र',
    'The Joy Of Sex',
    'The Joy of Gay Sex: An Intimate Guide',
    'The Complete Manual of Sexual Positions',
    '365 Sex Moves',
    'The Sex Bible',
    'Extreme Sex: A New World of Erotic Photography',
    'Glamour Nude Photography',
    'Ep196: Sex With Timaree',
  ])('leaves out: %s', title => expect(safe(title)).toBe(false));
  test.each([
    'Emma',
    'The Second Sex',
    'Studies in the Psychology of Sex, Volume 1',
    'The Descent of Man and Selection in Relation to Sex',
    'Sex and Common-Sense',
    'Why Women Have Better Sex Under Socialism',
    'Sex Guidance In Family Life Education',
    'The Playboy of the Western World',
    'The Nude Figure: A Visual Reference for the Artist',
    'Painting The Nude In Oils',
    'The Naked and the Dead',
    'The Naked Sun',
  ])('keeps: %s', title => expect(safe(title)).toBe(true));
  test('leaves out what’s marked, whatever it’s called', () => expect(safe('Emma', true)).toBe(false));
});

describe('what offers children', () => {
  const offers = [
    'Jailbait gallery',
    'Lolicon pack',
    'nude_preteens',
    'Preteen nude set',
    '12yo sexy',
    'XXX 9 years old',
  ];
  test.each(offers)('never comes in: %s', title => {
    expect(isForbidden(title)).toBe(true);
    expect(mapSearchDoc(doc('x', { title }))).toBeNull();
    expect(mapDetail({ metadata: { identifier: 'x', title, mediatype: 'texts' } } as never, null)).toBeNull();
  });
  test('not even if only its address says so', () =>
    expect(mapSearchDoc(doc('preteen-nude-set', { title: 'Pictures' }))).toBeNull());
  test.each([
    'Lolita',
    'Lolita, Vladimir Nabokov',
    'Sex Education for Preteens',
    'Child Sexual Abuse: A Guide for Parents',
    'Preventing the Sexual Exploitation of Children: Naked Truths About Underage Trafficking',
    'The Naked Ape',
    'The 13 Clocks',
    'Sex and the City, Season 6',
    'Nude Photography Annual Vol. 7 1958',
    'A Child’s Garden of Verses',
    'Under Age',
  ])('has nothing to do with: %s', title => expect(isForbidden(title)).toBe(false));
});

describe('records', () => {
  test('of a search, with what may be missing', () => {
    const book = { title: 'emma', creator: 'Austen, Jane, 1775-1817', year: 1896, imagecount: '412', downloads: '7' };
    expect(mapSearchDoc(doc('x', { ...book, avg_rating: 4.5, subject: ['Love', 'England'] }))).toEqual({
      itemId: 'x',
      title: 'Emma',
      creator: 'Jane Austen',
      mediaType: 'texts',
      coverArt: 'https://archive.org/services/img/x',
      seconds: null,
      year: '1896',
      pages: 412,
      language: null,
      downloads: 7,
      rating: 4.5,
      adult: false,
      files: null,
    });
    expect(mapSearchDoc({ identifier: 'x' })).toMatchObject({ title: 'X', creator: null, year: null, downloads: 0 });
    expect(mapSearchDoc(doc('x', { year: '18--', avg_rating: 0 }))).toMatchObject({ year: null, rating: null });
    expect(mapSearchDoc(doc('x', { mediatype: 'audio', year: '2008' }))?.year).toBeNull();
    expect(mapSearchDoc(doc('x', { title: 'Bhabhi ki chudai' }))?.adult).toBe(true);
  });
  test('lengths and extensions', () => {
    expect(['13:06:44', '16:31.09', '0:45.59', '45:30', 'long', undefined].map(parseRuntime)).toEqual([
      47204,
      59469,
      2759,
      2730,
      null,
      null,
    ]);
    expect(['a.EPUB', 'b/c.d.pdf', 'Mr. Smith', 'x.y/z'].map(extensionOf)).toEqual(['epub', 'pdf', '', '']);
  });

  const map = (files: Doc[], metadata: Doc = {}) =>
    mapDetail({ server: 's', dir: '/d', metadata: { identifier: 'b', mediatype: 'texts', ...metadata }, files }, null)!;
  const original = (name: string, size = 1) => ({ name, size: String(size), source: 'original' });

  test('of a book', () => {
    const { detail } = map([original('b.pdf')], {
      title: 'Emma',
      creator: ['A B', 'C D', 'E F', 'G H', 'I J', 'K L'],
      date: '1896-05-01',
      publisher: 'London : Macmillan',
      openlibrary_work: 'OL1W',
      language: ['eng', 'fre'],
      imagecount: '300',
    });
    expect(detail.creators).toHaveLength(5);
    expect(detail).toMatchObject({ year: '1896', publisher: 'Macmillan', work: 'OL1W', language: 'eng', pages: 300 });
    expect(detail).toMatchObject({ lent: false, scans: null, home: { server: 's', dir: '/d' }, parts: 0 });
  });
  test('which file is the book', () => {
    const main = (files: Doc[]) => map(files).detail.mainFile;
    // One too large to unpack gives way to the scans.
    expect(main([original('b.epub', 80e6), { name: 'x.pdf' }, { name: 'b.pdf' }, { name: 'b_jp2.zip' }])).toBe(
      'b/b.pdf',
    );
    expect(main([original('in/a.epub', 9), original('a.epub', 1)])).toBe('b/a.epub');
    expect(main([{ name: 'in/a.pdf' }, { name: 'a.pdf' }])).toBe('b/a.pdf');
    expect(main([{ name: 'a.epub', source: 'derivative' }, original('a.txt')])).toBe('b/a.epub');
    expect(main([original('a.txt', 3), original('b.txt', 9), original('LICENSE.txt', 99)])).toBe('b/b.txt');
    expect(main([original('a.txt', 3), original('old/b.txt', 9), original('ReadMe_first.txt', 9)])).toBe('b/a.txt');
    expect(main([{ name: 'a.txt', source: 'derivative' }])).toBeNull();
  });
  test('a huge PDF gives way to a light copy of the same pages, under its own name', () => {
    const of = (size: number, light: number) =>
      map([original('b.pdf', size), { name: 'b_text.pdf', size: String(light) }, { name: 'b_jp2.zip' }]);
    const { detail, files } = of(1420e6, 9e6);
    expect(detail).toMatchObject({ mainFile: 'b/b.pdf', scans: 'b' });
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ name: 'b.pdf', size: 9e6, url: 'https://s/d/b_text.pdf' });
    // Where there's little to gain, it's left as it is.
    for (const [size, light] of [
      [20e6, 2e6],
      [110e6, 78e6],
      [110e6, 0],
    ])
      expect(of(size, light).files[0]).toMatchObject({ size, url: 'https://s/d/b.pdf' });
  });
  test('a table of contents gives way to the first chapter', () => {
    const pages = [original('9-h/9-h.htm', 10), original('9-h/ch10.htm', 100), original('9-h/ch2.htm', 90)];
    expect(map([...pages, original('9-h/notes.htm', 5)]).detail.mainFile).toBe('b/9-h/ch2.htm');
    expect(map([original('9-h/9-h.htm', 30), ...pages.slice(1)]).detail.mainFile).toBe('b/9-h/9-h.htm');
  });
  test('an e-book full of drawings is read from its web page, and downloaded as it is', () => {
    const online = (...files: Doc[]) => {
      const { detail, files: all_ } = map(files);
      const main = all_.find(file => file.fileId === detail.mainFile)!;
      return [main.name, toReadOnline(main, all_).name];
    };
    const drawings = original('pg46349-images.epub', 33e6);
    const page = original('46349-h/46349-h.htm', 4e5);
    expect(online(drawings, original('pg46349.epub', 2e5), page)).toEqual(['pg46349-images.epub', page.name]);
    // A light one, one without a page, another book's page, and a page that only lists the chapters.
    const light = original('pg46349-images.epub', 5e5);
    expect(online(light, page)).toEqual([light.name, light.name]);
    expect(online(drawings)).toEqual([drawings.name, drawings.name]);
    expect(online(drawings, original('6349-h/6349-h.htm', 4e5))[1]).toBe(drawings.name);
    expect(online(drawings, original(page.name, 1e3), original('46349-h/ch1.htm', 4e5))[1]).toBe(drawings.name);
    expect(online(original('manacled.epub', 10e6), page)[1]).toBe('manacled.epub');
  });
  test('the other copy of a book opens by its own address', async () => {
    const readText = jest.fn(async () => '<h1>One</h1><p>Two</p><img src="images/a%20b.png"><p>Three</p>');
    Object.assign(Device, { readText });
    const url = 'https://s/d/46349-h/46349-h.htm';
    const { dir, book } = await loadBook('b/pg46349-images.epub', url);
    expect(dir).toBe('https://s/d/46349-h');
    expect(book.blocks).toContainEqual({ type: 'image', path: 'images/a b.png' });
    expect((await loadBeginning('b/pg46349-images.epub', url))?.book.blocks).toHaveLength(3);
    expect(await loadBeginning('b/pg46349-images.epub', 'https://s/d/pg46349-images.epub')).toBeNull();
    expect(readText.mock.calls).toEqual([
      [url, 0],
      [url, 96_000],
    ]);
  });
  test('names with spaces around them are kept as they are', () => {
    expect(map([{ name: ' a b.pdf' }]).files[0]).toMatchObject({
      fileId: 'b/ a b.pdf',
      url: 'https://s/d/%20a%20b.pdf',
    });
  });
  test('files that can’t be had, or that take after another', () => {
    const files = [{ ...original('b.pdf'), private: 'true' }];
    expect(map(files).files).toEqual([]);
    expect(map(files, { 'access-restricted-item': 'true' }).files).toHaveLength(1);
    const [first, second] = map(
      [
        { ...original('01.flac'), title: 'One', length: '60', artist: ['Ann', 'Bob'] },
        { name: '01.mp3', original: '01.flac', format: 'VBR MP3' },
      ],
      { mediatype: 'audio', creator: 'Carl' },
    ).files;
    expect(second).toMatchObject({ title: 'One', seconds: 60, creator: 'Carl' });
    expect(first.creator).toBe('Ann');
  });
});

describe('what plays', () => {
  const part = (name: string, title: string, format: string, size = 1) => ({ name, title, format, size: String(size) });
  const play = (files: Doc[]) => {
    const { detail, files: all_ } = mapDetail(
      { metadata: { identifier: 'r', title: 'R', mediatype: 'audio', date: '2009' }, files },
      null,
    )!;
    return { detail, names: playableFiles(all_).map(file => file.name) };
  };
  test('the lightest of several complete sets, in the order of its numbers', () => {
    const { detail, names } = play([
      ...['1', '2', '10'].map(n => part(`${n}.flac`, `Part ${n}`, 'Flac', 9)),
      ...['1', '10', '2'].map(n => ({ ...part(`${n}_128kb.mp3`, `Part ${n}`, '128Kbps MP3', 4), length: '10' })),
      ...['1', '10', '2'].map(n => ({ ...part(`${n}_64kb.mp3`, `Part ${n}`, '64Kbps MP3', 2), length: '10' })),
      ...['1', '10', '2'].map(n => part(`${n}.ogg`, `Part ${n}`, 'Ogg Vorbis', 1)),
    ]);
    expect(names).toEqual(['1_64kb.mp3', '2_64kb.mp3', '10_64kb.mp3']);
    expect(detail).toMatchObject({ parts: 3, seconds: 30, year: null, mainFile: 'r/1_64kb.mp3' });
  });
  test('all parts, when their quality changes halfway', () => {
    const files = [
      part('1.mp3', 'One', 'VBR MP3'),
      part('2.mp3', 'Two', 'VBR MP3'),
      part('3.mp3', 'Three', '64Kbps MP3'),
    ];
    expect(play(files).names).toEqual(['1.mp3', '2.mp3', '3.mp3']);
  });
  test('all parts, when each is named after the book', () => {
    const files = ['1', '2'].flatMap(n => [
      part(`r${n}.mp3`, 'Godan', 'VBR MP3'),
      { name: `r${n}.ogg`, original: `r${n}.mp3`, format: 'Ogg Vorbis' },
    ]);
    expect(play(files).names).toEqual(['r1.mp3', 'r2.mp3']);
  });
  test('nothing, when a phone can play none of it', () => {
    expect(play([{ name: 'a.wma' }]).detail).toMatchObject({ mainFile: null, parts: 0 });
  });
});

describe('finding', () => {
  test('gives the results, and stores them afterwards', async () => {
    web(() => found([doc('a'), doc('b', { collection: ['no-preview'] })]));
    expect(ids(await library.findBooks('x', ['title'], 'books', true))).toEqual(['a']);
    expect(library.itemsById(['a']).size).toBe(0);
    await later();
    // What isn't for everyone is known, but not shown on a home page.
    expect([...library.itemsById(['a', 'b']).keys()]).toEqual(['a']);
    expect(ids(await library.findBooks('x', ['title'], 'books', false))).toEqual(['a', 'b']);
    await later();
  });
  test('asks separately which books aren’t for every shelf', async () => {
    const asked = web(() => found([doc('a'), doc('b')]), ['b']);
    expect(ids(await library.findBooks('x', ['subject'], 'books', true))).toEqual(['a']);
    // A title can be harmless, so it goes by what a book is filed under as well.
    const [aside] = jest.mocked(fetch).mock.calls.at(-1)!;
    expect(decodeURIComponent(String(aside))).toMatch(/collection:no-preview OR subject:\(.*"sex story"/);
    await later();
    expect([...library.itemsById(['a', 'b']).keys()]).toEqual(['a']);
    // These two make an answer ten times as large.
    expect(asked[0]).not.toMatch(/fl\[\]=(subject|collection)/);
  });
  test('an empty search asks nobody', async () => {
    const asked = web(() => found([]));
    expect(await library.findBooks(' ?! ', ['title'], 'books', true)).toEqual([]);
    expect(asked).toEqual([]);
  });
  test('a shorter record doesn’t undo what a longer one said', async () => {
    await library.addBooks([doc('a', { year: '1900', downloads: 1 })]);
    await library.addBooks([doc('a', { title: 'New', downloads: 2 })]);
    expect(all('SELECT title, year, downloads FROM books')).toEqual([{ title: 'New', year: '1900', downloads: 2 }]);
  });
  test('one that isn’t for everyone stays marked, whatever a list that only has its title says', async () => {
    await library.addBooks([doc('a', { title: 'Quiet', collection: 'no-preview' })]);
    await library.addBooks([doc('a', { title: 'Quiet' })]);
    expect(all('SELECT adult FROM books')).toEqual([{ adult: 1 }]);
    expect(library.booksWith(['quiet'], true, 5)).toEqual([]);
    expect(library.booksWith(['quiet'], false, 5)).toHaveLength(1);
  });
  test('safe mode goes by the title of those the phone has known for long', async () => {
    await library.addBooks([doc('k', { title: 'The Kama Sutra' }), doc('s', { title: 'The Sutra of Hui Neng' })]);
    expect(ids(library.booksWith(['sutra'], true, 5))).toEqual(['s']);
    expect(ids(library.booksWith(['sutra'], false, 5)).sort()).toEqual(['k', 's']);
  });
});

describe('the archive’s favourites of the week', () => {
  test('are kept in its order, without explicit ones', async () => {
    const asked = web(() => found([doc('b'), doc('x', { title: 'Adult comics' }), doc('a')]));
    expect(await library.fetchPopular(POPULAR['archive-books'])).toEqual(['b', 'a']);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('sort[]=week desc');
    expect(library.itemsById(['a', 'b', 'x']).size).toBe(2);
  });
  test('the archive is asked which of them aren’t for everyone, as their titles seldom say', async () => {
    web(() => found([doc('b'), doc('a')]), ['b']);
    expect(await library.fetchPopular('title:hindi')).toEqual(['a']);
    expect(await library.fetchPopular('title:hindi', true)).toEqual(['b', 'a']);
    expect([...library.itemsById(['a', 'b']).keys()]).toEqual(['a']);
  });
});

describe('editions', () => {
  const item = (itemId: string, title: string, creator: string | null = 'Jane Austen', mediaType = 'texts'): Item => ({
    itemId,
    title,
    creator,
    mediaType,
    coverArt: '',
  });
  test('one of each title and kind, without the one that’s open', () => {
    const items = [
      item('a', 'Emma'),
      item('b', 'EMMA (Version 2)'),
      item('c', 'Emma', null, 'audio'),
      item('d', 'Persuasion'),
      item('e', '!!!'),
      item('f', '???'),
    ];
    expect(ids(library.oncePerTitle(items, 'persuasion'))).toEqual(['a', 'c', 'e', 'f']);
    expect(ids(library.oncePerTitle(items, ''))).toEqual(['a', 'c', 'd', 'e', 'f']);
  });
  test('a book is its title and a surname', () => {
    const books = library.byBook([
      item('a', 'Emma'),
      item('b', 'The Emma', 'J. Austen, Somebody Else'),
      item('c', 'Emma', 'Alexander McCall Smith'),
      item('d', '…'),
      item('e', '…'),
      item('f', 'Strength to Love', 'Martin Luther King Jr.'),
      item('g', 'Strength to love', 'Martin Luther King'),
    ]);
    expect(books.map(book => [book.item.itemId, ids(book.others)])).toEqual([
      ['a', ['b']],
      ['c', []],
      ['d', []],
      ['e', []],
      ['f', ['g']],
    ]);
  });
});

describe('more of the same', () => {
  test('by one person, however the name is written', async () => {
    const by = (id: string, creator: string, downloads: number, more: Doc = {}) =>
      doc(id, { creator, downloads, ...more });
    await library.addBooks([
      by('open', 'J. R. R. Tolkien', 9, { title: 'The Hobbit' }),
      by('edition', 'J.R.R. Tolkien', 8, { title: 'Hobbit' }),
      by('rings', 'J.R.R. Tolkien', 5, { title: 'The Lord of the Rings' }),
      by('rings2', 'J.R.R. Tolkien', 7, { title: 'Lord of the Rings' }),
      by('leaf', 'Alan Lee; Tolkien, J. R. R.', 6, { title: 'Leaf' }),
      by('son', 'Christopher Tolkien', 99),
      by('hidden', 'J. R. R. Tolkien', 1, { collection: 'no-preview' }),
    ]);
    const more = (hideAdult: boolean) => {
      const probe = run(() => library.useMoreBy('J.R.R. Tolkien', 'open', hideAdult));
      probe.close();
      return ids(probe.last());
    };
    expect(more(true)).toEqual(['rings2', 'leaf']);
    expect(more(false)).toEqual(['rings2', 'leaf', 'hidden']);
    const nobody = run(() => library.useMoreBy(null, 'open', true));
    expect(nobody.last()).toEqual([]);
    nobody.close();
  });
  test('and fetched when there’s a connection', async () => {
    const asked = web(() => found([doc('leaf', { creator: 'Tolkien, J. R. R.' })]));
    await library.fetchMoreBy('J.R.R. Tolkien');
    await library.fetchMoreBy('?');
    expect(asked).toHaveLength(1);
    expect(library.itemsById(['leaf']).size).toBe(1);
  });
  test('by length', async () => {
    const heard = (id: string, title: string, runtime: string, downloads: number, more: Doc = {}) =>
      doc(id, { title, runtime, downloads, mediatype: 'audio', ...more });
    await library.addBooks([
      heard('short', 'Short', '10:00', 9),
      heard('emma', 'Emma', '1:00:00', 5),
      heard('emma2', 'Emma (Version 2)', '1:10:00', 7),
      heard('dracula', 'Dracula', '1:20:00', 6),
      heard('hidden', 'Hidden', '1:20:00', 60, { collection: 'no-preview' }),
      heard('long', 'Long', '2:00:00', 9),
    ]);
    const probe = run(() => library.useListensOfLength(3600, 7200, 5, false));
    expect(probe.last().map(({ itemId, seconds }) => [itemId, seconds])).toEqual([
      ['emma2', 4200],
      ['dracula', 4800],
    ]);
    probe.close();
  });
  test('music isn’t among the audiobooks, wherever it came from', async () => {
    const sound = (id: string, title: string) => doc(id, { title, mediatype: 'audio', runtime: '1:30:00' });
    web(() =>
      found([sound('dance', 'Dracula Dance'), sound('dracula_librivox', 'Dracula'), doc('text', { title: 'Dracula' })]),
    );
    await library.fetchMoreBy('Dracula');
    const known = () => library.booksWith(['dracula'], false, 9).map(({ itemId }) => itemId);
    expect(known().sort()).toEqual(['dracula_librivox', 'text']);
    // Nor is anything in a language nobody asked for.
    await library.addBooks([sound('dutch', 'Dracula [Dutch]'), sound('hindi', 'Dracula (Hindi Edition)')]);
    expect(known().sort()).toEqual(['dracula_librivox', 'hindi', 'text']);
    // Once a list of audiobooks has it, it stays one.
    await library.addBooks([sound('dance', 'Dracula Dance')]);
    await library.fetchMoreBy('Dracula');
    expect(known().sort()).toEqual(['dance', 'dracula_librivox', 'hindi', 'text']);
  });
  test('to hear instead of read, and the other way round', async () => {
    const emma = { title: 'Emma', creator: 'Austen, Jane' };
    await library.addBooks([
      doc('text', { ...emma, downloads: 1 }),
      doc('sound', { ...emma, mediatype: 'audio', downloads: 1 }),
      doc('better', { title: 'Emma (version 2)', creator: 'Jane Austen', mediatype: 'audio', downloads: 5 }),
      doc('other', { title: 'Emma', creator: 'Somebody Else', mediatype: 'audio', downloads: 50 }),
    ]);
    const otherOf = (metadata: Doc) => {
      const { detail } = mapDetail({ metadata: { identifier: 'x', ...metadata } }, null)!;
      const probe = run(() => library.useOtherForm(detail));
      probe.close();
      return probe.last()?.itemId;
    };
    expect(otherOf({ ...emma, mediatype: 'texts' })).toBe('better');
    expect(otherOf({ ...emma, mediatype: 'audio' })).toBe('text');
    expect(otherOf({ ...emma, title: 'Persuasion', mediatype: 'texts' })).toBeUndefined();
  });
});

describe('a book’s page', () => {
  const record = (metadata: Doc) => ({
    server: 's',
    dir: '/d',
    metadata: { identifier: 'e', title: 'Emma', mediatype: 'texts', openlibrary_work: 'OL7W', ...metadata },
    files: [{ name: 'e.pdf' }],
  });
  const about = 'A young woman who has never had a care arranges the lives of everyone around her, badly.';

  test('doesn’t wait for a better description, and keeps it once it has come', async () => {
    let answer = () => {};
    const asked = web(url =>
      url.includes('openlibrary')
        ? new Promise(done => (answer = () => done({ description: { value: about } })))
        : record({ description: 'A novel in three volumes.' }),
    );
    await library.addBooks([doc('e', { avg_rating: 4 })]);
    const probe = run(() => library.useDetail('e'));
    let fresh: ItemDetail | undefined;
    await act(async () => {
      fresh = await library.refreshDetail('e');
    });
    expect(fresh).toMatchObject({ description: 'A novel in three volumes.', rating: 4 });
    answer();
    await act(() => later());
    expect(probe.last()?.description).toBe(`${about}\n\nA novel in three volumes.`);
    await act(async () => {
      fresh = await library.refreshDetail('e');
    });
    expect(fresh?.description).toBe(probe.last()?.description);
    expect(asked.filter(url => url.includes('openlibrary'))).toEqual(['https://openlibrary.org/works/OL7W.json']);
    probe.close();
  });
  test('needs no other when its own is long enough, and takes none that’s shorter than a line', async () => {
    const asked = web(url =>
      url.includes('openlibrary') ? { description: 'Short.' } : record({ description: about.repeat(2) }),
    );
    await library.refreshDetail('e');
    await later();
    expect(asked).toHaveLength(1);
    web(url => (url.includes('openlibrary') ? { description: 'Short.' } : record({})));
    await library.refreshDetail('e');
    await later();
    expect(library.getDetail('e')?.description).toBe('');
  });
  test('files know their book', async () => {
    web(() => record({ openlibrary_work: undefined }));
    await library.refreshDetail('e');
    expect(library.getFile('e/e.pdf')).toEqual(library.getFiles('e')[0]);
    expect(library.getFile('e/e.pdf')).toMatchObject({
      itemTitle: 'Emma',
      title: 'e',
      url: 'https://s/d/e.pdf',
      coverArt: 'https://archive.org/services/img/e',
    });
    expect(library.getFile('e/none.pdf')).toBeNull();
  });
});

test('Open Library’s Markdown is read as words', async () => {
  const read = async (description: unknown) => {
    web(() => ({ description }));
    return aboutWork('OL1W');
  };
  expect(
    await read(
      'The **first** novel of *Jane* [Austen](https://x.org/a_(b)), in snake_case.[1]\r\n\r\nSee [this][2]. ([source][3])\r\n\r\n' +
        '[1]: https://a.org\r\n  [2]: https://b.org "B"\r\n[3]: https://c.org\r\n\r\n----------\r\nAlso contained in:\r\n - [Novels](https://y.org)',
    ),
  ).toBe('The first novel of Jane Austen, in snake_case.\n\nSee this.');
  expect(await read({ value: 'Three _stories_.\n\n**Contains:**\n- [One](https://x.org)\n- Two' })).toBe(
    'Three stories.',
  );
  expect(await read(undefined)).toBe('');
  const asked = web(() => ({}));
  expect([await aboutWork('OL1M'), await aboutWork('/works/OL1W'), await aboutWork('')]).toEqual(['', '', '']);
  expect(asked).toEqual([]);
});

describe('yours', () => {
  const item = (itemId: string, mediaType = 'texts') => ({
    itemId,
    title: itemId,
    creator: null,
    mediaType,
    coverArt: '',
  });
  test('they come with when that was, the newest first', () => {
    library.addLoved(item('a'));
    library.addLoved(item('b', 'audio'));
    library.addLoved(item('c'));
    library.restoreKept('loved', { ...item('old'), createdAt: 5 });
    const loved = run(() => library.useLoved());
    const names = () => ids(loved.last().map(one => one.item));
    expect(names()).toEqual(['c', 'b', 'a', 'old']);
    expect(loved.last()[3].at).toBe(5);
    act(() => library.addLoved(item('a')));
    expect(names()).toEqual(['a', 'c', 'b', 'old']);
    act(() => library.clearLoved());
    expect(loved.last()).toEqual([]);
    loved.close();
  });
  test('what was started is among the last sixty', () => {
    library.addOpened(item('early', 'audio'));
    for (let i = 0; i < 59; i++) library.addOpened(item(`b${i}`));
    const started = run(() => library.useStarted('listen'));
    expect(ids(started.last())).toEqual(['early']);
    act(() => library.addOpened(item('b59')));
    expect(started.last()).toEqual([]);
    started.close();
    const opened = run(() => library.useOpened(2));
    expect(ids(opened.last())).toEqual(['b59', 'b58']);
    opened.close();
  });
  test('thirty searches are remembered', () => {
    for (let i = 0; i < 35; i++) library.rememberSearch({ term: `s${i}`, filters: ['title'], kinds: ['audio'] });
    library.rememberSearch({ term: 'S20', filters: ['author'], kinds: ['texts'] });
    const past = library.pastSearches();
    expect(past).toHaveLength(30);
    expect(past[0]).toEqual({ term: 'S20', filters: ['author'], kinds: ['texts'] });
    expect(past.map(search => search.term).slice(1, 3)).toEqual(['s34', 's33']);
  });
  test('how far along each book is, where that’s known', () => {
    const probe = run(library.useProgress);
    act(() => {
      library.keepPage('a/a.pdf', 5);
      library.keepPage('b/in/b.pdf', 5, 10);
      library.keepPage('b/b.epub', 2, 10);
    });
    expect([...probe.last()]).toEqual([['b', 0.5]]);
    // The page viewer on the web doesn't say how many there are, which doesn't mean they're forgotten.
    act(() => library.keepPage('b/in/b.pdf', 10));
    expect(probe.last().get('b')).toBe(1);
    expect(library.keptPage('c/c.pdf')).toBeNull();
    probe.close();
  });
});

describe('shelves', () => {
  test('a shuffled section keeps its order as its books come in', () => {
    const plan = { id: 's', type: 'books' as const, label: '', ids: ['a', 'b', 'c'], shuffle: true };
    const draws = [0.9, 0.5, 0.1];
    const shuffle = makeShuffle(() => draws.shift()!);
    const book = (itemId: string): Item => ({ itemId, title: itemId, creator: null, mediaType: 'texts', coverArt: '' });
    const shown = (known: string[]) =>
      buildSections([plan], new Map(known.map(id => [id, book(id)])), shuffle).map(built =>
        built.type === 'books' ? ids(built.items) : [],
      );
    expect(shown(['a', 'c'])).toEqual([['c', 'a']]);
    expect(shown(['a', 'b', 'c'])).toEqual([['c', 'b', 'a']]);
  });
});

test('a title in other letters gives away a book that says it is in English', () => {
  const is = (title: string, language: string | null) => looksForeign({ title, language });
  expect(is('محاط بالحمقى', 'eng')).toBe(true);
  expect(is('中国国家地理', null)).toBe(true);
  expect(is('The Iliad (Ἰλιάς)', 'eng')).toBe(false);
  expect(is('गोदान', null)).toBe(false);
  expect(is('Godan', null)).toBe(false);
});

test('the home pages ask for books, and not for somebody’s whole library', () => {
  expect(POPULAR['archive-books']).toContain('item_size:[0 TO 4000000000]');
  expect(POPULAR['archive-books']).toContain('NOT title:(collection OR collections)');
});
