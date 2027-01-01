import { decodeFields, encodeFields } from '../src/data/firestoreValue';
import type { HomeList } from '../src/data/types';
import home from '../src/data/home.json';
import { buildSections, itemIdsOf, makeShuffle } from '../src/data/homepage';
import { mapDetail, scannedBooks, mapSearchDoc, parseDuration, playableFiles } from '../src/data/mappers';
import { onlinePageOf, onlineReaderUrl } from '../src/data/onlineReader';
import { searchQuery, creatorQuery } from '../src/data/query';
import {
  LentBookError,
  mapPageText,
  mapScans,
  paragraphsOf,
  scansUrl,
  shareOut,
  streamable,
  type Scan,
} from '../src/data/scans';
import { readStream } from '../src/data/summary';
import {
  decodeEntities,
  formatClock,
  formatSize,
  htmlToText,
  fileTitle,
  partTitle,
  headline,
  languageName,
} from '../src/data/text';
import { toNotice, updateNeeded } from '../src/state/notices';

describe('search queries', () => {
  test('every word has to match one of the chosen fields', () => {
    expect(searchQuery('art of', ['title', 'author'], ['texts'])).toBe(
      '(title:art OR creator:art) (title:of OR creator:of) AND mediatype:(texts)',
    );
  });
  test('query syntax in a search is only punctuation', () => {
    expect(searchQuery('who? (me): "yes"', ['title'], ['audio'])).toBe(
      '(title:who) (title:me) (title:yes) AND mediatype:(audio)',
    );
    expect(searchQuery('War AND Peace', ['title'], ['texts'])).toContain('(title:and)');
    expect(searchQuery(' ?! ', ['title'], ['texts'])).toBe('');
    expect(creatorQuery('Doyle, Arthur (1859-1930)')).toBe(
      'creator:(Doyle, Arthur 1859 1930) AND mediatype:(texts OR audio)',
    );
  });
});

describe('text', () => {
  test('descriptions lose their tags and keep their lines', () => {
    expect(htmlToText('<p>One &amp; <b>two</b><br>three</p><ul><li>a</li><li>b</li></ul>')).toBe(
      'One & two\nthree\n\n• a\n• b',
    );
  });
  test('entities', () => {
    expect(decodeEntities('&#8220;Caf&eacute;&#x201d; &unknown; &#0;')).toBe('“Café” &unknown; &#0;');
  });
  test('times and sizes', () => {
    expect([0, 65.9, 3723].map(formatClock)).toEqual(['0:00', '1:05', '1:02:03']);
    expect([2_400, 12_300_000, 1_500_000_000].map(formatSize)).toEqual(['2 KB', '12 MB', '1.5 GB']);
  });
});

describe('archive.org records', () => {
  test('durations come in three shapes', () => {
    expect(['754.2', '12:34', '1:02:03', 'n/a', '', undefined].map(parseDuration)).toEqual([754, 754, 3723, 0, 0, 0]);
  });
  test('search results', () => {
    expect(
      mapSearchDoc({
        identifier: 'x',
        title: ['A', 'B'],
        creator: 'C',
        collection: ['no-preview'],
      }),
    ).toMatchObject({
      title: 'A, B',
      creator: 'C',
      adult: true,
      rating: null,
    });
    expect(mapSearchDoc({ title: 'No id' })).toBeNull();
  });
  const response = {
    server: 'ia800.us.archive.org',
    dir: '/1/items/book',
    metadata: {
      identifier: 'book',
      title: 'THE BOOK',
      mediatype: 'audio',
      creator: ['Ann', 'Bob'],
      subject: 'war; peace;war',
    },
    files: [
      { name: '01 one.ogg', title: 'One', format: 'Ogg Vorbis' },
      {
        name: '01 one.mp3',
        title: 'One',
        format: '128Kbps MP3',
        length: '1:00',
        size: '100',
      },
      { name: '01 one_64kb.mp3', title: 'One', format: '64Kbps MP3' },
      {
        name: '02 two.mp3',
        title: 'Two',
        format: '128Kbps MP3',
        length: '61.5',
      },
      { name: 'cover_1.jpg' },
      { name: 'book_meta.xml' },
    ],
  };
  test('item details', () => {
    const { detail, files } = mapDetail(response, 4)!;
    expect(detail).toMatchObject({
      title: 'The Book',
      creator: 'Ann, Bob',
      subjects: ['War', 'Peace'],
      coverArt: 'https://archive.org/download/book/cover_1.jpg',
      mainFile: 'book/01 one.mp3',
      lent: false,
    });
    expect(files).toHaveLength(4);
    expect(files[1].url).toBe('https://ia800.us.archive.org/1/items/book/01%20one.mp3');
  });
  test('each chapter plays once, in one format', () => {
    const { files } = mapDetail(response, null)!;
    expect(playableFiles(files).map(f => f.name)).toEqual(['01 one.mp3', '02 two.mp3']);
  });
  test('a chapter whose two files have different titles plays once too', () => {
    const file = (name: string, title: string, format: string) => ({ name, title, format, length: '60', size: '9' });
    const { files } = mapDetail(
      {
        ...response,
        files: [
          file('a_01_64kb.mp3', 'One', '64Kbps MP3'),
          file('a_02_64kb.mp3', 'Chapter 2', '64Kbps MP3'),
          file('a_03_64kb.mp3', 'Three', '64Kbps MP3'),
          file('a_01_128kb.mp3', 'One', '128Kbps MP3'),
          file('a_02_128kb.mp3', 'Two', '128Kbps MP3'),
        ],
      },
      null,
    )!;
    expect(playableFiles(files).map(f => f.name)).toEqual(['a_01_64kb.mp3', 'a_02_64kb.mp3', 'a_03_64kb.mp3']);
  });
  test('an answer with no metadata is a missing item', () => {
    expect(mapDetail({}, null)).toBeNull();
  });
});

