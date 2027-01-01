import React from 'react';
import { PODCASTS } from '../state/lists';
import { useEntriesOf } from '../data/lists';
import { HOME_OF, openPart, warmPart, whereNow } from '../nav/actions';
import type { HomePart, ListenPart, ReadPart, WatchPart } from '../nav/types';
import type { Pressed } from '../state/flight';
import { growPlace } from './flight';
import { Glow } from './Glow';
import { TOP_LIGHT } from './Lights';
import { PartNames } from './PartNames';
import { HomeTop } from './Side';

export const READ: readonly ReadPart[] = ['Books', 'Comics', 'Articles'];
export const WATCH: readonly WatchPart[] = ['Films', 'Shows', 'Documentaries', 'Talks'];
const LISTEN: readonly ListenPart[] = ['Audiobooks', 'Radio'];
const WITH_PODCASTS: readonly ListenPart[] = [...LISTEN, 'Podcasts'];
/** There are podcasts for whoever has any on their lists. */
export const useListenParts = () => (useEntriesOf(PODCASTS).length > 0 ? WITH_PODCASTS : LISTEN);

/** What a home with several parts begins with. */
export function HomeHead<T extends HomePart>({
  names,
  part,
  onChoose = () => {},
}: {
  names: readonly T[];
  part: T;
  onChoose?: (part: T) => void;
}) {
  return (
    <>
      <HomeTop part={part} />
      <PartNames label={HOME_OF[part]} names={names} part={part} onChoose={onChoose} />
    </>
  );
}

/** The same for the card that grows into it. */
function HeadOf({ part }: { part: HomePart }) {
  const names = { Read: READ, Listen: useListenParts(), Watch: WATCH }[HOME_OF[part]];
  return (
    <>
      <Glow height={TOP_LIGHT} />
      <HomeHead<HomePart> names={names} part={part} />
    </>
  );
}

/** Goes to one part of a home out of what was pressed. `curated`: to what's on the lists of it. */
export const growPart = (part: HomePart, card: Pressed, curated = false) =>
  growPlace(
    `part/${part}`,
    card,
    { kind: 'page', head: <HeadOf part={part} />, isTab: true },
    () => openPart(part, curated),
    whereNow,
    () => warmPart(part, curated),
  );
