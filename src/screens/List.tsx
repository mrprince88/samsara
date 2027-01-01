import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useMemo } from 'react';
import { lightOf } from '../data/entryLook';
import { bySection, useEachList, useEntriesOf, useList, type Placed } from '../data/lists';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { COMIC_KINDS, ONLY_BOOKS } from '../state/lists';
import { CoverTheme } from '../theme';
import { givesLight } from '../theme/colors';
import { FullMessage } from '../ui/base';
import { ListWall, type ListPart } from '../ui/ListWall';
import { Screen } from '../ui/screen';

/** One of the curated lists: all of it as one wall, and a button for each of its parts. */
export function ListScreen() {
  const { list, section } = useRoute<Route<'List'>>().params;
  const all = useList(list);
  const parts = useMemo(() => bySection(all), [all]);
  return <Lit title={list} all={all} parts={parts} first={section} />;
}

/** All the curated lists of books on one wall, with a button for each list. A list's own parts come under those. */
export function CuratedBooksScreen() {
  const lists = useEachList(ONLY_BOOKS);
  const all = useMemo(
    () => [...new Map(lists.flatMap(({ entries }) => entries.map(one => [one.id, one] as const))).values()],
    [lists],
  );
  const parts = useMemo(() => lists.map(one => ({ ...one, parts: bySection(one.entries) })), [lists]);
  return <Lit title="Curated books" all={all} parts={parts} />;
}

/** The same for the comics, and manga with them. Their categories are the parts. */
export function CuratedComicsScreen() {
  const section = useRoute<Route<'CuratedComics'>>().params?.section;
  const all = useEntriesOf(COMIC_KINDS);
  const parts = useMemo(() => bySection(all), [all]);
  return <Lit title="Curated comics" all={all} parts={parts} first={section} />;
}

/** In the light of the first cover that gives one. */
function Lit(wall: { title: string; all: readonly Placed[]; parts: readonly ListPart[]; first?: string }) {
  const { all } = wall;
  const light = useMemo(() => all.find(({ colour }) => givesLight(colour)) ?? all[0], [all]);
  const { key, picture } = light ? lightOf(light) : { key: 'list', picture: null };
  useBookInView(key, picture);
  return (
    <CoverTheme itemId={key} cover={picture}>
      <Screen>{all.length === 0 ? <Gone /> : <ListWall {...wall} />}</Screen>
    </CoverTheme>
  );
}

function Gone() {
  const navigation = useNavigation();
  return (
    <FullMessage icon="list" title="This list isn’t here any more" action="Back" onAction={() => navigation.goBack()} />
  );
}
