import { parsePlainText, parseWebBook } from '../src/data/textBook';
import { parseEpub, resolvePath, type Block, describePicture } from '../src/data/epub';

const container = '<container><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>';
const page = (body: string) => `<?xml version="1.0"?><html><head><title/></head><body>${body}</body></html>`;

function opf(items: [string, string, string?][], spine: string[]) {
  const manifest = items.map(([id, href, extra = '']) => `<opf:item id="${id}" href="${href}" ${extra}/>`).join('');
  const refs = spine.map(id => `<opf:itemref idref="${id}"/>`).join('');
  return `<opf:package><opf:manifest>${manifest}</opf:manifest><opf:spine>${refs}</opf:spine></opf:package>`;
}

const ncx = (points: [string, string][]) =>
  `<ncx><navMap>${points
    .map(([t, src]) => `<navPoint><navLabel><text>${t}</text></navLabel><content src="${src}"/></navPoint>`)
    .join('')}</navMap></ncx>`;

const texts = (blocks: Block[]) => blocks.map(b => ('text' in b ? b.text : b.type));

test('links resolve against the file they are in', () => {
  expect(resolvePath('OEBPS/text/a.html', '../images/b%20c.jpg')).toBe('OEBPS/images/b c.jpg');
  expect(resolvePath('a.html', '#x')).toBe('a.html#x');
  expect(resolvePath('a.html', '100%.html')).toBe('100%.html');
});

test('a book split across files keeps all of its text', () => {
  const book = parseEpub({
    'META-INF/container.xml': container,
    'OEBPS/book.opf': opf(
      [
        ['ncx', 'toc.ncx'],
        ['a', 'a.html'],
        ['b', 'b.html'],
      ],
      ['a', 'b'],
    ),
    'OEBPS/toc.ncx': ncx([
      ['First', 'a.html'],
      ['Second', 'a.html#two'],
    ]),
    'OEBPS/a.html': page('<h1>First</h1><p>One <i>and</i>\n more.</p><h2><a id="two"/>Second</h2><p>Two<br/>lines</p>'),
    'OEBPS/b.html': page('<div>Carried <b>on</b></div>'),
  });
  // Nothing in the contents points at b.html, and it is still here.
  expect(texts(book.blocks)).toEqual(['First', 'One and more.', 'Second', 'Two\nlines', 'Carried on']);
  expect(book.contents).toEqual([
    { title: 'First', index: 0 },
    { title: 'Second', index: 2 },
  ]);
});

test('pictures, rules and skipped markup', () => {
  const book = parseEpub({
    'META-INF/container.xml': container,
    'OEBPS/book.opf': opf(
      [
        ['a', 'text/a.xhtml'],
        ['c', 'cover.jpg', 'media-type="image/jpeg"'],
      ],
      ['c', 'a'],
    ),
    'OEBPS/text/a.xhtml': page('<style>p{}</style><p>Look: <img src="../i/1.png"/> there</p><hr/><script>x</script>'),
  });
  expect(book.blocks).toEqual([
    { type: 'image', path: 'OEBPS/cover.jpg' },
    { type: 'text', text: 'Look:' },
    { type: 'image', path: 'OEBPS/i/1.png' },
    { type: 'text', text: 'there' },
    { type: 'rule' },
  ]);
});

test('dead links in the contents give way to the headings on the pages', () => {
  const book = parseEpub({
    'META-INF/container.xml': container,
    'OEBPS/book.opf': opf(
      [
        ['ncx', 'toc.ncx'],
        ['a', 'a.html'],
        ['b', 'b.html'],
      ],
      ['a', 'b'],
    ),
    'OEBPS/toc.ncx': ncx([
      ['Gone', 'x.html'],
      ['Lost', 'y.html'],
      ['Here', 'a.html'],
    ]),
    'OEBPS/a.html': page('<h2>Chapter\n one</h2><p>a</p>'),
    'OEBPS/b.html': page('<h2>Chapter two</h2><p>b</p>'),
  });
  expect(book.contents.map(c => c.title)).toEqual(['Chapter one', 'Chapter two']);
});

test('newer books list their contents in a navigation page', () => {
  const book = parseEpub({
    'META-INF/container.xml': container,
    'OEBPS/book.opf': opf(
      [
        ['n', 'nav.xhtml', 'properties="nav"'],
        ['a', 'a.html'],
      ],
      ['a'],
    ),
    'OEBPS/nav.xhtml': page(
      '<nav epub:type="landmarks"><a href="z">Z</a></nav><nav epub:type="toc"><a href="a.html">Start</a></nav>',
    ),
    'OEBPS/a.html': page('<p>a</p>'),
  });
  expect(book.contents).toEqual([{ title: 'Start', index: 0 }]);
});

test('something that is not a book says so', () => {
  expect(() => parseEpub({ 'readme.xml': '<a/>' })).toThrow('no table of files');
});

