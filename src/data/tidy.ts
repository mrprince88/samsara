/**
 * The archive's records are typed by libraries, by volunteers and by computers. This turns what they wrote into
 * what a reader expects: "Doyle, Arthur Conan, 1859-1930, author" is Arthur Conan Doyle. Everything here leaves
 * text it has already tidied alone, and anything it doesn't recognise.
 */
import { decodeEntities } from './text';

const SMALL = new Set(
  'a an and as at but by de del der di du e el en et for from ibn in into la le ki ka ke nor o of on or the to ul und van von vs with y'.split(
    ' ',
  ),
);
const capital = (word: string) => word.replace(/\p{L}/u, first => first.toUpperCase());

/** For text all in one case, where nothing is lost by choosing again. */
export function titleCase(text: string): string {
  const words = text.toLowerCase().split(' ');
  return words
    .map((word, i) => {
      const inside = i > 0 && i < words.length - 1 && !/[:.!?–-]$/.test(words[i - 1]);
      return inside && SMALL.has(word)
        ? word
        : word.replace(/(^|[-–—/("'“‘[])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase());
    })
    .join(' ')
    .replace(/([\p{L}\d])'(\p{L})(?!\p{L})/gu, (_, before, letter) => `${before}'${letter.toLowerCase()}`)
    .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Bbc|Dc|Usa|Uk|Tv)\b/g, roman => roman.toUpperCase());
}

/* ---- Names ---- */

const ROLES =
  'author|authors|artist|editor|translator|illustrator|ill|illus|ed|eds|tr|trans|comp|compiler|joint author|former owner|narrator|publisher|creator|contributor|supposed author|attributed name|graf|gr[äa]fin|sir|dame|mrs|baron|baroness|count|countess|earl of [^,]+|duke of [^,]+|viscount|marquis|saint|king of [^,]+|emperor of [^,]+|pseud';
const ROLE = new RegExp(`,\\s*(?:${ROLES})\\.?(?=\\s*(?:,|$))`, 'giu');
/** The years of a life, but not those in the name itself: "Congress of 1765". */
const YEARS =
  /(?<!\bof\s*|\d),?\s*\(?(?:b\. |d\. |ca?\. ?|active |fl\. ?|approximately )*(?:\d{3,4}\??|\d{1,2}(?:st|nd|rd|th) cent(?:ury|\.)?)(?:\s*(?:B\.?C\.?|A\.?D\.?))?(?:\s*[-–]\s*(?:ca?\. ?|approximately )?(?:\d{3,4}\??)?(?:\s*(?:B\.?C\.?|A\.?D\.?))?)?\)?\.?(?=\s*(?:,|;|$))/giu;
/** Catalogues give a noble's family name twice: "Byron, George Gordon Byron, Baron". */
const NOBLE = /,\s*(?:\d+\w+ )?(?:baron|baroness|earl|viscount|viscountess|marquis|duke|duchess|count|countess)\b/i;
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;

/** One name as people say it, or an empty string if it isn't one. */
export function tidyName(raw: string): string {
  let name = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  // "Mary Wollstonecraft] [Shelley" is what's left of a cataloguer's brackets.
  if (/\][^[]*\[/.test(name)) name = name.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
  if (/^(unknown|anonymous author|n\/?a|none|-|\.)\.?$|^(?:https?:|www\.)\S+$/i.test(name)) return '';
  if (/^various( artists| authors)?\.?$/i.test(name)) return 'Various authors';
  const before = name;
  const noble = NOBLE.test(name);
  name = name
    // "1958- author" is missing its comma.
    .replace(/(\d{4}\??-)\s+(?=\p{Ll})/u, '$1, ')
    .replace(/\s*\[(?:from old catalog|pseud\.?|n\.d\.)\]/gi, '')
    .replace(YEARS, '')
    .replace(ROLE, '');
  // "Eliot, T. S. (Thomas Stearns)" spells its initials out in brackets.
  if (/,/.test(name)) name = name.replace(/\s*\([^)]*\)/g, '');
  const catalogued = name !== before;
  name = name.replace(/[\s,;:]+$/, '').replace(/(\p{L}{3,})\.$/u, '$1');

  const parts = name.split(/,\s*/);
  if (parts.length === 2 || (parts.length === 3 && (catalogued || SUFFIX.test(parts[2])))) {
    const [family, given, more = ''] = parts;
    const end = SUFFIX.test(more) ? ` ${more}` : '';
    if (noble && given.endsWith(` ${family}`)) name = given;
    else if (catalogued || isInverted(family, given)) name = `${given} ${family}${end}`;
  }
  // Some fields hold the back of the book: "Robert Greene, author of The 48 Laws of Power, has a degree in…"
  if (name.length > 70) {
    const start = name.split(/[,.;(]/)[0].trim();
    if (start.length <= 40 && start.includes(' ')) name = start;
  }
  // A single word in capitals may be a society's initials, unless it's too long for that.
  if (/\p{Lu}{4}/u.test(name) && name === name.toUpperCase() && /\s|.{7}/.test(name)) name = titleCase(name);
  // "Munshi premchand"
  if (/^\p{Lu}\p{Ll}+(?: \p{Ll}{4,}){1,2}$/u.test(name)) name = titleCase(name);
  if (name === name.toLowerCase() && !/[./]/.test(name)) name = titleCase(name);
  return name;
}

/** "Tully, Mark" and "Le Guin, Ursula K." but not "Marvel Comics, DC Comics" or "Ramakrishna Mission, Delhi". */
function isInverted(family: string, given: string): boolean {
  if (/\d/.test(family + given) || /\s(?:and|&)\s/i.test(given)) return false;
  if (!/^(?:(?:de|du|la|le|van|von|der|den|di|da|al|el|mac|st\.?)[\s-])*[\p{L}'’ʻ-]+$/iu.test(family)) return false;
  // Two short names are more often two people, or a person and a place.
  return (
    /^\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’.-]*){0,2}$/u.test(given) &&
    !/^(?:inc|ltd|llc|co)\.?$/i.test(given) &&
    !given.toLowerCase().includes(family.toLowerCase())
  );
}

/** Everyone in a list, once each. */
/** A library's stamp for who printed or bound it: "R. & R. Clark, Ltd. bkp CU-BANC". */
const BINDER = /\b(?:bkp|prt|bnd) [A-Z]+-[A-Z]+\b/;

export function tidyNames(raw: readonly string[]): string[] {
  const names = raw
    .filter(entry => !BINDER.test(entry))
    .flatMap(entry => entry.split(/\s*;\s*|\s+\/\s+/))
    .flatMap(entry => {
      const people = entry.split(/,\s*/);
      return people.length > 3 && people.every(name => /^\p{Lu}[^\d]{2,40}$/u.test(name)) ? people : [entry];
    })
    .map(tidyName)
    .filter(Boolean);
  const seen = new Set<string>();
  return names.filter(name => {
    const key = name.toLowerCase().replace(/[^\p{L}]/gu, '');
    return !seen.has(key) && seen.add(key);
  });
}

/* ---- Titles ---- */

const FORMAT =
  /\s*[[(]\s*(?:pdf\w*(?: mirror)?|epub|mobi|djvu|e-?book|audio ?book|mp3|full|complete|hq|scan(?:s|ned)?|cd[^\])]*|\d+ ?kbps[^\])]*)\s*[\])]\s*/gi;

/** What an uploader put around the name: "2020 Or Before -Shrimad Valmiki Ramayan", "the handmaids tale full pdf". */
const AROUND = /^(?:19|20)\d\d(?: or before)? -(?=\S)|^oceanof ?pdf\.com\s+|(?<=\S{3}) full (?:pdf|text)$/gi;

/** Whoever scanned it signed the title. */
const ADDRESS = /[\s([-]*(?:https?:\/\/\S+|\bwww\.\S+|\b[\p{L}\d-]{4,}\.(?:com|net|org|blogspot\.\w+)\b)[\s)\]]*/giu;

/** "Three men in a boat" is how libraries write a title, and also how it's done in French, Spanish and German. */
function isEnglishSentence(title: string, english: boolean): boolean {
  const words = title.split(' ').slice(1);
  const said = words.filter(word => /^[\p{L}'’]{3,}/u.test(word) && !SMALL.has(word.toLowerCase()));
  const low = said.filter(word => /^\p{Ll}/u.test(word)).length;
  if (low === 0 || !/^[\x20-\x7e’‘“”–—é]+$/.test(title)) return false;
  if (english) return true;
  return (
    low === said.length &&
    /\s(?:the|of|and|a|to|for|with|my|his|her|from|by)\s/.test(title) &&
    !/\s(?:la|le|el|der|die|das|und|de|du|et|en|il|di|los|las|des|les|y|e|o|van|het|ki|ka|ke|aur)\s/i.test(title)
  );
}

/** Capitals for the words that get them in an English title. Those that are there already stay. */
const raised = (title: string) =>
  title
    .split(' ')
    .map((word, i, all) => {
      const inside = i > 0 && i < all.length - 1 && !/[:.!?–-]$/.test(all[i - 1]);
      return (inside && SMALL.has(word)) || /\w\.\w/.test(word)
        ? word
        : word.replace(/^(["'“‘([]*)(\p{Ll})/u, (_, before, letter) => before + letter.toUpperCase());
    })
    .join(' ');

/** "गोदान - उपन्यास - हिंदी - प्रेमचंद" says what kind of book it is, in what language and by whom. */
const IN_HINDI =
  /^(?:\S+ )?(?:हिंदी|हिन्दी|hindi|उपन्यास|कहानी|कहानियां|कहानियाँ|कहानी संग्रह|नाटक|कविता|कविताएं|कविताएँ)$/i;
const VOLUME = /(?:^|\s)(?:भाग|खंड|खण्ड|part|vol)|^[\d०-९]+$/i;

function hindiName(title: string): string {
  if (!/[\u0900-\u097f]/.test(title)) return title;
  const parts = title.split(/\s+[-–—]\s*|\s*[-–—]\s+/);
  const end = parts.findIndex((part, i) => i > 0 && IN_HINDI.test(part));
  if (end < 0) return title;
  return [...parts.slice(0, end), ...parts.slice(end).filter(part => VOLUME.test(part))].join(' - ');
}

/** `by` is who wrote it, if that's known; a title needn't say so twice. */
export function tidyTitle(raw: string, by: readonly string[] = [], language?: string | null): string {
  let title = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  const start = title;
  title = title
    // What it is stands before what it's called: "MANGA: Berserk".
    .replace(/^(?:\[manga\]|\(manga\)|manga:)\s*/i, '')
    .replace(FORMAT, ' ')
    .replace(AROUND, '')
    // At the front it may be the name itself.
    .replace(ADDRESS, (address, at: number) => (at === 0 ? address : ' '))
    .replace(/\.(?:pdf|epub|mobi|djvu|mp3|txt|docx?)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // A name made for a file has something else where its spaces should be.
  if (
    !/\s/.test(title) &&
    ((title.match(/\p{L}[-_]+(?=\p{L})/gu)?.length ?? 0) >= 3 || (title === title.toLowerCase() && /[-_]/.test(title)))
  ) {
    title = title.replace(/[-_]+/g, ' ').trim();
  }
  title = title
    .replace(/_+/g, ' ')
    // Libraries write "Title : subtitle / by the author ; read by someone".
    .replace(
      /\s+\/\s+(?:by|edited|translated|written|compiled|with|from|\[?by)\b.*?(\s*\((?:part|vol)[^)]*\))?$/i,
      '$1',
    )
    .replace(/\s+([:;,])\s+/g, '$1 ')
    .replace(/([([])\s+/g, '$1')
    .replace(/[:;,] \(/g, ' (')
    .replace(/\s+([)\]])/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/[\s:;,/=-]+$/, '')
    .trim();
  const fromFile = title === title.toLowerCase();
  for (const name of by) {
    // "Palahniuk, Chuck - Fight Club"
    const opening = /^(.{3,50}?)(?: - |: )(.{2,})$/.exec(title);
    if (opening && tidyName(opening[1]).toLowerCase() === name.toLowerCase()) title = opening[2];
    // "Godan By Premchand", when it's by Munshi Premchand
    const signed = /^(.{3,}?),? by (\p{Lu}[\p{L}'’. -]+)$/iu.exec(title);
    if (signed && name.toLowerCase().endsWith(` ${signed[2].toLowerCase()}`)) title = signed[1];
    // "Lekin By Jaun Elia" and "GODAN - HINDI - PREMCHAND", but not "The Works of Edgar Allan Poe".
    for (const joint of [' by ', ' - ', fromFile ? ' ' : '']) {
      const rest = title.slice(0, title.length - joint.length - name.length);
      const said = joint && title.toLowerCase().endsWith(joint + name.toLowerCase());
      if (said && rest.length > 2 && !SMALL.has(rest.split(' ').pop()!.toLowerCase()))
        title = rest.replace(/[\s,:–-]+$/, '');
    }
  }
  title = hindiName(title)
    .replace(/(.{3})\s+-\s+(?:in )?(?:hindi|urdu|english|bengali|marathi|sanskrit|punjabi)$/i, '$1')
    .replace(/(.{3})\s+-\s+(?:a )?novel$/i, '$1');
  const letters = title.replace(/[^\p{L}]/gu, '');
  const shouted =
    title === title.toUpperCase() && title !== title.toLowerCase() && (letters.length > 4 || title.includes(' '));
  const whispered = title === title.toLowerCase() && title !== title.toUpperCase();
  if (shouted || whispered) title = titleCase(title);
  else if (isEnglishSentence(title, /^en/i.test(language ?? ''))) title = raised(title);
  return title || start;
}

const PLACE =
  /, (?:England|Scotland|Ireland|Wales|India|France|Italy|Spain|Germany|Canada|Australia|America|USA?|Texas|California|Virginia|New \w+)$/i;

/** When nobody is named, "The Remains of the Day by Kazuo Ishiguro" says who. */
export function authorInTitle(title: string): { title: string; name: string } | null {
  const match = /^(.{3,}?),? by ((?:\p{Lu}[\p{L}'’.-]*\s?){2,4})$/u.exec(title.trim());
  if (match) return { title: match[1].trim(), name: match[2].trim() };
  // "Palahniuk, Chuck - Fight Club", but not "London, England - A History"
  const opening = /^(\p{Lu}[\p{L}'’-]+, \p{Lu}[\p{L}'’. -]{1,30}) - (.{2,})$/u.exec(title.trim());
  if (!opening || PLACE.test(opening[1]) || /^(?:and|or|&)\b/i.test(opening[2])) return null;
  const name = tidyName(opening[1]);
  return name === opening[1] ? null : { title: opening[2].trim(), name };
}

/* ---- Subjects ---- */

const TONGUES =
  /^(.+), (English|American|French|German|Russian|Indic|Indian|Hindi|Urdu|Sanskrit|Bengali|Irish|Scottish|Italian|Spanish|Greek|Latin|Persian|Arabic|Chinese|Japanese)$/;

/** "Private investigators -- England -- Fiction" is a drawer in a library. Its first word or two is the subject. */
function tidySubject(raw: string): string {
  const [head, second = ''] = decodeEntities(raw)
    .split(/\s*(?:--|—)\s*/)
    .map(part => part.trim());
  let subject = head.replace(/\s*\([^)]*\)/g, '').replace(/[\s,;:]+$|(?<=\p{L}{3})\.$/u, '');
  if (/^history$/i.test(second)) return `History of ${subject}`;
  const tongue = TONGUES.exec(subject);
  if (tongue) subject = `${tongue[2]} ${tongue[1][0].toLowerCase()}${tongue[1].slice(1)}`;
  else if (subject.includes(',')) subject = tidyName(subject);
  if (subject === subject.toUpperCase() && subject.length > 4) subject = titleCase(subject);
  return capital(subject);
}

/** Where India's libraries had their books scanned, which the archive has down as what they are about. */
const SCANNED_AT =
  /^(?:banasthali|iiit(?:[- ].*)?|(?:noida )?c-?dac|allama|rbsc|ministryofculture|generalities|dli top-up)$/i;

export function tidySubjects(raw: readonly string[], by: readonly string[] = [], most = 10): string[] {
  // Who wrote it is said, and can be pressed, elsewhere.
  const seen = new Set(by.map(name => name.toLowerCase()));
  return (
    raw
      .flatMap(entry => entry.split(/[;\n]/))
      // Twenty words with commas between them are twenty subjects.
      .flatMap(entry => (entry.length > 60 && !entry.includes('--') ? entry.split(',') : [entry]))
      .map(tidySubject)
      .filter(subject => {
        const key = subject.toLowerCase();
        const plain =
          subject.length <= 50 &&
          !/^(?:librivox|audio[- ]?books?|e-?books?|books?|texts?|mp3)$/i.test(subject) &&
          !SCANNED_AT.test(subject) &&
          !/https?:|www\.|^\W*\d*\W*$/.test(subject) &&
          !/^[\x20-\x7e]{1,2}$/.test(subject);
        return plain && !seen.has(key) && seen.add(key);
      })
      .slice(0, most)
  );
}

/* ---- Descriptions ---- */

/** What a librarian measures: "xii, 397 pages, [3] leaves of plates : 23 cm". */
const MEASURED =
  /^\s*(?:cover-title,?\s*)?(?=[ivxlc\d[(])(?:[ivxlc]+\b|[\d[\](),]|\s|v\.|p\.|unnumbered|unpaged)*(?:pp?\.|pages?\b|leaves\b|v\.|volumes?\b)(?:[\s\d[\](),:;.&+x-]|(?:\b|(?<=\d))(?:leaf|leaves|plates?|of|ill|illus|illustrations?|illustrated|colou?r|col|maps?|ports?|portraits?|unnumbered|fold|folded|facsims?|front|frontispiece|music|cm|mm|pages?|pp?|v|chiefly|incl|tables?|diagrs?)\b)*(?:$|(?<=cm\.?\s*))/i;
const NOTES = [
  /^includes (?:bibliograph|index|indexes)[^\n]{0,60}$/i,
  /^(?:half|cover|spine|added|caption|running|at head of)[- ]title\b[^\n]{0,80}$/i,
  /^(?:title from|print version|reprint|reprinted|description based|"?entered according to act|electronic reproduction|digitized|bibliography|translation of:)\b[^\n]{0,140}$/i,
  /^(?:illustrated|ill\.?|index|notes?|fiction|english|text in [a-z]+)\.?$/i,
  /^publisher['’]s? advertise?ments?\b[^\n]{0,80}$/i,
  /^[\d\s[\].,p-]+$/i,
  // LibriVox ends every description with where else to find it.
  /^for (?:further|more) (?:information|free audio)[^\n]*$/i,
  /^(?:download )?m4b\b[^\n]*$/i,
  /^visit (?:the |our )?(?:librivox|website)[^\n]*$/i,
  /^to volunteer[^\n]*$/i,
  /^originally published:?\s*\[?c?\d{4}\]?\.?$/i,
  /^book source: digital library of india\b[^\n]*$/i,
  /^this (?:public document was automatically mirrored|material has been provided by)\b[^\n]*$/i,
  /^(?:library['’]s copy|copy \d|the university of [\w ]+ library)\b[^\n]{0,120}$/i,
];

export function tidyDescription(raw: string, title = ''): string {
  const lines = raw
    .replace(/\bdc\.[a-z]+(\.[a-z-]+)*:[^\n]*?(?=\s*\bdc\.[a-z]|\n|$)/gi, '')
    .split('\n')
    .map(line => {
      let text = line.trim();
      const measured = MEASURED.exec(text)?.[0];
      if (measured && /\d|[ivxlc]{2}/i.test(measured)) text = text.slice(measured.length);
      if (NOTES.some(note => note.test(text))) return '';
      if (text.length > 12 && text === text.toUpperCase() && text !== text.toLowerCase()) text = calmed(text);
      return contents(text);
    });
  const said = new Set<string>();
  const text = lines
    // Some are pasted in twice.
    .filter(line => line.length < 20 || (!said.has(line) && said.add(line)))
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  // The title again tells nobody anything.
  return plain(text) === plain(title) || plain(text).length < 4 ? '' : text;
}

/** "A scandal in Bohemia -- The Red-Headed League -- …" is a list of what's in the book. */
function contents(text: string): string {
  const [, intro = '', list = text] = /^(.*?)\bcontents:\s*(.+)$/i.exec(text) ?? [];
  const parts = list.split(/\s+(?:--|—)\s*/).filter(Boolean);
  if (parts.length < 4 || parts.some(part => part.length > 160)) return text;
  const lines = parts.map(
    part => `• ${part.replace(/^v(?:ol)?\. ?(\d+)[.:]?\s*/i, 'Volume $1: ').replace(/[.\s]+$/, '')}`,
  );
  return [intro.trim(), 'Contents', ...lines].filter(Boolean).join('\n');
}

const calmed = (text: string) =>
  /[.!?]\s/.test(text)
    ? text.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase())
    : titleCase(text);

/** The first year in a date, if it's when the book came out and not when somebody uploaded it. */
export function yearOf(date: string | undefined, published: boolean): string | null {
  const year = /^\[?c?(\d{4})\b/.exec(date?.trim() ?? '')?.[1];
  if (!year || Number(year) < 1000 || Number(year) > new Date().getFullYear()) return null;
  return published || /^\[?c?\d{4}\]?(?:-01-01.*)?$/.test(date!.trim()) ? year : null;
}

/** "New York ; Chichester : Columbia University Press" is Columbia University Press. */
export function tidyPublisher(raw: string | undefined): string | null {
  const name = decodeEntities(raw ?? '')
    .split(/\s*:\s*/)
    .pop()!
    .replace(/^\[+|\]+$/g, '')
    // "New York, etc. Harper & brothers"
    .replace(/^[^.]{0,40}\betc\.[\],\s]*(?=\p{L})/iu, '')
    .replace(/\b(?:brothers|company|sons|press|books|bros|house|publishers|university)\b/g, capital)
    .replace(/[\s,;]+$/, '')
    .trim();
  return name && !/^s\.?\s?n\.?$/i.test(name) && name.length < 70 ? name : null;
}
