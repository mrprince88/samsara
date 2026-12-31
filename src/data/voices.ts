/** A voice as the phone tells of it. All it has for a name is a code, such as "en-au-x-aua-local". */
export interface Voice {
  name: string;
  /** Where it's from: "US", and "United States". */
  region: string;
  place: string;
  /** It's on the phone already. */
  here: boolean;
}

export interface NamedVoice extends Voice {
  title: string;
}

/** Voices from one place. */
export interface Accent {
  region: string;
  title: string;
  voices: NamedVoice[];
}

/** What people call the ways to speak English. */
const ENGLISH: Record<string, string> = {
  AU: 'Australian',
  CA: 'Canadian',
  GB: 'British',
  IE: 'Irish',
  IN: 'Indian',
  NG: 'Nigerian',
  NZ: 'New Zealand',
  US: 'American',
  ZA: 'South African',
};

/** Phones don't say whether a voice sounds like a man or a woman, so these are names for anyone. */
const NAMES: Record<string, string> = {
  AU: 'Billie Darcy Lane Jamie Taylor Reese Banks Indy',
  GB: 'Robin Ellis Frankie Sidney Charlie Kit Ashley Rory',
  IN: 'Kiran Noor Suman Shashi Arya Sonam Navjot Chandra',
  NG: 'Ayo Temi Tobi Dayo',
  US: 'Avery Riley Jordan Quinn Morgan Rowan Casey Blake Harper Emerson',
};
const OTHERS = 'Alex Sasha Noa Remy Nico Jules Kim Andrea Sam Luca Mika Dominique'.split(' ');

function titleOf(region: string, index: number): string {
  const names = NAMES[region]?.split(' ') ?? [];
  const all = [...names, ...OTHERS];
  const round = Math.floor(index / all.length);
  return round > 0 ? `${all[index % all.length]} ${round + 1}` : all[index];
}

/** The voices of a language by where they're from, those with the most on the phone first. */
export function accentsOf(voices: readonly Voice[], language: string): Accent[] {
  const groups = new Map<string, Voice[]>();
  for (const voice of voices) groups.set(voice.region, [...(groups.get(voice.region) ?? []), voice]);
  const have = ([, group]: [string, Voice[]]) => group.filter(voice => voice.here).length;
  return [...groups]
    .sort((a, b) => have(b) - have(a) || b[1].length - a[1].length)
    .map(([region, group]) => ({
      region,
      title: (language === 'en' && ENGLISH[region]) || group[0].place,
      voices: [...group]
        .sort((a, b) => (a.name < b.name ? -1 : 1))
        .map((voice, i) => ({ ...voice, title: titleOf(region, i) })),
    }));
}
