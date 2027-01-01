import { nameBook } from '../src/data/mappers';
import { mapPageText } from '../src/data/scans';
import { formatLength } from '../src/data/text';
import {
  authorInTitle,
  tidyDescription,
  tidyName,
  tidyNames,
  tidyPublisher,
  tidySubjects,
  tidyTitle,
  yearOf,
} from '../src/data/tidy';

/** All of these are real entries from archive.org. */
describe('names', () => {
  test.each([
    ['Doyle, Arthur Conan, 1859-1930, author', 'Arthur Conan Doyle'],
    ['Doyle, Arthur Conan, Sir, 1859-1930', 'Arthur Conan Doyle'],
    ['Eliot, T. S. (Thomas Stearns), 1888-1965', 'T. S. Eliot'],
    ['Tolstoy, Leo, graf, 1828-1910', 'Leo Tolstoy'],
    ['Orczy, Emmuska Orczy, Baroness, 1865-1947', 'Emmuska Orczy'],
    ['Tennyson, Alfred Tennyson, Baron, 1809-1892', 'Alfred Tennyson'],
    ['Abbott, Edwin Abbott, 1838-1926', 'Edwin Abbott Abbott'],
    ['Priestley, Chris, 1958- author, illustrator', 'Chris Priestley'],
    ['Priestley, Chris, 1958- author', 'Chris Priestley'],
    ['Thompson, Orloff H. [from old catalog]', 'Orloff H. Thompson'],
    ['Crane, Thomas, b. 1843?', 'Thomas Crane'],
    ['De La Fosse, Claude Fraser, 1868-', 'Claude Fraser De La Fosse'],
    ['King, Martin Luther, Jr., 1929-1968', 'Martin Luther King Jr.'],
    ['Tolstoy,Leo.', 'Leo Tolstoy'],
    ['Tully, Mark', 'Mark Tully'],
    ['GEORGE ORWELL', 'George Orwell'],
    ['Various', 'Various authors'],
    ['Unknown', ''],
    ['Stamp Act Congress of 1765', 'Stamp Act Congress of 1765'],
  ])('%s', (raw, said) => expect(tidyName(raw)).toBe(said));

  test('two people or a place stay as they are', () => {
    for (const name of [
      'Marvel Comics, DC Comics',
      'Ramakrishna Mission, Delhi',
      'T Dobbs, K Cogert',
      'J.R.R. Tolkien',
      'गुलज़ार',
    ]) {
      expect(tidyName(name)).toBe(name);
    }
  });
  test('several in one field are taken apart, and nobody is named twice', () => {
    expect(tidyNames(['Alexander Hamilton; John Jay', 'Jay, John, 1745-1829'])).toEqual([
      'Alexander Hamilton',
      'John Jay',
    ]);
  });
});

describe('titles', () => {
  const by = (title: string, ...names: string[]) => tidyTitle(title, names);
  test('lose what a library or a computer added', () => {
    expect(by("Joothan : an untouchable's life")).toBe("Joothan: an untouchable's life");
    expect(by('Bury My Heart at Wounded Knee / by Dee Alexander Brown ; read by M. Shunatona (Part 7 of 32)')).toBe(
      'Bury My Heart at Wounded Knee (Part 7 of 32)',
    );
    expect(by('Catching Fire [How Cooking Made Us Human].pdf (PDFy mirror)')).toBe(
      'Catching Fire [How Cooking Made Us Human]',
    );
    expect(by('the-art-of-seduction-robert-greene', 'Robert Greene')).toBe('The Art of Seduction');
    expect(by('DHAN YATRA - HINDI - MUSHTAQ AHMED YUSUFI', 'Mushtaq Ahmed Yusufi')).toBe('Dhan Yatra');
    expect(by('Short Stories by Franz Kafka', 'Franz Kafka')).toBe('Short Stories');
    expect(by('NINETEEN EIGHTY FOUR - NOVEL - GEORGE ORWELL', 'GEORGE ORWELL')).toBe('Nineteen Eighty Four');
    expect(by('WAR AND PEACE')).toBe('War and Peace');
  });
  test('are left alone when nothing is wrong with them', () => {
    for (const title of [
      'The Works of Edgar Allan Poe',
      'IBM and Me',
      '1984',
      'Catch-22',
      'Jean-Jacques',
      'دیوان غالب',
      'Emma',
      'Ulysses',
    ]) {
      expect(by(title, 'Edgar Allan Poe')).toBe(title);
    }
  });
  test('name the author when nothing else does', () => {
    expect(nameBook('The Remains of the Day by Kazuo Ishiguro', [])).toEqual({
      title: 'The Remains of the Day',
      creators: ['Kazuo Ishiguro'],
    });
    expect(nameBook('Stopping by woods', [])).toEqual({ title: 'Stopping by Woods', creators: [] });
  });
});