describe('reading without downloading', () => {
  const text = (files: { name: string; source?: string; size?: string }[], extra = {}) =>
    mapDetail(
      {
        server: 'ia800.us.archive.org',
        dir: '/1/items/book',
        metadata: { identifier: 'book', title: 'Book', mediatype: 'texts', ...extra },
        files,
      },
      null,
    )!;

  test('a publisher’s e-book comes first, with its pictures', () => {
    const { detail, files } = text([
      { name: 'music/aged.pdf', source: 'original', size: '900' },
      { name: 'pg1.epub', source: 'original', size: '76511' },
      { name: 'pg1-images.epub', source: 'original', size: '4101787' },
    ]);
    expect(detail.mainFile).toBe('book/pg1-images.epub');
    expect(streamable(detail, files.find(f => f.fileId === detail.mainFile)!)).toBe('text');
  });
  test('a scan opens as pages, not as the e-book made from it', () => {
    const { detail, files } = text([
      { name: 'book.epub', source: 'derivative' },
      { name: 'book_bw.pdf', source: 'derivative' },
      { name: 'book.pdf', source: 'derivative' },
      { name: 'book_orig_jp2.tar', source: 'original' },
      { name: 'book_jp2.zip', source: 'derivative' },
    ]);
    expect(detail).toMatchObject({ mainFile: 'book/book.pdf', scans: 'book' });
    expect(streamable(detail, files.find(f => f.fileId === detail.mainFile)!)).toBe('scans');
    expect(scansUrl(detail)).toBe(
      'https://ia800.us.archive.org/BookReader/BookReaderJSIA.php?id=book&itemPath=%2F1%2Fitems%2Fbook' +
        '&server=ia800.us.archive.org&format=jsonp&subPrefix=book&requestUri=%2Fdetails%2Fbook',
    );
  });
  test('a book that was cut into many web pages opens as plain text, which is the whole of it', () => {
    const page = { name: '86-h/86-h.htm', source: 'original', size: '9000' };
    const whole = { name: '86-0.txt', source: 'original', size: '650000' };
    expect(text([page, whole]).detail.mainFile).toBe('book/86-0.txt');
    expect(text([{ ...page, size: '700000' }, whole]).detail.mainFile).toBe('book/86-h/86-h.htm');
    expect(text([page]).detail.mainFile).toBe('book/86-h/86-h.htm');
  });
  test('pages alone are enough', () => {
    const { detail } = text([{ name: 'Vol 1_jp2.zip' }]);
    expect(detail.mainFile).toBe('book/Vol 1');
    expect(streamable(detail, null)).toBe('scans');
  });
  test('a lent book is never opened here', () => {
    const { detail, files } = text([{ name: 'book.pdf' }, { name: 'book_jp2.zip' }], {
      'access-restricted-item': 'true',
    });
    expect(streamable(detail, files[0])).toBeNull();
    expect(() => mapScans({ data: { data: { isRestricted: true }, brOptions: { data: [] } } })).toThrow(LentBookError);
  });
  test('a book that only comes as text can be read, from its fullest edition', () => {
    const gutenberg = [
      { name: '19033-8.txt', source: 'original', size: '74735' },
      { name: '19033-h/19033-h.htm', source: 'original', size: '92237' },
      { name: '19033.txt', source: 'original', size: '74736' },
      { name: 'README.txt', source: 'original', size: '999999' },
      { name: '19033_djvu.txt', source: 'derivative', size: '999999' },
    ];
    const { detail, files } = text(gutenberg);
    expect(files.map(f => f.name)).toEqual(['19033-8.txt', '19033-h/19033-h.htm', '19033.txt']);
    expect(detail.mainFile).toBe('book/19033-h/19033-h.htm');
    expect(streamable(detail, files[1])).toBe('text');
    expect(text(gutenberg.filter(f => !f.name.endsWith('.htm'))).detail.mainFile).toBe('book/19033-8.txt');
    expect(text([...gutenberg, { name: 'a.pdf', source: 'original' }]).detail.mainFile).toBe('book/a.pdf');
  });
  test('a file with neither has to be downloaded', () => {
    const { detail, files } = text([{ name: 'book.pdf', source: 'original' }]);
    expect(streamable(detail, files[0])).toBeNull();
  });
  test('the page list is read in order, leaving out what can’t be shown', () => {
    const page = (n: number) => ({ uri: `https://a/${n}`, width: 10, height: 20 });
    const spreads = [[page(1)], [page(2), page(3)], [{ width: 1 }]];
    expect(mapScans({ data: { data: {}, brOptions: { data: spreads } } })).toEqual({
      pages: [
        ['https://a/1', 10, 20],
        ['https://a/2', 10, 20],
        ['https://a/3', 10, 20],
      ],
      numbers: [0, 1, 2],
      leaves: [0, 1, 2],
      total: 4,
    });
    expect(mapScans({ data: {}, brOptions: { data: spreads } }).pages).toHaveLength(3);
  });
  test('the text of a page comes in paragraphs, with cut words joined', () => {
    const word = (w: string) => `<WORD coords="1,2,3,4">${w}</WORD>`;
    const line = (...words: string[]) => `<LINE>${words.map(word).join('\n')}</LINE>`;
    const page = `<OBJECT><PARAGRAPH>${line('To', 'Sher-')}${line('lock', 'Holmes', 'she', '&amp;')}</PARAGRAPH>
      <PARAGRAPH>${line('.', '|')}</PARAGRAPH><PARAGRAPH>${line(
      '--^&apos;Xl.',
      ').&#8226;.!',
      'lG&gt;.S-&gt;',
    )}</PARAGRAPH><PARAGRAPH>${line('Two')}</PARAGRAPH></OBJECT>`;
    expect(mapPageText(page)).toEqual(['To Sherlock Holmes she &', 'Two']);
    const first = 'It is a truth universally acknowledged , that a single man in possession of a good';
    const paragraph = (words: string) => `<PARAGRAPH>${line(...words.split(' '))}</PARAGRAPH>`;
    expect(mapPageText(paragraph(first) + paragraph('fortune must want a wife .') + paragraph('However'))).toEqual([
      'It is a truth universally acknowledged, that a single man in possession of a good fortune must want a wife.',
      'However',
    ]);
  });
  test('and so does that of a PDF, which only has lines', () => {
    const text =
      'It was the best of times, it was the worst\nof times, and won-\nderful.\nThe next one starts here, and is long.';
    expect(paragraphsOf(text)).toEqual([
      'It was the best of times, it was the worst of times, and wonderful.',
      'The next one starts here, and is long.',
    ]);
    expect(paragraphsOf('')).toEqual([]);
  });
  test('image sets', () => {
    expect(scannedBooks(['a_jp2.zip', 'a_orig_jp2.tar', 'b_raw_jp2.zip', 'c_tif.zip', 'a.pdf'])).toEqual(['a', 'c']);
  });
});

