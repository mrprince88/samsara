/**
 * What isn't among the comics the archive adds to the app's own: explicit ones, and manga, as explicit manga seldom says what
 * it is. What there is of manga was chosen by hand. The underground comics of the seventies nearly all call themselves "comix".
 *
 * The archive looks for these words in what an upload is about. It takes no question long enough to ask for the titles as
 * well, or for what has been found by looking, so the phone goes through those itself.
 */
export const EXPLICIT = [
  ...[
    'adult',
    'adults',
    'erotic',
    'erotica',
    'hentai',
    'porn',
    'porno',
    'pornographic',
    'sex',
    'sexy',
    'sexual',
    'nsfw',
  ],
  ...['futanari', 'ecchi', 'lolicon', 'shotacon', 'xxx', 'nude', 'nudes', 'savita', 'savitahd', 'velamma', 'kirtu'],
  ...['milf', 'bdsm', 'fetish', 'bondage', 'smut', 'incest', 'orgy', 'pervert', 'cuties', 'playboy', 'pinup', 'pin up'],
  ...['yaoi', 'yuri', 'mpreg', 'yiff', 'vore', 'comix', 'underground', 'uncensored', 'heavy metal'],
];

/** What manga and its like go by. */
export const MANGA = ['manga', 'mangas', 'doujinshi', 'manhwa', 'webtoon'];

/** The same, in what an upload says of itself. Other words are too common there. */
export const SAID = ['porn', 'pornographic', 'hentai', 'sexually explicit', 'explicit sexual', 'adults only', 'comix'];

const IN_TITLE = new RegExp(
  `(?<![a-z])(?:${[...EXPLICIT, ...MANGA].join('|').replaceAll(' ', '[ -]?')})(?![a-z])`,
  'i',
);

/** Explicit without saying so, or no comics at all, or nothing that opens. */
const THESE = new Set([
  ...['gay-comix-25-1st-edition-1998-sir-real', 'middle-class-fantasies-1-1973', '918comicscollection1'],
  ...[
    'NightOfTheWere-EdCOLLECTION',
    'the-art-of-vampirella',
    'lady-death-the-reckoning-1-3-1994-1995',
    'sinner_202303',
  ],
  ...['The_Pervert', 'ShesTheRansom', 'ForeskinMan_201811', 'MidnightSecretaryV01-07_201901', 'rockettoinsanity'],
  ...['seabeachlineincident', '920London', 'richard-corben-library', 'CreepyStories', 'pasolini-ebooks-english'],
  ...['harry-harrison', 'david-niven', 'man-from-uncle', 'man-from-uncle-magazine-stories', 'pokemonccg', 'babylon-5'],
  ...['the-stars-my-destination', 'planet-of-the-apes-paperbacks-movies', 'i-have-no-mouth-and-i-must-scream_'],
  ...['FigureDrawingForAllItSWorth_201803', 'andrewloomiscreative.illustration', 'andrewloomisfunwithapencil1'],
  ...['marveluniversetradingcards', 'marsattackscardsettopps1994', 'berniewrightsoncardset1993maxzeus'],
  ...[
    'borisseriesi1991maxzeus',
    'EBEYYi1',
    'LovecraftNecro',
    'perry-rhodan',
    'how-technology-works',
    'retro-reading-time',
  ],
  ...['manobodh-samartha-ramdas-manache-shlok-as-comics', '139085831eleternautaparte01pdf', 'se7en_20210224'],
  ...[
    'asuras-wrath-official-complete-works',
    'winnie-the-pooh_202201',
    'the-house-at-pooh-corner',
    'metropolis_201611',
  ],
  ...['star-wars-roleplaying-game-core-rulebook-saga-edition', 'martin-caidin-cyborg', 'gerry-andersons-space-1999'],
  ...['e-e-doc-smith-lensman', 'battlestar-galactica-richard-hatch', 're_search_vol_1_2_all', 'jennings_202205'],
  ...['leonard-maltin-selected-short-subjects', 'dc-adventures-hero-handbook', '194000-english-words-list-compilation'],
  ...['a-bunch-of-tabletop-rpg-stuff', 'random-house-godzilla-books', '08ArtemisFowlTheLastGuardianEoinColfer'],
  ...[
    'find-your-fate-indiana-jones',
    'Superman_Victory_by_Computer_1981_DC_Comics_Radio_Shack_US',
    'blakes-7-collection',
  ],
  ...['doctordolittle_201910', '5-sff-novels-too-good-to-forget', 'RetroGameColoringBooks', 'VirtualBoy_201903'],
  ...['batman-year-one-frank-miller-script', 'cadillacs-and-dinosaurs_RPG', 'biggles-01-the-camels-are-coming'],
  ...['biggles-09-biggles-in-france', '04-meade-eustace-a-master-of-mysteries-1897', 'invader-zim-show-bible'],
]);

export const isLeftOut = ({ itemId, title }: { itemId: string; title: string }) =>
  IN_TITLE.test(title) || THESE.has(itemId);
