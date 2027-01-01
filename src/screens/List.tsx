import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useMemo } from 'react';
import { bySection, useEachList, useEntriesOf, useList } from '../data/lists';
import type { Route } from '../nav/types';
import { useBookInView } from '../state/book';
import { COMIC_KINDS, ONLY_BOOKS } from '../state/lists';
import { CoverTheme } from '../theme';
import { FullMessage } from '../ui/base';
import { BOOKS, booksOf, comicsKey, comicsOf, lightOfAll, listKey, ListWall, type Listed } from '../ui/ListWall';
import { Screen } from '../ui/screen';

/** One of the curated lists: all of it as one wall, and a button for each of its parts. */
export function ListScreen() {
  const { list, section } = useRoute<Route<'List'>>().params;
  const all = useList(list);
  const parts = useMemo(() => bySection(all), [all]);
  return <Lit id={listKey(list, section)} title={list} all={all} parts={parts} first={section} />;
}

/** All the curated books on one wall. */
export function CuratedBooksScreen() {
  const lists = useEachList(ONLY_BOOKS);
  return <Lit id={BOOKS} {...useMemo(() => booksOf(lists), [lists])} />;
}

/** All the curated comics. */
export function CuratedComicsScreen() {
  const section = useRoute<Route<'CuratedComics'>>().params?.section;
  const all = useEntriesOf(COMIC_KINDS);
  return <Lit id={comicsKey(section)} {...useMemo(() => comicsOf(all, section), [all, section])} />;
}

/** In the light of one of its covers. */
function Lit(wall: Listed & { id: string }) {
  const { all } = wall;
  const { key, picture } = useMemo(() => lightOfAll(all), [all]);
  useBookInView(key, picture);
  return (
    <CoverTheme itemId={key} cover={picture}>
      {all.length === 0 ? <Gone /> : <ListWall {...wall} />}
    </CoverTheme>
  );
}

function Gone() {
  const navigation = useNavigation();
  return (
    <Screen>
      <FullMessage
        icon="list"
        title="This list isn’t here any more"
        action="Back"
        onAction={() => navigation.goBack()}
      />
    </Screen>
  );
}