describe('home page', () => {
  test('sections hold the books known so far', () => {
    const section = { label: '', shuffle: false };
    const docs = [
      { ...section, id: 'a', type: 'books' as const, ids: ['one', 'two'] },
      { ...section, id: 'c', type: 'subjects' as const, ids: ['Poetry'] },
    ];
    const one = { itemId: 'one', title: 'One', creator: null, mediaType: 'texts', coverArt: '' };
    expect(itemIdsOf(docs)).toEqual(['one', 'two']);
    expect(buildSections(docs, new Map([['one', one]]), x => [...x])).toEqual([
      { type: 'books', key: 'a', items: [one] },
      { type: 'subjects', key: 'c', subjects: ['Poetry'] },
    ]);
  });
  test('the list in the app has every book its sections name', () => {
    const books = new Set(home.books.map(book => book.identifier));
    expect(itemIdsOf((home as HomeList).sections).filter(id => !books.has(id))).toEqual([]);
    expect(home.sections.some(section => section.type === 'subjects')).toBe(true);
    expect(home.books.every(book => mapSearchDoc(book)?.title)).toBe(true);
    expect(home.books.filter(book => ![book.language ?? 'eng'].flat().some(name => /^(?:en|hi)/i.test(name)))).toEqual(
      [],
    );
  });
  test('a shuffle keeps its order while more items arrive', () => {
    const shuffle = makeShuffle();
    expect(shuffle([1, 2, 3, 4])).toEqual(shuffle([1, 2, 3, 4]));
  });
});

