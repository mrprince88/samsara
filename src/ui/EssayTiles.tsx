import React from 'react';
import { manyOf } from '../data/entryLook';
import type { Section } from '../data/lists';
import { subjectFor } from '../theme/subjects';
import { showList } from './ListWall';
import { SignTile, SignTiles } from './SignTile';

/** The parts of the essays. They have no pictures, so each has the sign of its subject. */
export const EssayTiles = ({ sections }: { sections: readonly Section[] }) => (
  <SignTiles>
    {sections.map(({ name, entries }) => (
      <SignTile
        key={name}
        name={name}
        count={manyOf('essay', entries.length)}
        subject={subjectFor(name)}
        lines={3}
        onPress={card => showList(entries[0].list, name, card)}
        testID="essay_section"
      />
    ))}
  </SignTiles>
);
