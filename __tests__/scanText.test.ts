import { aloudFrom, voiceFor } from '../src/data/aloud';
import { tidyParagraphs } from '../src/data/scans';
import {
  aloudScan,
  fillIn,
  has,
  isHindi,
  joinPages,
  loadScanText,
  loadSomePages,
  pageAt,
  paragraphsOn,
  startOf,
  withoutCodes,
} from '../src/data/scanText';
import type { ItemDetail } from '../src/data/types';
import { Device } from '../src/native';

const LONG = 'He walked along the river for a long time and thought about everything that had been said';

describe('the pages of a scan', () => {
  const text = joinPages([['Title'], [], ['One.', 'Two.'], ['Three.']], true);

  test('each has its paragraphs', () => {
    expect([1, 2, 3, 4].map(page => paragraphsOn(text, page))).toEqual([['Title'], [], ['One.', 'Two.'], ['Three.']]);
  });

  test('a paragraph leads back to its page', () => {
    expect([1, 2, 3, 4].map(page => pageAt(startOf(page)))).toEqual([1, 2, 3, 4]);
    expect(text.paragraphs[startOf(3) + 1]).toBe('Two.');
  });

  test('one with more than there is room for keeps all of them', () => {
    const many = Array.from({ length: 90 }, (_, i) => `Line ${i}.`);
    const crowded = joinPages([many, ['After.']], true);
    expect(paragraphsOn(crowded, 1).join('\n')).toBe(many.join('\n'));
    expect(paragraphsOn(crowded, 2)).toEqual(['After.']);
  });
});

test('a jumbled Hindi text is told from a real one', () => {
  const real = 'यह उस समय की बात है जब गाँव में कोई सड़क नहीं थी और लोग पैदल ही चलते थे। '.repeat(5);
  const poem = 'होइहि सोइ जो राम रचि राखा। को करि तर्क बढ़ावै साखा॥ मंगल भवन अमंगल हारी। '.repeat(5);
  const jumbled =
    'बप्रेचशारप्रे बशाकतू ककी बडड़ी तक कह सप्रे जिशातप्रे, उनकप्रे ललए ततो मशानसरतोविर पहघुयचनशा भड़ी थशा। '.repeat(6);
  expect([real, poem, jumbled].map(isHindi)).toEqual([true, true, false]);
  expect(isHindi("xksnku eqa'kh izsepan ".repeat(20))).toBe(false);
});

test('words that were cut in two are put together', () => {
  expect(tidyParagraphs(['black jet orna- ments, fairly well- to-do, a type-writer\nand a fore-\nfinger'])).toEqual([
    'black jet ornaments, fairly well-to-do, a type-writer and a forefinger',
  ]);
});

describe('what is said of a scan', () => {
  test('neither page numbers nor what stands over every page', () => {
    const page = (n: number) => [`आनन्द मठ ${n}`, `यह पन्ना ${n} है।`, String(n)];
    const { words } = aloudScan('आनन्द मठ', joinPages([1, 2, 3, 4].map(page), true));
    expect(words.filter(Boolean)).toEqual([1, 2, 3, 4].map(n => `यह पन्ना ${n} है।`));
  });

  test('what someone says at the top of several pages', () => {
    const { words } = aloudScan(
      'Book',
      joinPages(
        [1, 2, 3, 4].map(n => ['“Yes.”', `${LONG} on day ${n}.`]),
        true,
      ),
    );
    expect(words.filter(said => said === '“Yes.”')).toHaveLength(4);
  });

  test('a title in capitals beside a number is not said, a short last line is', () => {
    const { words } = aloudScan(
      'Holmes',
      joinPages([['A CASE OF IDENTITY 67', `${LONG}.`, '“It surprised me.”']], true),
    );
    expect(words.slice(0, 3)).toEqual(['', `${LONG}.`, '“It surprised me.”']);
  });

  test('a sentence goes on over the page', () => {
    const { words } = aloudScan(
      'Book',
      joinPages(
        [[`${LONG} by the wo-`], ['12', 'men on the bridge. Then he slept.'], [`${LONG}.`], ['It was late.']],
        true,
      ),
    );
    expect(words.filter(Boolean)).toEqual([
      `${LONG} by the women on the bridge.`,
      'Then he slept.',
      `${LONG}.`,
      'It was late.',
    ]);
  });

  test('the bar at the end of a Hindi sentence', () => {
    const { words } = aloudScan('किताब', joinPages([['वह चला गया | फिर वह आया|']], true));
    expect(words[0]).toBe('वह चला गया। फिर वह आया।');
  });

  test('ten pages make a part, and a short rest goes with the last', () => {
    const pages = Array.from({ length: 34 }, (_, i) => [`This is what is written on the page after ${i}.`]);
    const { parts } = aloudScan('Book', joinPages(pages, true));
    expect(parts.map(({ title, from, to }) => [title, from, to])).toEqual([
      ['Pages 1–10', startOf(1), startOf(11)],
      ['Pages 11–20', startOf(11), startOf(21)],
      ['Pages 21–34', startOf(21), startOf(35)],
    ]);
    expect(aloudScan('Leaflet', joinPages(pages.slice(0, 9), true)).parts.map(part => part.title)).toEqual(['Leaflet']);
  });
});

