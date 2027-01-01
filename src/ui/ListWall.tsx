import React, { useMemo, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';
import { entriesLeft, whatsDone } from '../data/completed';
import { KIND, lightOf, manyOf, pictureFor } from '../data/entryLook';
import { bySection, eachList, entriesOf, getList, type Placed, type Section } from '../data/lists';
import { openList } from '../nav/actions';
import type { GrownPage, Pressed } from '../state/flight';
import { COMIC_KINDS, ONLY_BOOKS } from '../state/lists';
import { givesLight } from '../theme/colors';
import { IconButton } from './base';
import { ChipBar, type Choice } from './ChipBar';
import { EntryRow, WallEntry } from './entry';
import { Grown, growPage, showEntry } from './flight';
import { Glow } from './Glow';
import type { Box } from './place';
import { PageTop, Screen } from './screen';
import { placeOnWall, Wall } from './Wall';

/** A part of what's on a wall. It may have parts itself. */
export interface ListPart extends Section {
  parts?: readonly Section[];
}

/** What a wall is of. */
export interface Listed {
  title: string;
  all: readonly Placed[];
  parts: readonly ListPart[];
  /** The part it opens with. */
  first?: string;
}

/** What the archive has a free copy of is a part too. No section has a name like this. */
const FREE = '/free';

const idOf = ({ id }: Placed) => id;
const asRow = (entry: Placed) => <EntryRow entry={entry} keeps />;
const asCover = (entry: Placed, width: number) => <WallEntry entry={entry} width={width} />;

/** One they aren't done with, out of the button that picks it. */
function pickOne(entries: readonly Placed[], button: Box) {
  const left = entriesLeft(whatsDone(), entries);
  const entry = left[Math.floor(Math.random() * left.length)];
  showEntry(entry, button, { once: true, round: ROUND, cover: { uri: pictureFor(entry), round: ROUND } });
}
/** How round that is. */
const ROUND = 24;

const choicesOf = (parts: readonly Section[], free?: boolean): Choice<string | null>[] => [
  { of: null, title: 'All', testID: 'list_all' },
  ...(free ? [{ of: FREE, title: 'Free to read', testID: 'list_free' }] : []),
  ...parts.map(({ name }) => ({ of: name, title: name, testID: 'list_part' })),
];

/** What's on it while the part called `name` is chosen, and `inner` of the parts of that. */
function chosenOf({ all, parts }: Listed, name: string | null, inner: string | null) {
  const free = all.filter(one => one.free || one.aloud);
  // One that has gone from the lists since leaves all of it.
  const part: ListPart | undefined =
    name === FREE ? { name: FREE, entries: free } : parts.find(one => one.name === name);
  const within = part?.parts?.find(one => one.name === inner);
  // Manga stand among the comics, and are counted with them.
  const { kind } = all.find(one => one.kind !== 'manga') ?? all[0];
  return {
    entries: within?.entries ?? part?.entries ?? all,
    part,
    within,
    choices: choicesOf(parts, free.length > 0),
    count: manyOf(kind, all.length),
    /** Essays have no covers, and stand in rows. */
    isText: kind === 'essay',
  };
}

/** Its name, and a button for each part. */
function ListHead({
  title,
  chosen: { entries, part, within, choices, count },
  onName = () => {},
  onInner = () => {},
}: {
  title: string;
  chosen: ReturnType<typeof chosenOf>;
  onName?: (name: string | null) => void;
  onInner?: (name: string | null) => void;
}) {
  const button = useRef<ViewInstance>(null);
  return (
    <>
      <Glow height={460} />
      <PageTop
        title={title}
        note={part ? `${entries.length} of ${count}` : count}
        right={
          <View ref={button} collapsable={false}>
            <IconButton
              name="shuffle"
              label="Pick one for me"
              filled
              onPress={() => pickOne(entries, button)}
              testID="list_shuffle"
            />
          </View>
        }
      />
      {choices.length > 2 ? <ChipBar choices={choices} chosen={part ? part.name : null} onChoose={onName} /> : null}
      {part?.parts && part.parts.length > 1 ? (
        <ChipBar
          key={part.name}
          choices={choicesOf(part.parts)}
          chosen={within ? within.name : null}
          onChoose={onInner}
        />
      ) : null}
    </>
  );
}

/** The cover that lights it: the first one that gives any light. */
export function lightOfAll(all: readonly Placed[]) {
  const light = all.find(({ colour }) => givesLight(colour)) ?? (all[0] as Placed | undefined);
  return light ? lightOf(light) : { key: 'list', picture: null };
}

/** The page as a card grows into it. The first two covers may be on the card as well. */
const pageOf = (title: string, all: readonly Placed[], chosen: ReturnType<typeof chosenOf>): GrownPage => ({
  kind: 'page',
  light: lightOfAll(all),
  head: <ListHead title={title} chosen={chosen} />,
  placeFor: (id, head) => {
    const index = chosen.isText ? -1 : chosen.entries.findIndex(one => one.id === id);
    return index === 0 || index === 1 ? placeOnWall(index, KIND[chosen.entries[index].kind].shape, head) : undefined;
  },
});

/** Opens a list out of its card. `id` is that of its page. */
function growList(id: string, card: Pressed, listed: Listed, go: () => void) {
  if (listed.all.length === 0) return go();
  growPage(id, card, pageOf(listed.title, listed.all, chosenOf(listed, listed.first ?? null, null)), go);
}

/** All the curated lists of books together, with a button for each list. A list's own parts come under those. */
export const BOOKS = 'books';
export const booksOf = (lists: readonly Section[]): Listed => ({
  title: 'Curated books',
  all: [...new Map(lists.flatMap(({ entries }) => entries.map(one => [one.id, one] as const))).values()],
  parts: lists.map(one => ({ ...one, parts: bySection(one.entries) })),
});
export const growBooks = (card: Pressed, go: () => void) => growList(BOOKS, card, booksOf(eachList(ONLY_BOOKS)), go);

/** The same for the comics, and manga with them. Their categories are the parts. */
export const comicsOf = (all: readonly Placed[], first?: string): Listed => ({
  title: 'Curated comics',
  all,
  parts: bySection(all),
  first,
});
export const growComics = (section: string | undefined, card: Pressed, go: () => void) =>
  growList(comicsKey(section), card, comicsOf(entriesOf(COMIC_KINDS), section), go);
/** All the comics, with one of their categories chosen. */
export const comicsKey = (section?: string) => `comics/${section ?? ''}`;
export const listKey = (list: string, section?: string) => `list/${list}/${section ?? ''}`;

/** One of the curated lists, or a section of it. */
export function showList(list: string, section: string | undefined, card: Pressed) {
  const all = getList(list);
  growList(listKey(list, section), card, { title: list, all, parts: bySection(all), first: section }, () =>
    openList(list, section),
  );
}

/** Everything on a curated list, or on several, with a button for each part. */
export function ListWall({ id, ...listed }: Listed & { id: string }) {
  const { title, all, parts, first } = listed;
  const [name, setName] = useState<string | null>(first ?? null);
  const [inner, setInner] = useState<string | null>(null);
  const chosen = useMemo(() => chosenOf({ title, all, parts }, name, inner), [all, inner, name, parts, title]);
  const page = useMemo(() => pageOf(title, all, chosen), [all, chosen, title]);
  return (
    <Grown id={id} page={page}>
      <Screen>
        <Wall
          data={chosen.entries}
          header={
            <ListHead
              title={title}
              chosen={chosen}
              onName={of => {
                setName(of);
                setInner(null);
              }}
              onInner={setInner}
            />
          }
          idOf={idOf}
          render={chosen.isText ? asRow : asCover}
          rows={chosen.isText}
          testID="curated"
        />
      </Screen>
    </Grown>
  );
}
