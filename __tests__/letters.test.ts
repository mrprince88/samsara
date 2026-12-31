import { inEnglishLetters } from '../src/data/letters';
import { searchQuery } from '../src/data/query';

test('a Hindi word in English letters, the ways people write it', () => {
  const written: Record<string, string[]> = {
    कबीर: ['kabir', 'kabeer'],
    कामायनी: ['kamayani'],
    प्रेमचंद: ['premchand'],
    मानसरोवर: ['mansarovar'],
    चन्द्रकान्ता: ['chandrakanta'],
    चंद्रकांता: ['chandrakanta'],
    रंगभूमि: ['rangbhumi', 'rangbhoomi'],
    सत्य: ['satya'],
    प्रिय: ['priya'],
    गुप्त: ['gupta', 'gupt'],
    सिंह: ['singh'],
    वयं: ['vayam'],
    जयशंकर: ['jayshankar', 'jaishankar'],
    कहानियाँ: ['kahaniyan', 'kahaniya'],
    ज्ञान: ['gyan', 'jnan'],
    फूल: ['phool', 'fool'],
    विवेकानंद: ['vivekanand', 'vivekananda'],
    टैगोर: ['tagore'],
    में: ['mein'],
  };
  for (const [word, ways] of Object.entries(written))
    expect(inEnglishLetters(word)).toEqual(expect.arrayContaining(ways));
  for (const word of ['kabir', '१९४७', '।', 'কবীর', '']) expect(inEnglishLetters(word)).toEqual([]);
});

test('it finds the names that were written by hand for the books of the app', () => {
  const books: { title: string; latin: string }[] = jest.requireActual('../scripts/home/hindiBooks.json');
  const pairs = books.flatMap(({ title, latin }) => {
    const [hindi, english] = [title.split(/[\s-]+/), latin.toLowerCase().split(/[\s-]+/)];
    return hindi.length === english.length ? hindi.map((word, i) => [word, english[i]]) : [];
  });
  const words = pairs.filter(([word]) => /[\u0904-\u0939]/.test(word));
  const found = words.filter(([word, english]) => inEnglishLetters(word).includes(english));
  expect(words.length).toBeGreaterThan(100);
  expect(found.length / words.length).toBeGreaterThan(0.94);
});

test('a search in Hindi letters asks for both, and one in English letters for nothing more', () => {
  const asked = searchQuery('कबीर ग्रंथावली', ['title'], ['texts']);
  expect(asked).toContain('(title:कबीर) (title:ग्रंथावली)) OR');
  expect(asked).toContain('title:(कबीर OR kabir OR');
  // English books about something else that sounds the same stay out.
  expect(asked).toContain('language:(hin OR hindi OR hi) OR (*:* AND NOT language:*)');
  expect(asked.split('(').length).toBe(asked.split(')').length);
  expect(searchQuery('kamayani', ['title'], ['texts'])).toBe('(title:kamayani) AND mediatype:(texts)');
  // Unless it's one of those that people write in several ways.
  expect(searchQuery('kabir', ['title'], ['texts'])).toBe('(title:(kabir OR kabeer)) AND mediatype:(texts)');
  // Six words with every spelling still fit into an address.
  const long = 'प्रेमचंद विवेकानंद चंद्रकांता कहानियाँ मानसरोवर जयशंकर';
  expect(encodeURIComponent(searchQuery(long, [], ['texts'])).length).toBeLessThan(8000);
});
