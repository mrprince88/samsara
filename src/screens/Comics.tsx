import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { lightOf } from '../data/entryLook';
import { bySection, useEntriesOf, type Placed } from '../data/lists';
import { COMICS } from '../data/query';
import type { Item } from '../data/types';
import { useFrontWhen } from '../state/book';
import { useSubject } from '../state/browse';
import { COMIC_KINDS } from '../state/lists';
import { useOwnShelf } from '../state/week';
import { space } from '../theme';
import { givesLight } from '../theme/colors';
import { Txt } from '../ui/base';
import { WallBook } from '../ui/book';
import { BookmarkedShelf } from '../ui/Bookmarked';
import { ChipBar, type Choice } from '../ui/ChipBar';
import { WallEntry } from '../ui/entry';
import { Glow } from '../ui/Glow';
import { PageTop, Screen } from '../ui/screen';
import { Shelf } from '../ui/Shelf';
import { SubjectEnd } from '../ui/Subjects';
import { Wall } from '../ui/Wall';

/** One from the curated lists, or one that the archive has. */
type Comic = { entry: Placed } | { item: Item };
const idOf = (one: Comic) => ('entry' in one ? one.entry.id : one.item.itemId);
const render = (one: Comic, width: number) =>
  'entry' in one ? <WallEntry entry={one.entry} width={width} signed /> : <WallBook item={one.item} width={width} />;

const FREE = '/free';
const LANGUAGES: readonly Choice<string>[] = [
  { of: COMICS.hin, title: 'Hindi', testID: 'comics_hindi' },
  { of: COMICS.eng, title: 'English', testID: 'comics_english' },
];

/** The comics on the curated lists and the archive's free ones on one wall, with a button for each category. */
export function Comics({ shown, top }: { shown: boolean; top: React.ReactNode }) {
  const curated = useEntriesOf(COMIC_KINDS);
  const own = useOwnShelf('comics');
  const first = curated.find(({ colour }) => givesLight(colour));
  const light = first ? lightOf(first) : own[0] && { key: own[0].itemId, picture: own[0].coverArt };
  useFrontWhen(shown, light?.key, light?.picture);

  const [chosen, setChosen] = useState<string | null>(null);
  const sections = useMemo(() => bySection(curated), [curated]);
  const category = sections.find(({ name }) => name === chosen);
  const language = LANGUAGES.find(({ of }) => of === chosen)?.of;
  // The archive's are under all of it, and under what's free.
  const browsed = useSubject('read', category ? null : language ?? COMICS.all);
  const comics = useMemo((): Comic[] => {
    const some = category
      ? category.entries
      : language
      ? []
      : chosen === FREE
      ? curated.filter(({ free }) => free)
      : curated;
    return [...some.map(entry => ({ entry })), ...(category ? [] : browsed.items ?? []).map(item => ({ item }))];
  }, [browsed.items, category, chosen, curated, language]);
  const choices: Choice<string | null>[] = [
    { of: null, title: 'All', testID: 'comics_all' },
    ...(sections.length > 0 ? [{ of: FREE, title: 'Free to read', testID: 'comics_free' }] : []),
    ...sections.map(({ name }) => ({ of: name, title: name, testID: 'comics_part' })),
    ...LANGUAGES,
  ];
  return (
    <Wall
      data={comics}
      footer={category ? null : <SubjectEnd browsed={browsed} />}
      header={
        <>
          <Glow height={420} />
          {top}
          <BookmarkedShelf part="Comics" style={styles.shelf} />
          <Shelf part="Comics" style={styles.shelf} />
          <Txt accessibilityRole="header" kind="title" style={styles.browse}>
            Find your next one
          </Txt>
          <ChipBar choices={choices} chosen={chosen} onChoose={setChosen} />
        </>
      }
      idOf={idOf}
      onEnd={category ? undefined : browsed.more}
      render={render}
      testID="comics"
    />
  );
}

/** The same on a page of its own. */
export const ComicsScreen = () => (
  <Screen>
    <View style={styles.flex}>
      <Comics shown top={<PageTop title="Comics" />} />
    </View>
  </Screen>
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shelf: { marginTop: space.m },
  browse: { paddingHorizontal: space.l, marginTop: 18, marginBottom: space.m },
});