test('Firestore values survive the round trip', () => {
  const value = {
    a: 'x',
    b: 2,
    c: 2.5,
    d: true,
    e: null,
    f: ['y', 1],
    g: { h: 'z' },
  };
  expect(decodeFields(encodeFields(value))).toEqual(value);
});

test('online reader pages', () => {
  const url = onlineReaderUrl('book', 'A file.pdf', 12);
  expect(url).toBe('https://archive.org/details/book/A%20file/page/n11/mode/1up?view=theater');
  expect(onlinePageOf(url)).toBe(12);
  expect(onlinePageOf(onlineReaderUrl('book', 'A file.pdf', 0))).toBe(1);
});

test('a summary is read as it streams in, half-received lines included', () => {
  const line = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;
  expect(readStream(`${line('One ')}${line('two')}data: {"choices":[{"del`)).toBe('One two');
  expect(readStream(`${line('End')}data: [DONE]\n`)).toBe('End');
});

test('published notices', () => {
  expect(updateNeeded({ oldest: 5 }, 4)).toBe('needed');
  expect(updateNeeded({ broken: [4], newest: 9 }, 4)).toBe('needed');
  expect(updateNeeded({ newest: 5 }, 4)).toBe('offered');
  expect(updateNeeded({}, 4)).toBe('none');
  expect(toNotice({ showing: true, id: '1', asks: true })).toMatchObject({ asks: true });
  expect(toNotice({ showing: false, id: '1' })).toBeNull();
});

describe('words on screen', () => {
  it('gives files names a reader would recognise', () => {
    expect(fileTitle('36308-h/images/jabberwocky', 'Songs')).toBe('Jabberwocky');
    expect(fileTitle('pg36308', 'Songs')).toBe('Songs');
    expect(fileTitle('Art_War_1107', 'The Art of War')).toBe('The Art of War');
    expect(fileTitle('chapter-12', 'Emma')).toBe('Chapter 12');
    expect(fileTitle('01 - Laying Plans', 'The Art of War')).toBe('01 - Laying Plans');
    expect(partTitle('01 - Laying Plans', 'The Art of War')).toBe('Laying Plans');
    expect(partTitle("08 - \\'Your Ladyship\\'", 'Cranford')).toBe("'Your Ladyship'");
  });
  it('writes shelf labels as headings', () => {
    expect(headline('featured in english')).toBe('Featured in English');
    expect(headline('movie adaptation')).toBe('Movie adaptation');
  });
  it('names languages, and leaves out codes it does not know', () => {
    expect(languageName('eng')).toBe('English');
    expect(languageName('Hindi')).toBe('Hindi');
    expect(languageName('zxx')).toBe('');
  });
});

test('the two servers that have a book are asked for every other page', () => {
  const page = (server: string, n: number): Scan => [`https://${server}/images.php?n=${n}`, 100, 160];
  const scans = {
    pages: [0, 1, 2].map(n => page('ia80.example', n)),
    numbers: [0, 1, 2],
    leaves: [1, 2, 3],
    total: 3,
  };
  const shared = [page('ia60.example', 0), page('ia80.example', 1), page('ia60.example', 2)];
  const home = { server: 'ia80.example', dir: '/d', twin: 'ia60.example' };
  expect(shareOut(scans, home).pages).toEqual(shared);
  // Whichever of them answered, and however often it's done, each page keeps its address.
  expect(shareOut(shareOut(scans, home), { ...home, server: home.twin, twin: home.server }).pages).toEqual(shared);
  expect(shareOut(scans, { server: 'ia80.example', dir: '/d' })).toBe(scans);
});
