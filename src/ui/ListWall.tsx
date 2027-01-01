import React, { useMemo, useState } from 'react';
import { entriesLeft, whatsDone } from '../data/completed';
import { manyOf } from '../data/entryLook';
import type { Placed, Section } from '../data/lists';
import { openEntry } from '../nav/actions';
import { IconButton } from './base';
import { ChipBar, type Choice } from './ChipBar';
import { EntryRow, WallEntry } from './entry';
import { Glow } from './Glow';
import { PageTop } from './screen';
import { Wall } from './Wall';

/** A part of what's on a wall. It may have parts itself. */
export interface ListPart extends Section {
  parts?: readonly Section[];
}

/** What the archive has a free copy of is a part too. No section has a name like this. */
const FREE = '/free';

const idOf = ({ id }: Placed) => id;
const asRow = (entry: Placed) => <EntryRow entry={entry} keeps />;
const asCover = (entry: Placed, width: number) => <WallEntry entry={entry} width={width} />;

/** One they aren't done with. */
function pickOne(entries: readonly Placed[]) {
  const left = entriesLeft(whatsDone(), entries);
  openEntry(left[Math.floor(Math.random() * left.length)]);
}

const choicesOf = (parts: readonly Section[], free?: boolean): Choice<string | null>[] => [
  { of: null, title: 'All', testID: 'list_all' },
  ...(free ? [{ of: FREE, title: 'Free to read', testID: 'list_free' }] : []),
  ...parts.map(({ name }) => ({ of: name, title: name, testID: 'list_part' })),
];

/** Everything on a curated list, or on several, with a button for each part. Essays have no covers, and stand in rows. */
export function ListWall({
  title,
  all,
  parts,
  first,
}: {
  title: string;
  all: readonly Placed[];
  parts: readonly ListPart[];
  /** The part it opens with. */
  first?: string;
}) {
  const [name, setName] = useState<string | null>(first ?? null);
  const [inner, setInner] = useState<string | null>(null);
  const free = useMemo(() => all.filter(one => one.free || one.aloud), [all]);
  const choices = useMemo(() => choicesOf(parts, free.length > 0), [free, parts]);
  // One that has gone from the lists since leaves all of it.
  const part: ListPart | undefined =
    name === FREE ? { name: FREE, entries: free } : parts.find(one => one.name === name);
  const within = part?.parts?.find(one => one.name === inner);
  const entries = within?.entries ?? part?.entries ?? all;
  // Manga stand among the comics, and are counted with them.
  const { kind } = all.find(one => one.kind !== 'manga') ?? all[0];
  const isText = kind === 'essay';
  const count = manyOf(kind, all.length);
  return (
    <Wall
      data={entries}
      header={
        <>
          <Glow height={460} />
          <PageTop
            title={title}
            note={part ? `${entries.length} of ${count}` : count}
            right={
              <IconButton
                name="shuffle"
                label="Pick one for me"
                filled
                onPress={() => pickOne(entries)}
                testID="list_shuffle"
              />
            }
          />
          {choices.length > 2 ? (
            <ChipBar
              choices={choices}
              chosen={part ? part.name : null}
              onChoose={of => {
                setName(of);
                setInner(null);
              }}
            />
          ) : null}
          {part?.parts && part.parts.length > 1 ? (
            <ChipBar
              key={part.name}
              choices={choicesOf(part.parts)}
              chosen={within ? within.name : null}
              onChoose={setInner}
            />
          ) : null}
        </>
      }
      idOf={idOf}
      render={isText ? asRow : asCover}
      rows={isText}
      testID="curated"
    />
  );
}
