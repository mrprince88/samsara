import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useItemsLeft } from '../data/completed';
import { lightOf } from '../data/entryLook';
import { listsOf, useEntriesOf } from '../data/lists';
import { COMICS } from '../data/query';
import type { Item } from '../data/types';
import type { Nav } from '../nav/types';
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
import { CuratedLists } from '../ui/CuratedLists';
import { Glow } from '../ui/Glow';
import { growComics } from '../ui/ListWall';
import { NamedPage } from '../ui/NamedPage';
import { SHELF_NAME, shelfKey } from '../ui/OwnShelf';
import { PageTop } from '../ui/screen';
import { Shelf } from '../ui/Shelf';
import { SubjectEnd } from '../ui/Subjects';
import { Wall } from '../ui/Wall';

const idOf = ({ itemId }: Item) => itemId;
const render = (item: Item, width: number) => <WallBook item={item} width={width} />;
const NONE: Item[] = [];

const LANGUAGES: readonly Choice<string>[] = [
  { of: COMICS.all, title: 'All', testID: 'comics_all' },
  { of: COMICS.hin, title: 'Hindi', testID: 'comics_hindi' },
  { of: COMICS.eng, title: 'English', testID: 'comics_english' },
];

/** As the books are: the curated ones, a card for each of their categories, and then all that the archive has. */
export function Comics({ shown, top }: { shown: boolean; top: React.ReactNode }) {
  const navigation = useNavigation<Nav>();
  const curated = useEntriesOf(COMIC_KINDS);
  const own = useOwnShelf('comics');
  const first = curated.find(({ colour }) => givesLight(colour));
  const light = first ? lightOf(first) : own[0] && { key: own[0].itemId, picture: own[0].coverArt };
  useFrontWhen(shown, light?.key, light?.picture);

  const categories = useMemo(() => listsOf(curated, ({ section }) => section), [curated]);
  const [language, setLanguage] = useState<string>(COMICS.all);
  const browsed = useSubject('read', language);
  const left = useItemsLeft(browsed.items);
  return (
    <Wall
      data={left ?? NONE}
      footer={<SubjectEnd browsed={browsed} />}
      header={
        <>
          <Glow height={420} />
          {top}
          <Shelf part="Comics" style={styles.shelf} />
          <BookmarkedShelf part="Comics" style={styles.shelf} />
          <CuratedLists
            lists={categories}
            onAll={card => growComics(undefined, card, () => navigation.navigate('CuratedComics'))}
            onOpen={(section, card) =>
              growComics(section, card, () => navigation.navigate('CuratedComics', { section }))
            }
            style={styles.shelf}
          />
          <Txt accessibilityRole="header" kind="title" style={styles.browse}>
            Find your next one
          </Txt>
          <View style={styles.languages}>
            <ChipBar choices={LANGUAGES} chosen={language} onChoose={setLanguage} />
          </View>
        </>
      }
      idOf={idOf}
      onEnd={browsed.more}
      render={render}
      testID="comics"
    />
  );
}

/** The same on a page of its own. */
export const ComicsScreen = () => (
  <NamedPage id={shelfKey('comics')} title={SHELF_NAME.comics}>
    <Comics shown top={<PageTop title={SHELF_NAME.comics} />} />
  </NamedPage>
);

const styles = StyleSheet.create({
  shelf: { marginTop: space.m },
  browse: { paddingHorizontal: space.l, marginTop: 22, marginBottom: space.m },
  // The piles rise above their covers.
  languages: { marginBottom: space.s },
});
