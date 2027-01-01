import { spokenText } from '../src/data/aloud';
import { textOf } from '../src/data/articles';
import { readArticle, readWebPage, type Block } from '../src/data/epub';

/** Each link as its words and where they lead. */
const linksOf = (block: Block) =>
  'links' in block ? (block.links ?? []).map(({ from, to, href }) => [block.text.slice(from, to), href]) : [];
const allOf = (html: string) => readArticle(html).map(linksOf);

const SITE = 'https://example.org/late';

describe('links in an article', () => {
  test('are where their words are', () => {
    expect(allOf(`<p>  I woke up to <a href="${SITE}"> a  link</a>, and <a href="${SITE}/2">another</a>.</p>`)).toEqual(
      [
        [
          ['a link', SITE],
          ['another', `${SITE}/2`],
        ],
      ],
    );
    expect(allOf(`<p>One<br> two <a href="${SITE}">three<br>four</a></p>`)).toEqual([
      [
        ['three', SITE],
        ['four', SITE],
      ],
    ]);
    expect(allOf(`<h2><a href="${SITE}">A <em>whole</em> heading</a></h2>`)).toEqual([[['A whole heading', SITE]]]);
  });

  test('stay with their words in a row of a table', () => {
    const row = `<table><tr><td>First<br>cell</td><td>see <a href="${SITE}">this</a></td></tr></table>`;
    const [block] = readArticle(row);
    expect(block).toMatchObject({ text: 'First cell  see this' });
    expect(linksOf(block)).toEqual([['this', SITE]]);
  });

  test('only lead to websites and places on the page', () => {
    for (const href of ['javascript:alert(1)', 'mailto:someone@example.org', 'intent://x', '#nowhere', '#', ''])
      expect(readArticle(`<p>Press <a href="${href}">here</a></p>`)).toEqual([{ type: 'text', text: 'Press here' }]);
    expect(readArticle(`<p>A picture <a href="${SITE}"><img src="x.jpg"></a></p>`)).toEqual([
      { type: 'text', text: 'A picture' },
    ]);
  });

  const notes =
    '<h2>Late</h2><p>Advertisement</p><p id="r1">Always<a href="#n1">1</a> late.</p><p>More.</p>' +
    '<p id="n1">Nearly. <a href="#r1">↩</a></p>';

  test('lead to a footnote and back', () => {
    expect(allOf(notes)).toEqual([[], [], [['1', '#4']], [], [['↩', '#2']]]);
    // The title and the ad aren't shown, so the rest has moved up.
    const { blocks } = textOf(notes, '', 'Late');
    expect(blocks.map(linksOf)).toEqual([[['1', '#2']], [], [['↩', '#0']]]);
  });

  test('take the brackets around a footnote along', () => {
    const [block] = readArticle('<p>It is short. [<a href="#f1">1</a>] Really.</p><p><a name="f1">[1]</a> Very.</p>');
    expect(linksOf(block)).toEqual([['[1]', '#1']]);
    expect(spokenText(block)).toBe('It is short. Really.');
  });

  test('are left out of books', () => {
    expect(readWebPage('a.html', `<p>See <a href="${SITE}">this</a></p>`)).toEqual([
      { type: 'text', text: 'See this' },
    ]);
  });

  test('are not spelled out by the voice', () => {
    const { blocks } = textOf(notes, '', 'Late');
    expect(blocks.map(spokenText)).toEqual(['Always late.', 'More.', 'Nearly.']);
    expect(spokenText({ type: 'text', text: 'It was http://www.example.org/life/one-thing/1097735/ again' })).toBe(
      'It was example.org again',
    );
  });
});
