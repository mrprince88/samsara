/**
 * Series that anyone may come across in a bookshop. New manga joins the comics by itself only if it's one of these, as an
 * upload seldom says that it's explicit. Those the app chose itself are in comics.json, and needn't be here.
 */
const NAMES = [
  ...['20th Century Boys', 'Ajin', 'Akagi', 'Ao Haru Ride', 'Ao no Exorcist', 'Appleseed', 'Arakawa Under the Bridge'],
  ...['Azumanga Daioh', 'Bakuman', 'Barakamon', 'Billy Bat', 'Biomega', 'Black Clover', 'Black Jack'],
  ...[
    'Blade of the Immortal',
    'Bleach',
    'Blue Exorcist',
    'Blue Giant',
    'Blue Lock',
    'Blue Period',
    'Boku no Hero Academia',
  ],
  ...[
    'Boruto',
    'Bungo Stray Dogs',
    'Bungou Stray Dogs',
    'Captain Harlock',
    'Captain Tsubasa',
    'Case Closed',
    'Chainsaw Man',
  ],
  ...[
    'Chihayafuru',
    'Children of the Sea',
    'Claymore',
    'Cowboy Bebop',
    'Cross Game',
    'Cyborg 009',
    'D Gray-man',
    'D.Gray-man',
  ],
  ...[
    'Demon Slayer',
    'Detective Conan',
    'Doraemon',
    'Dr. Stone',
    'Dr Stone',
    'Dragon Ball',
    'Dragon Quest',
    'Drifters',
  ],
  ...['Erased', 'Eyeshield 21', 'Fire Force', 'Fist of the North Star', 'Frieren', 'Galaxy Express 999', 'Gintama'],
  ...['Golden Kamuy', 'Gyo', 'Haikyu', 'Hajime no Ippo', 'Hellsing', 'Hetalia', 'Hikaru no Go', 'Hokuto no Ken'],
  ...['Houseki no Kuni', 'Inuyasha', 'Inu Yasha', 'Inuyashiki', 'JoJo', 'Jujutsu Kaisen', 'Kaiju No. 8', 'Kaiju No 8'],
  ...[
    'Kimetsu no Yaiba',
    'Kimi ni Todoke',
    'Kingdom Hearts',
    'Kino’s Journey',
    'Kirby',
    'Knights of Sidonia',
    'Komi Can’t',
  ],
  ...['Kuroko', 'Land of the Lustrous', 'Laid-Back Camp', 'Legend of Zelda', 'The Legend of Zelda', 'Magi'],
  ...['March Comes in Like a Lion', 'Mashle', 'Master Keaton', 'Message to Adolf', 'Mobile Suit Gundam'],
  ...[
    'My Hero Academia',
    'Naruto',
    'Natsume',
    'Nichijou',
    'Nodame Cantabile',
    'Noragami',
    'One Piece',
    'One Punch Man',
  ],
  ...['One-Punch Man', 'Orange', 'Osamu Tezuka', 'Pandora Hearts', 'Patlabor', 'Phoenix', 'Planetes'],
  ...['Pokemon', 'Pokémon', 'Pocket Monster', 'Promised Neverland', 'The Promised Neverland', 'Remina'],
  ...['Rurouni Kenshin', 'Sakamoto Days', 'Shimeji Simulation', 'Shuna’s Journey', 'Silver Spoon', 'Skip and Loafer'],
  ...['Skip Beat', 'Slam Dunk', 'Solanin', 'Solo Leveling', 'Sonic', 'Soul Eater', 'Space Brothers', 'Splatoon'],
  ...['Spy x Family', 'Super Mario', 'Tekkonkinkreet', 'The Apothecary Diaries', 'Apothecary Diaries', 'The Boxer'],
  ...['To Your Eternity', 'Tokyo Revengers', 'Tomie', 'Toriko', 'Tower of God', 'Trigun', 'Uchuu Kyoudai', 'Vagabond'],
  ...['Vinland Saga', 'Wind Breaker', 'World Trigger', 'Yu-Gi-Oh', 'Zatch Bell'],
];

const spelled = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[’']/g, "[’']?");
const KNOWN = new RegExp(`^(?:${NAMES.map(spelled).join('|')})(?![\\p{L}\\p{N}])`, 'iu');

/** By somebody else, about the series, or in another language. */
const NOT_ITSELF =
  /doujin|\bdjs?\b|\bxxx\b|\bfan[ -]?(?:fic|made|art|comic|book)|\bzine\b|wattpad|novel|art ?book|artworks|guide|\braws?\b|spanish|espa[nñ]ol|fran[cç]ais|italian|deutsch|portugu/i;

/** Whether an upload is one of these series, going by its title. */
export const isKnownManga = (title: string) => KNOWN.test(title) && !NOT_ITSELF.test(title);
