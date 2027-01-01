import { write } from '../src/data/db';
import { BREAK, keepHighlight, type Highlight } from '../src/data/highlights';
import { highlightFiles, markdownOf } from '../src/data/markdown';

const NOON = new Date(2027, 0, 1, 12).getTime();

const highlight = (over: Partial<Highlight> = {}): Highlight => ({
  id: NOON,
  fileId: 'alice/a.epub',
  itemId: 'alice',
  block: 3,
  from: 5,
  lastBlock: 3,
  to: 12,
  quote: 'Oh dear!',
  note: '',
  color: 0,
  chapter: 'I. Down the Rabbit-Hole',
  ...over,
});

const keepBook = (itemId: string, title: string, creator: string | null = null) =>
  write('details', 'INSERT OR REPLACE INTO details (itemId, title, coverArt, json) VALUES (?,?,?,?)', [
    itemId,
    title,
    '',
    JSON.stringify({ itemId, title, creator }),
  ]);

const book = (highlights: Highlight[], title = 'Alice', author: string | null = 'Lewis Carroll') =>
  markdownOf({ itemId: 'alice', title, author, highlights });

describe('a book’s highlights as Markdown', () => {
  test('have the book on top, then its chapters', () => {
    expect(
      book([
        highlight(),
        highlight({ quote: `I shall be late!${BREAK}She ran.`, note: 'Why **late**?', color: 1 }),
        highlight({ chapter: 'II. The Pool', quote: 'Curiouser' }),
      ]),
    ).toBe(
      `---
title: "Alice"
author: "Lewis Carroll"
source: https://archive.org/details/alice
---

# Alice

Lewis Carroll

## I. Down the Rabbit-Hole

> Oh dear!

*Amber, 1 January 2027*

> I shall be late!
>
> She ran.

Why **late**?

*Coral, 1 January 2027*

## II. The Pool

> Curiouser

*Amber, 1 January 2027*
`,
    );
  });

  test('keep the lines of a poem, and signs that mean something in Markdown', () => {
    const text = book([
      highlight({ quote: 'How  doth the\n  little *crocodile*' }),
      highlight({ quote: '1. # [x] <b>' }),
    ]);
    expect(text).toContain('> How doth the  \n> little \\*crocodile\\*\n');
    expect(text).toContain('> 1\\. # \\[x\\] \\<b\\>\n');
    expect(book([highlight({ quote: '# 9' })])).toContain('> \\# 9\n');
  });

  test('do without an author or a chapter', () => {
    const text = book([highlight({ chapter: '' })], 'A "good" book', null);
    expect(text).toContain('title: "A \\"good\\" book"\nsource:');
    expect(text).not.toMatch(/author|^##/m);
  });
});

describe('the files', () => {
  const names = () => highlightFiles().map(file => file.name);

  test('are one for every book, whatever it is called', async () => {
    expect(names()).toEqual([]);
    await keepBook('a1', 'Emma', 'Jane Austen');
    await keepBook('a2', 'EMMA', 'Somebody Else');
    await keepBook('a3', 'Emma');
    await keepBook('a4', '..What: is/this?  #1.', null);
    await keepBook('a5', '???');
    ['a1', 'a1', 'a2', 'a3', 'a4', 'a5', 'gone'].forEach((itemId, i) =>
      keepHighlight(highlight({ id: NOON + i, itemId, fileId: `${itemId}/${i}`, quote: `Words ${i}` })),
    );
    expect(names()).toEqual([
      'Emma.md',
      'EMMA (Somebody Else).md',
      'Emma 2.md',
      'What is this 1.md',
      'Book.md',
      'gone.md',
    ]);
    const [emma] = highlightFiles();
    expect(emma.text).toContain('> Words 0\n');
    expect(emma.text).toContain('> Words 1\n');
  });

  test('have names that fit, also in Hindi', async () => {
    const long = 'एक बहुत लंबी कहानी '.repeat(20);
    await keepBook('h1', long, long);
    await keepBook('h2', long, long);
    await keepBook('h3', 'x'.repeat(400), null);
    ['h1', 'h2', 'h3'].forEach((itemId, i) =>
      keepHighlight(highlight({ id: NOON + 100 + i, itemId, fileId: `${itemId}/b` })),
    );
    const found = names().filter(name => /^(एक|xx)/.test(name));
    expect(found).toHaveLength(3);
    for (const name of found) {
      expect(encodeURIComponent(name).replace(/%../g, '-').length).toBeLessThanOrEqual(255);
      expect(name).toMatch(/[^ .]\)?\.md$/);
    }
    // Cut between two words, never within one.
    expect(
      found[0]
        .replace('.md', '')
        .split(' ')
        .every(word => long.split(' ').includes(word)),
    ).toBe(true);
  });
});
