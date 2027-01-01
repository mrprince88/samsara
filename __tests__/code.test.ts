import { isProse, partsOfCode, tidyCode } from '../src/data/code';
import { readArticle } from '../src/data/epub';
import { spokenText } from '../src/data/aloud';

const of = (code: string, kind: string) =>
  partsOfCode(code)
    .filter(part => part.kind === kind)
    .map(part => part.text);

describe('code in an article', () => {
  test('keeps its lines and what they are set in by', () => {
    expect(
      readArticle(
        `<p>In a loop:</p><div><pre><span></span><span>while</span> (1) {
<span>  </span><span>int</span> fd =
      accept(sock, &amp;addr);

  serve(fd);
}
</pre></div><p>And so on.</p>`,
      ),
    ).toEqual([
      { type: 'text', text: 'In a loop:' },
      { type: 'code', text: 'while (1) {\n  int fd =\n      accept(sock, &addr);\n\n  serve(fd);\n}' },
      { type: 'text', text: 'And so on.' },
    ]);
  });

  test('has its lines however a website marks them', () => {
    const lines = { type: 'code', text: 'a {\n  b\n}' };
    expect(readArticle('<pre>a {<br>  b<br>}</pre>')).toEqual([lines]);
    expect(readArticle('<pre><code><div>a {</div><div>  b</div><div>}</div></code></pre>')).toEqual([lines]);
    expect(readArticle('<pre><ol><li>a {</li><li>  b</li><li>}</li></ol></pre>')).toEqual([lines]);
  });

  test('comes without the numbers of its lines', () => {
    expect(readArticle('<table><tr><td><pre>1\n2\n3</pre></td><td><pre>a {\n  b\n}</pre></td></tr></table>')).toEqual([
      { type: 'code', text: 'a {\n  b\n}' },
    ]);
  });

  test('has nothing around it', () => {
    expect(tidyCode('\n\n    a\n\tb  \n      c\n\n')).toBe('a\nb\n  c');
    expect(tidyCode(' \n\t\n')).toBe('');
    expect(tidyCode('42')).toBe('42');
  });

  test('is broken into lines only where it is really prose', () => {
    expect(isProse('Write a story about a sailor. '.repeat(8))).toBe(true);
    expect(isProse(`short()\nshort()\n${'x'.repeat(300)}`)).toBe(false);
  });

  test('is not read aloud', () => {
    expect(spokenText({ type: 'code', text: 'int main()' })).toBe('');
  });
});

describe('what is told apart in code', () => {
  test('its words, its values, and what is said about it', () => {
    const code = '// Starts\nint n = 0x1F; /* two\nlines */ return "a \\" b";';
    expect(of(code, 'aside')).toEqual(['// Starts', '/* two\nlines */']);
    expect(of(code, 'word')).toEqual(['int', 'return']);
    expect(of(code, 'value')).toEqual(['0x1F', '"a \\" b"']);
    expect(
      partsOfCode(code)
        .map(part => part.text)
        .join(''),
    ).toBe(code);
  });

  test('what only looks like a comment or a value is neither', () => {
    expect(of('get https://a.org/b', 'aside')).toEqual([]);
    expect(of('#include <stdio.h>', 'aside')).toEqual([]);
    expect(of("fn f<'a>(x: &'a str) -> &'a str", 'value')).toEqual([]);
    expect(of('x = 1 # one', 'aside')).toEqual(['# one']);
    expect(of('list.in, for_each, newline', 'word')).toEqual([]);
  });
});
