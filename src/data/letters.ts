/**
 * Hindi words in English letters, the ways people write them: कबीर is "kabir" and "kabeer". Most Hindi books on archive.org
 * have their titles in English letters, and aren't found by whoever types in Hindi ones.
 */

const CONSONANTS: Record<string, string> = {
  ...{ क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th' },
  ...{ ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh' },
  ...{ म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h' },
};
/** Those with a dot under them. */
const DOTTED: Record<string, string> = { क: 'q', ख: 'kh', ग: 'g', ज: 'z', फ: 'f', ड: 'd', ढ: 'dh' };
/** Long vowels are capitals here, as those are what people don't agree on. */
const VOWELS: Record<string, string> = {
  ...{ अ: 'a', आ: 'A', इ: 'i', ई: 'I', उ: 'u', ऊ: 'U', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' },
};
/** The same vowels as they're written on a consonant. */
const SIGNS: Record<string, string> = {
  ...{ '\u093e': 'A', '\u093f': 'i', '\u0940': 'I', '\u0941': 'u', '\u0942': 'U', '\u0943': 'ri', '\u0945': 'e' },
  ...{ '\u0947': 'e', '\u0948': 'ai', '\u0949': 'o', '\u094b': 'o', '\u094c': 'au', '\u094d': '' },
};
const NUKTA = '\u093c';
const NASAL = /[\u0901\u0902]/;
const LIPS = /[पफबभम]/;
/** The "a" that every consonant has unless it says otherwise. It's often not spoken, and then not written either. */
const SILENT = '-';

/** Names from elsewhere, which are written as they are there. */
const FOREIGN: Record<string, string> = {
  ...{ टैगोर: 'tagore', रवींद्रनाथ: 'rabindranath', रवीन्द्रनाथ: 'rabindranath', शेक्सपियर: 'shakespeare' },
  ...{ शेक्सपीयर: 'shakespeare', टॉलस्टॉय: 'tolstoy', टालस्टाय: 'tolstoy', तोलस्तोय: 'tolstoy', गोर्की: 'gorky' },
};

interface Sound {
  consonant: string;
  /** Empty for a consonant that leans on the next. */
  vowel: string;
  nasal?: boolean;
}

function soundsOf(word: string): Sound[] {
  const letters = [...word.normalize('NFD')];
  const sounds: Sound[] = [];
  for (let i = 0; i < letters.length; i++) {
    const letter = letters[i];
    if (NASAL.test(letter)) {
      const next = letters[i + 1] ?? '';
      const isLast = next === '' && sounds[sounds.length - 1]?.vowel === SILENT;
      // सिंह is "singh", and वयं is "vayam".
      sounds.push({ consonant: next === 'ह' ? 'ng' : isLast || LIPS.test(next) ? 'm' : 'n', vowel: '', nasal: true });
    } else if (CONSONANTS[letter]) {
      const dotted = letters[i + 1] === NUKTA;
      if (dotted) i++;
      const sign = SIGNS[letters[i + 1]];
      if (sign !== undefined) i++;
      sounds.push({ consonant: (dotted && DOTTED[letter]) || CONSONANTS[letter], vowel: sign ?? SILENT });
    } else if (VOWELS[letter]) sounds.push({ consonant: '', vowel: VOWELS[letter] });
  }
  return sounds;
}

/** Which "a" goes first when there's more than one that could: "premchand" is the same both ways, "mansarovar" isn't. */
type Order = 'last' | 'first' | 'none';

/** With the "a" left out between two syllables that can do without it: "premchand", but "chandrakanta". */
function spell(sounds: readonly Sound[], order: Order, ending: boolean): string {
  const end = sounds.length - 1;
  const vowels = sounds.map(({ vowel }) => vowel);
  if (end > 0 && vowels[end] === SILENT && !ending) vowels[end] = '';
  const middle = order === 'none' ? [] : sounds.map((_, i) => i).slice(1, -1);
  if (order === 'last') middle.reverse();
  for (const i of middle) {
    const open = vowels[i - 1] !== '' || (sounds[i - 1].nasal && i > 1);
    if (vowels[i] === SILENT && open && vowels[i + 1] && sounds[i + 1].consonant) vowels[i] = '';
  }
  return sounds.map(({ consonant }, i) => consonant + vowels[i].replace(SILENT, 'a')).join('');
}

const PLAIN: Record<string, string> = { A: 'a', I: 'i', U: 'u' };
const DOUBLED: Record<string, string> = { A: 'a', I: 'ee', U: 'oo' };
const LONG: Record<string, string> = { A: 'aa', I: 'ee', U: 'oo' };
const withVowels = (word: string, how: Record<string, string>) => word.replace(/[AIU]/g, long => how[long]);

/** Other habits: what's written another way, and how. */
const HABITS: [RegExp, string][] = [
  [/v/g, 'w'],
  [/ph/g, 'f'],
  [/chh/g, 'ch'],
  [/jn/g, 'gy'],
  [/ay(?=[^aeiouyAIU])/g, 'ai'],
  [/en$/, 'ein'],
];

/** Enough for every habit, and few enough for the archive to answer as quickly as before. */
const MOST = 16;

/** How a Hindi word may be written in English letters, the likeliest first. Nothing for a word in other letters. */
export function inEnglishLetters(word: string): string[] {
  if (!/^[\u0900-\u097f]+$/.test(word) || !/[\u0904-\u0939]/.test(word)) return [];
  const sounds = soundsOf(word);
  const end = sounds.length - 1;
  // "satya" and "priya" keep the last one, "gupta" does or doesn't, and "kabir" never does.
  const mayEnd = end > 0 && (sounds[end - 1].vowel === '' || sounds[end].consonant === 'y');
  const spelled = (mayEnd ? [true, false] : [false]).flatMap(ending =>
    (['last', 'first', 'none'] as const).map(order => spell(sounds, order, ending)),
  );
  // "kahaniyan" is as often "kahaniya".
  if (sounds[end]?.nasal && sounds[end - 1]?.vowel !== SILENT) spelled.push(...spelled.map(each => each.slice(0, -1)));
  const ways = [PLAIN, DOUBLED, LONG].flatMap(how =>
    // The last vowel is short in writing, however it's spoken: "kahani", "devi".
    [...new Set(spelled)].map(each =>
      withVowels(how === PLAIN || each.length < 4 ? each : each.replace(/[AIU]$/, long => PLAIN[long]), how),
    ),
  );
  const others = HABITS.flatMap(([usual, other]) => ways.map(way => way.replace(usual, other)));
  const known = FOREIGN[word.normalize('NFC')];
  return [...new Set([...(known ? [known] : []), ...ways, ...others])].filter(way => way.length > 1).slice(0, MOST);
}