test('subjects are words a reader would look for', () => {
  expect(
    tidySubjects([
      'Private investigators -- England -- Fiction',
      'Private investigators',
      'Detective and mystery stories, English',
      'Watson, John H. (Fictitious character) -- Fiction',
      'India -- History',
      'librivox; audiobooks;poetry',
      'ML',
      '1917',
    ]),
  ).toEqual([
    'Private investigators',
    'English detective and mystery stories',
    'John H. Watson',
    'History of India',
    'Poetry',
  ]);
});

test('titles lose web addresses, a second author and library capitals', () => {
  for (const [raw, by, wanted] of [
    ['Doga Ka Curfew Www.nagrajcomics.com', [], 'Doga Ka Curfew'],
    ['Gunahon ka Devta (hindustanbooks.com)', [], 'Gunahon ka Devta'],
    ['Palahniuk, Chuck - Fight Club', ['Chuck Palahniuk'], 'Fight Club'],
    ['Three men in a boat: (to say nothing of the dog)', [], 'Three Men in a Boat (To Say Nothing of the Dog)'],
    ['A tale of two cities', [], 'A Tale of Two Cities'],
    ['2020 Or Before -Shrimad Valmiki Ramayan', [], 'Shrimad Valmiki Ramayan'],
    ['1984 - A Novel of the Future', [], '1984 - A Novel of the Future'],
    ['the handmaids tale full pdf', [], 'The Handmaids Tale'],
    ['The Crucible Full Text', [], 'The Crucible'],
    ['Godan By Premchand', ['Munshi Premchand'], 'Godan'],
    ['The history of France and Spain', [], 'The history of France and Spain'],
    ['Le tour du monde en quatre-vingts jours', [], 'Le tour du monde en quatre-vingts jours'],
    ['Cien años de soledad', [], 'Cien años de soledad'],
    ['A la recherche du temps perdu', [], 'A la recherche du temps perdu'],
    ['Mr. St. John: A Life', [], 'Mr. St. John: A Life'],
  ] as const) {
    expect(tidyTitle(raw, by)).toBe(wanted);
    expect(tidyTitle(wanted, by)).toBe(wanted);
  }
  expect(tidyTitle('Great expectations', [], 'eng')).toBe('Great Expectations');
  expect(tidyTitle('The history of France and Spain', [], 'English')).toBe('The History of France and Spain');
  expect(tidyTitle('A McDonald family in London', [], 'eng')).toBe('A McDonald Family in London');
  expect(tidyTitle('Cien años de soledad', [], 'spa')).toBe('Cien años de soledad');
  expect(tidyNames(['PREMCHAND', 'Munshi premchand', 'www.freepdfpost.blogspot.com', 'UNESCO', 'eGangotri'])).toEqual([
    'Premchand',
    'Munshi Premchand',
    'UNESCO',
    'eGangotri',
  ]);
  expect(authorInTitle('Palahniuk, Chuck - Fight Club')).toEqual({ title: 'Fight Club', name: 'Chuck Palahniuk' });
  expect(authorInTitle('London, England - A History')).toBeNull();
  expect(authorInTitle('Love, Death - And Robots')).toBeNull();
});

test('what says nothing is left out', () => {
  expect(tidyNames(['Sun-tzu, 6th cent. B.C.', 'Homer, 8th century B.C.'])).toEqual(['Sun-tzu', 'Homer']);
  expect(tidyPublisher('New York, etc. Harper & brothers')).toBe('Harper & Brothers');
  expect(tidyPublisher('New York : Harper & Brothers')).toBe('Harper & Brothers');
  expect(tidyDescription('At head of title: Special edition, limited to 50,000 copies')).toBe('');
  expect(tidySubjects(['Sun Tzu', 'War', 'Librivox', 'audiobook'], ['Sun Tzu'])).toEqual(['War']);
});

