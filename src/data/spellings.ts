/** Names and titles that are written in more ways than one. The archive finds only the one that was typed. */
const GROUPS = [
  'dostoevsky dostoyevsky dostoevskii dostoevski dostoievsky dostoyevski dostojevski',
  'tolstoy tolstoi',
  'chekhov tchekhov chekov chekhoff',
  'turgenev turgeniev turgenieff',
  'gorky gorki',
  'nietzsche nietzche',
  'shakespeare shakspeare shakespear',
  'aesop esop',
  'quixote quijote',
  'gita geeta',
  'bhagavad bhagwad bhagvad bhagavat',
  'mahabharata mahabharat mahabharatam',
  'ramayana ramayan ramayanam',
  'upanishad upanishads',
  'purana puran puranas',
  'panchatantra panchtantra',
  'kalidasa kalidas',
  'tulsidas tulasidas',
  'kabir kabeer',
  'premchand premchandra',
  'vivekananda vivekanand',
  'yogananda yoganand',
  'godan godaan',
  'neeti niti',
  'chacha chaacha',
  'chaudhary chaudhari chowdhary choudhary',
].map(group => group.split(' '));

const groupOf = new Map(GROUPS.flatMap(group => group.map(word => [word, group] as const)));

/** With fewer letters than this, it could still become anything. */
const TELLING = 4;

/** The other ways to write a word, or one that has only been begun. None for most. */
export function otherSpellings(word: string, unfinished = false): string[] {
  const written = word.toLowerCase();
  const group =
    groupOf.get(written) ??
    (unfinished && written.length >= TELLING
      ? GROUPS.find(words => words.some(other => other.startsWith(written)))
      : undefined);
  return group?.filter(other => other !== written) ?? [];
}

/** The one that stands for all of them, to compare names by. */
export const oneSpelling = (word: string): string => groupOf.get(word.toLowerCase())?.[0] ?? word;