test('an empty page at the end of a part leads to the next one', () => {
  const pages = Array.from({ length: 30 }, (_, i) => (i === 9 ? ['10'] : [`Page ${i} has this sentence.`]));
  const text = aloudScan('Book', joinPages(pages, true));
  expect(aloudFrom(text, startOf(10))).toEqual({ part: 1, letters: 0 });
  expect(aloudFrom(text, startOf(12))).toEqual({ part: 1, letters: text.words[startOf(11)].length });
});

describe('the text of a whole scan', () => {
  const detail = (itemId: string) =>
    ({ itemId, scans: 'a book', home: { server: 'ia1.example', dir: '/1/items/x' } } as unknown as ItemDetail);
  const lines = ['Cover of the book', 'Not shown to anyone', `${LONG}.`, 'The end of it all.'];
  const whole = lines.map(line => `${line}\n`).join('');
  const leaves = lines.map((line, i) => {
    const from = lines.slice(0, i).reduce((sum, before) => sum + before.length + 1, 0);
    return [from, from + line.length + 1, 0, 0];
  });
  const xml = (line: string) => `<PARAGRAPH><LINE><WORD coords="1">${line}</WORD></LINE></PARAGRAPH>`;

  test('goes with the pages that are shown, though it counts more of them', async () => {
    const readText = jest.fn(async (url: string) => (url.includes('pageindex') ? JSON.stringify(leaves) : whole));
    Object.assign(Device, { readText });
    globalThis.fetch = jest.fn(async (url: string) => {
      const page = Number(/page=(\d+)/.exec(url)![1]);
      return { ok: true, status: 200, text: async () => xml([lines[0], lines[2], lines[3]][page]) };
    }) as never;
    const scans = { pages: [], numbers: [0, 1, 2], leaves: [0, 2, 3], total: 3 };
    const text = await loadScanText(detail('one'), scans);
    expect(text.paragraphs.filter(Boolean)).toEqual([lines[0], lines[2], lines[3]]);
    expect(readText.mock.calls[0][0]).toBe('https://ia1.example/1/items/x/a%20book_hocr_searchtext.txt.gz');
  });

  test('comes from the large file where there is no small one', async () => {
    const readText = jest.fn(async (url: string) => {
      if (!url.endsWith('_djvu.xml')) throw new Error('HTTP 404');
      return `\f\u2029Tom &amp; Jerry\n\f\f\u2029${LONG}\nby the river.\n\u2029The end.\n`;
    });
    Object.assign(Device, { readText });
    const scans = { pages: [], numbers: [0, 1, 2], leaves: [0, 1, 2], total: 3 };
    const text = await loadScanText(detail('two'), scans);
    expect([1, 2, 3].map(page => paragraphsOn(text, page))).toEqual([
      ['Tom & Jerry'],
      [],
      [`${LONG} by the river.`, 'The end.'],
    ]);
  });

  test('begins with the pages around the reader, which stay as they are when the rest comes', async () => {
    globalThis.fetch = jest.fn(async (url: string) => {
      const page = Number(/page=(\d+)/.exec(url)![1]) + 1;
      return { ok: true, status: 200, text: async () => xml(`This was read on page ${page}.`) };
    }) as never;
    const numbers = Array.from({ length: 50 }, (_, i) => i);
    const scans = { pages: [], numbers, leaves: numbers, total: 50 };
    const some = await loadSomePages(detail('three'), scans, 23);
    expect([20, 21, 30, 31].map(page => has(some, page))).toEqual([false, true, true, false]);
    expect(aloudScan('Book', some).parts.map(part => part.title)).toEqual(['Pages 21–30']);
    // Someone near the end of a part soon needs the next one.
    const more = await loadSomePages(detail('three'), scans, 29);
    expect(aloudScan('Book', more).parts.map(part => part.title)).toEqual(['Pages 21–30', 'Pages 31–40']);

    const whole = joinPages(
      numbers.map(i => [`Page ${i + 1} from the other file.`]),
      true,
    );
    const full = fillIn(whole, some);
    expect([20, 21, 31].map(page => paragraphsOn(full, page)[0])).toEqual([
      'Page 20 from the other file.',
      'This was read on page 21.',
      'Page 31 from the other file.',
    ]);
    const { parts } = aloudScan('Book', full);
    expect(parts).toHaveLength(5);
    expect(parts[2]).toEqual(aloudScan('Book', some).parts[0]);
  });

  test('its language is known before its beginning is there', () => {
    const pages = Array.from({ length: 40 }, (_, i) => (i < 20 ? null : ['यह हिंदी में है।']));
    expect(voiceFor('hin', aloudScan('किताब', joinPages(pages, true)).words)).toBe('hi');
  });
});

it("turns the codes in the archive's own PDFs back into letters, and only those", () => {
  expect(
    withoutCodes('You came t&amp;gt;y on stilts, &amp;quot;playing&amp;quot; &amp;#8212; Jack &amp;amp; Jill'),
  ).toBe('You came t>y on stilts, "playing" — Jack & Jill');
  expect(withoutCodes('R&amp;D, AT&T and the code &lt; of a web page')).toBe(
    'R&amp;D, AT&T and the code &lt; of a web page',
  );
});