describe('descriptions', () => {
  test('that only measure the book say nothing', () => {
    for (const text of [
      'ix, 397 p., [3] leaves of plates :',
      'cover-title, 24 p. 21 cm',
      '246p. 20cm',
      '26',
      'Includes index',
      'xx, 267 p. : 21 cm',
    ]) {
      expect(tidyDescription(text)).toBe('');
    }
    expect(tidyDescription('NINETEEN EIGHTY FOUR', 'Nineteen Eighty Four')).toBe('');
  });
  test('keep what they say about it', () => {
    expect(tidyDescription('83 pages ; 22 cm\n\nA letter to his father.')).toBe('A letter to his father.');
    expect(tidyDescription('2 volumes of poems about the sea.')).toBe('2 volumes of poems about the sea.');
    expect(
      tidyDescription('LibriVox recording of Emma.\nFor further information, including links to M4B, see here.'),
    ).toBe('LibriVox recording of Emma.');
    expect(tidyDescription('The romantic clash of two people.\n\nThe romantic clash of two people.')).toBe(
      'The romantic clash of two people.',
    );
    expect(tidyDescription('One line. dc.date: 2015 dc.title: X')).toBe('One line.');
    expect(tidyDescription('Set in Washington, D.C. in 1910: a tale.')).toBe(
      'Set in Washington, D.C. in 1910: a tale.',
    );
  });
  test('list what is in the book', () => {
    expect(
      tidyDescription('A scandal in Bohemia -- The Red-Headed League -- A case of identity -- The five orange pips.'),
    ).toBe('Contents\n• A scandal in Bohemia\n• The Red-Headed League\n• A case of identity\n• The five orange pips');
  });
});

test('a year is when the book came out, not when it was uploaded', () => {
  expect(yearOf('1857', false)).toBe('1857');
  expect(yearOf('1928-01-01', false)).toBe('1928');
  expect(yearOf('2019-12-31', false)).toBeNull();
  expect(yearOf('1944-08-15', true)).toBe('1944');
  expect(yearOf(undefined, true)).toBeNull();
  expect(tidyPublisher('New York ; Chichester : Columbia University Press')).toBe('Columbia University Press');
  expect(tidyPublisher('[S.l. : s.n.]')).toBeNull();
});

test('lengths are told in hours and minutes', () => {
  expect([65 * 60, 3 * 3600, 40, 14028].map(formatLength)).toEqual(['1 h 5 min', '3 h', '1 min', '3 h 54 min']);
});

test("a scanned page's text comes in paragraphs, with cut words joined and specks left out", () => {
  const word = (text: string) => `<WORD coords="1,2,3,4" x-confidence="30">${text}</WORD>`;
  const line = (...words: string[]) => `<LINE>${words.map(word).join(' ')}</LINE>`;
  const xml = `<OBJECT><HIDDENTEXT><PAGECOLUMN><REGION>
    <PARAGRAPH x-role="body">${line('To', 'Sher-')}${line('lock', 'Holmes', 'she', 'is', 'always')}</PARAGRAPH>
    <PARAGRAPH>${line('&#039;')}</PARAGRAPH>
    <PARAGRAPH>${line('Jack', '&amp;', 'Jill')}</PARAGRAPH></REGION></PAGECOLUMN></HIDDENTEXT></OBJECT>`;
  expect(mapPageText(xml)).toEqual(['To Sherlock Holmes she is always', 'Jack & Jill']);
  expect(mapPageText('<OBJECT><HIDDENTEXT/></OBJECT>')).toEqual([]);
});

test('a Hindi title is only the name, however much was written after it', () => {
  const names = [
    'वैशाली की नगरवधू - उपन्यास - हिंदी',
    'अपराध और दंड - उपन्यास - हिंदी - सोवियत साहित्य',
    'अग्नि दीक्षा - रूसी उपन्यास - निकोलाई ओस्ट्रोवस्की',
    'घासीराम कोतवाल - हिंदी - नाटक - विजय तेंदुलकर',
    'शेखर - हिंदी - भाग 2',
    'सूरज का सातवां घोड़ा',
    'हिंदी - एक परिचय',
  ].map(title => tidyTitle(title));
  expect(names).toEqual([
    'वैशाली की नगरवधू',
    'अपराध और दंड',
    'अग्नि दीक्षा',
    'घासीराम कोतवाल',
    'शेखर - भाग 2',
    'सूरज का सातवां घोड़ा',
    'हिंदी - एक परिचय',
  ]);
});

test('where a book was scanned is not what it is about', () => {
  expect(tidySubjects(['Banasthali', 'IIIT', 'C-DAC, Noida', 'Allama', 'Hindi poetry'])).toEqual(['Hindi poetry']);
});