describe('books that are one file', () => {
  const text = (blocks: { type: string; text?: string }[]) => blocks.map(b => `${b.type}: ${b.text ?? ''}`);

  test('a web page loses its terms, page numbers and layout', () => {
    const { blocks, contents } = parseWebBook(
      '14838-h.htm',
      `<html><head><title>x</title></head><body><pre>Terms\n\n*** START OF THIS PROJECT GUTENBERG EBOOK PETER RABBIT ***\n</pre>
      <h1>Peter<br>Rabbit</h1><p>Once upon a time <span class="pagenum">[Pg 7]</span>there were
      <i>four</i> little Rabbits</p><img src="images/i7.jpg"><h2>Second</h2>
      <table><tr><td>Flopsy</td><td>1</td></tr><tr><td>Mopsy</td><td>2</td></tr></table>
      <p>and Peter.</p><pre>End of the Project Gutenberg EBook of Peter Rabbit</pre><p>More terms</p></body></html>`,
    );
    expect(blocks).toEqual([
      { type: 'heading', text: 'Peter\nRabbit' },
      { type: 'text', text: 'Once upon a time there were four little Rabbits' },
      { type: 'image', path: 'images/i7.jpg' },
      { type: 'heading', text: 'Second' },
      { type: 'text', text: 'Flopsy  1' },
      { type: 'text', text: 'Mopsy  2' },
      { type: 'text', text: 'and Peter.' },
      { type: 'heading', text: 'About this edition' },
      { type: 'text', text: 'Terms\n\n*** START OF THIS PROJECT GUTENBERG EBOOK PETER RABBIT ***' },
      { type: 'text', text: 'End of the Project Gutenberg EBook of Peter Rabbit' },
      { type: 'text', text: 'More terms' },
    ]);
    expect(contents).toEqual([
      { title: 'Peter Rabbit', index: 0 },
      { title: 'Second', index: 3 },
      { title: 'About this edition', index: 7 },
    ]);
  });

  test('a verse is one paragraph, however its lines are marked up', () => {
    const { blocks } = parseWebBook(
      'poem.htm',
      `<div class="stanza"><span class="linenum">15</span><p>To see what end of fight</p><p class="i4">should him befall</p></div>
      <div class="stanza"><span class="i0">How doth the little<br /></span><span class="i2">Improve its tail<br /></span></div><p>He said.</p>`,
    );
    expect(blocks).toEqual([
      { type: 'text', text: 'To see what end of fight\n\u2002\u2002should him befall' },
      { type: 'text', text: 'How doth the little\n\u2002Improve its tail' },
      { type: 'text', text: 'He said.' },
    ]);
  });

  test('plain text gets its paragraphs, verse and chapters back', () => {
    const filler = Array.from(
      { length: 60 },
      (_, i) => `This is paragraph number ${i} and it is here to make up the numbers,\nas it goes on.`,
    );
    const book = parsePlainText(
      [
        'Terms of use',
        '*** START OF THE PROJECT GUTENBERG EBOOK ALICE ***',
        "ALICE'S ADVENTURES",
        'CHAPTER I.\r\nDown the Rabbit-Hole',
        'Alice was beginning to get _very_ tired of sitting by her sister on the\r\nbank--and of having nothing to do.',
        '     How doth the little crocodile\n       Improve his shining tail,',
        '* * * * *',
        '--NO MORE!',
        ...filler,
        '*** END OF THE PROJECT GUTENBERG EBOOK ALICE ***',
        'More terms',
      ].join('\n\n'),
    );
    expect(text(book.blocks.slice(0, 6))).toEqual([
      "heading: ALICE'S ADVENTURES",
      'heading: CHAPTER I.\nDown the Rabbit-Hole',
      'text: Alice was beginning to get very tired of sitting by her sister on the bank—and of having nothing to do.',
      'text: How doth the little crocodile\n\u2002Improve his shining tail,',
      'rule: ',
      'text: —NO MORE!',
    ]);
    // Then the terms, after a heading of their own.
    expect(text(book.blocks.slice(6 + filler.length))[0]).toBe('heading: About this edition');
    expect(book.blocks).toHaveLength(6 + filler.length + 5);
  });

  test('the start of a book reads like the whole of it, without its cut-off end or the terms', () => {
    const paragraphs = Array.from({ length: 8 }, (_, i) => `<p>Paragraph ${i}</p>`).join('');
    const page = `<pre>*** START OF THIS PROJECT GUTENBERG EBOOK X ***</pre><p>Produced by A. Typist</p><h2>-- I --</h2>${paragraphs}`;
    const whole = parseWebBook('x.htm', `${page}<p>The end</p>`);
    const start = parseWebBook('x.htm', `${page}<p>The e`, false);
    expect(start.blocks).toHaveLength(9);
    expect(start.blocks).toEqual(whole.blocks.slice(0, 9));
    expect(start.contents).toEqual([]);
    expect(start.blocks[0]).toEqual({ type: 'heading', text: 'I' });
    expect(whole.blocks[11]).toEqual({ type: 'text', text: 'Produced by A. Typist' });
  });

  test('a web page that is one long paragraph is cut where its lines begin', () => {
    const line = 'It was a long line that went on for quite a while, as they do in novels of that time. '
      .repeat(4)
      .trim();
    const { blocks } = parseWebBook('x.htm', `<p>${Array.from({ length: 90 }, () => line).join('<br>')}</p>`);
    expect(blocks).toHaveLength(90);
    expect(blocks[0]).toEqual({ type: 'text', text: line });
  });

  test('a list of a hundred thousand words comes in pieces', () => {
    const words = Array.from({ length: 1000 }, (_, i) => `word${i}`).join('\n');
    expect(parsePlainText(words).blocks).toHaveLength(13);
  });
});

describe('what a picture shows', () => {
  it.each([
    ['[Illustration: The Mad  Hatter]', 'The Mad Hatter'],
    ['Alice and the Rabbit', 'Alice and the Rabbit'],
    ['[Illustration]', undefined],
    ['[Image unavailable.]', undefined],
    ['i7.jpg', undefined],
    [undefined, undefined],
    ['', ''],
    ['illo12', undefined],
    ['Plate 12', 'Plate 12'],
  ])('%s', (alt, words) => expect(describePicture(alt)).toBe(words));
});
