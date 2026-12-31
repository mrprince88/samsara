import { drawnCover, JACKETS, type Motif } from './jackets';

/** In the order they're shown in. The list of articles has these eight and no others. */
export const SUBJECTS = [
  'Philosophy',
  'Science',
  'Technology',
  'History',
  'Culture',
  'Psychology',
  'Society',
  'Politics',
] as const;

export type Subject = (typeof SUBJECTS)[number];

export const isSubject = (name: string | null | undefined): name is Subject =>
  (SUBJECTS as readonly (string | null | undefined)[]).includes(name);

/** Which of the drawn covers' colours each one has. An article's page is lit as the page of such a book would be. */
const COLOURS: Record<Subject, [jacket: number, motif: Motif]> = {
  Philosophy: [5, 'rings'],
  Science: [3, 'sun'],
  Technology: [8, 'steps'],
  History: [6, 'hills'],
  Culture: [4, 'arch'],
  Psychology: [1, 'planet'],
  Society: [2, 'waves'],
  Politics: [0, 'moon'],
};

export interface SubjectLook {
  /** What a card is made of, and what's written on it. */
  ground: string;
  ink: string;
  /** Its sign on a dark page, and on a light one or on its own card. */
  tint: string;
  /** Goes wherever a cover does, for the colours of a page. */
  cover: string;
}

const lookOf = (subject: Subject): SubjectLook => {
  const [colours, motif] = COLOURS[subject];
  const { ground, ink, shape } = JACKETS[colours];
  return { ground, ink, tint: shape, cover: drawnCover(colours, motif, subject) };
};

const LOOKS = Object.fromEntries(SUBJECTS.map(subject => [subject, lookOf(subject)])) as Record<Subject, SubjectLook>;

/** Straw on a dark page is the colour of its cards. */
export const signColor = (subject: Subject, dark: boolean) =>
  subject === 'History' && dark ? LOOKS.History.ground : LOOKS[subject].tint;

export const subjectLook = (subject: Subject): SubjectLook => LOOKS[subject];
