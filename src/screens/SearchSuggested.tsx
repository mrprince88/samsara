import { useNavigation } from '@react-navigation/native';
import React, { useDeferredValue, useEffect, useMemo, useRef, type ReactElement, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import type { Article } from '../data/articles';
import { sourceOf } from '../data/articles';
import { entryLabel, KIND, lineFor } from '../data/entryLook';
import { findEntries, type Placed } from '../data/lists';
import { openedBy, type Place, type Suggestion } from '../data/suggest';
import type { Item, Side } from '../data/types';
import type { HomePart, Nav } from '../nav/types';
import type { Pressed } from '../state/flight';
import { useHasLists } from '../state/lists';
import { sideFrom, useSearch, useSuggestions } from '../state/search';
import { radius, space, useColors } from '../theme';
import { Icon, Skeleton, Txt } from '../ui/base';
import { bookLabel, kindName, lineOf } from '../ui/book';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { SignedLine } from '../ui/Curated';
import { EntryCover } from '../ui/entry';
import { openBook, showArticle, showEntry } from '../ui/flight';
import { growSearch } from '../ui/FoundHead';
import { growPart } from '../ui/HomeHead';
import type { IconName } from '../ui/icons';
import { Press } from '../ui/motion';
import { growNamed } from '../ui/NamedPage';
import { Opener } from '../ui/Opener';
import { SHELF_NAME, shelfKey } from '../ui/OwnShelf';
import { useClockShade } from '../ui/screen';
import { SearchTop } from '../ui/SearchTop';
import { ArticleThumb } from '../ui/SubjectArt';
import { say } from '../ui/voice';

/** These parts have nothing but what's on the curated lists. */
const NEED_LISTS = new Set<HomePart>(['Podcasts', 'Films', 'Shows', 'Documentaries', 'Talks']);

/** What someone may be typing, to go straight to it. */
export function Suggested({ typed, close }: { typed: string; close: ReactElement }) {
  const navigation = useNavigation<Nav>();
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade('typing');
  // Letters appear at once, and the list follows.
  const term = useDeferredValue(typed);
  const side = useSearch(s => sideFrom(s.from));
  const { places: named, writer, books, articles, asking } = useSuggestions(term);
  const hasLists = useHasLists();
  const places = hasLists ? named : named.filter(place => place.type !== 'part' || !NEED_LISTS.has(place.part));
  // One letter is in nearly everything.
  const entries = useMemo(
    () => (hasLists && term.length > 1 ? findEntries(term).slice(0, MOST_ENTRIES) : []),
    [hasLists, term],
  );
  const isEmpty = places.length + books.length + articles.length + entries.length === 0 && !writer;
  const count = places.length + books.length + articles.length + entries.length + (writer ? 1 : 0);
  useEffect(() => {
    if (count === 0) return;
    const timer = setTimeout(() => say(`${count} suggestion${count === 1 ? '' : 's'}`), 900);
    return () => clearTimeout(timer);
  }, [count, term]);
  const openPlace = (place: Place, card: Pressed) => {
    if (place.type === 'part') growPart(place.part, card);
    else if (place.type === 'subject') growSearch(place.name, 'subject', card);
    else {
      const { shelf } = place;
      growNamed(shelfKey(shelf), SHELF_NAME[shelf], card, () => navigation.navigate('All', { shelf }));
    }
  };
  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        showsVerticalScrollIndicator={false}
        testID="suggestions"
      >
        <SearchTop close={close}>
          <Txt accessibilityRole="header" kind="page">
            Search
          </Txt>
        </SearchTop>
        <View style={styles.rows}>
          {writer ? (
            <Round
              icon="user"
              label={`${writer}, author`}
              line="Author"
              onOpen={card => growSearch(writer, 'author', card)}
              testID="suggested_author"
            >
              <Marked text={writer} typed={term} />
            </Round>
          ) : null}
          {entries.map(entry => (
            <EntryLine key={entry.id} entry={entry} typed={term} />
          ))}
          {places.map(place => {
            const name =
              place.type === 'part' ? place.part : place.type === 'shelf' ? SHELF_NAME[place.shelf] : place.name;
            return (
              <Round
                key={name}
                icon="list"
                label={name}
                line={place.type === 'subject' ? 'Kind of book' : 'Section'}
                onOpen={card => openPlace(place, card)}
                testID="suggested_place"
              >
                <Marked text={name} typed={term} />
              </Round>
            );
          })}
          {books.map(book => (
            <BookRow key={book.key} book={book} side={side} typed={term} />
          ))}
          {articles.map(article => (
            <ArticleLine key={article.id} article={article} typed={term} />
          ))}
          {isEmpty && asking ? <Waiting /> : null}
          {isEmpty && asking ? null : (
            <Round
              icon="search"
              label={`Search everything for ${typed}`}
              onOpen={card => growSearch(typed, 'any', card)}
              testID="search_everything"
            >
              <Txt kind="heading" numberOfLines={1}>
                Everything for “{typed}”
              </Txt>
            </Round>
          )}
        </View>
      </ScrollView>
      {shade}
    </>
  );
}

/** A name with the letters that were typed in another colour. */
function Marked({ text, typed }: { text: string; typed: string }) {
  const { accent } = useColors();
  const at = text.toLowerCase().indexOf(typed.toLowerCase());
  const isWord = at === 0 || (at > 0 && /[^\p{L}\p{M}\p{N}]/u.test(text[at - 1]));
  return (
    <Txt kind="heading" numberOfLines={1}>
      {isWord ? (
        <>
          {text.slice(0, at)}
          <Txt kind="heading" style={{ color: accent }}>
            {text.slice(at, at + typed.length)}
          </Txt>
          {text.slice(at + typed.length)}
        </>
      ) : (
        text
      )}
    </Txt>
  );
}

function Round({
  icon,
  label,
  line,
  onOpen,
  testID,
  children,
}: {
  icon: IconName;
  label: string;
  line?: string;
  onOpen: (card: Pressed) => void;
  testID: string;
  children: ReactNode;
}) {
  const colors = useColors();
  return (
    <Opener accessibilityLabel={label} inside={styles.row} onOpen={onOpen} testID={testID}>
      <View style={[styles.disc, colors.dark ? styles.discDark : styles.discLight]}>
        <Icon name={icon} size={21} color={colors.text} />
      </View>
      <View style={styles.words}>
        {children}
        {line ? (
          <Txt kind="label" numberOfLines={1} tone="muted">
            {line}
          </Txt>
        ) : null}
      </View>
      <View style={styles.arrow}>
        <Icon name="chevron_right" size={18} color={colors.muted} />
      </View>
    </Opener>
  );
}

/** A book, and beside it whether it can be read, heard, or both. With both, each sign opens its own. */
function BookRow({ book, side, typed }: { book: Suggestion; side: Side; typed: string }) {
  const cover = useRef<ViewInstance>(null);
  const item = openedBy(book, side);
  const square = item.mediaType === 'audio';
  const both = book.read && book.listen ? { read: book.read, listen: book.listen } : null;
  const round = square ? 12 : 5;
  /** The other one has a cover of its own, which the one that's here turns into. */
  const open = (one: Item) =>
    openBook(one, cover, one.coverArt, one === item ? undefined : { cover: { uri: item.coverArt, round } });
  // What it is comes first, as the end of a line may not fit.
  const line = [both ? 'Read or listen' : kindName(item), lineOf(item)].filter(Boolean).join(' · ');
  return (
    <View style={styles.line}>
      <Press
        accessibilityLabel={bookLabel(item)}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        shrink={0.98}
        style={[styles.row, styles.flex]}
        testID="suggested_book"
      >
        <View style={styles.cover}>
          <Cover
            box={cover}
            uri={item.coverArt}
            title={item.title}
            creator={item.creator}
            width={COVER}
            height={square ? COVER : TALL}
            mediaType={item.mediaType}
            round={round}
          />
        </View>
        <View style={styles.words}>
          <Marked text={book.title} typed={typed} />
          <Txt kind="label" numberOfLines={1} tone="muted">
            {line}
          </Txt>
        </View>
        {both ? null : <Sign icon={square ? 'audio' : 'book'} />}
      </Press>
      {both ? (
        <View style={styles.signs}>
          <SignButton icon="book" label={`${book.title}, to read`} onPress={() => open(both.read)} />
          <SignButton icon="audio" label={`${book.title}, to listen to`} onPress={() => open(both.listen)} />
        </View>
      ) : null}
    </View>
  );
}

function Sign({ icon }: { icon: IconName }) {
  const colors = useColors();
  return (
    <View style={[styles.sign, colors.dark ? styles.discDark : styles.discLight]}>
      <Icon name={icon} size={20} color={colors.text} />
    </View>
  );
}

const SignButton = ({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) => (
  <Press
    accessibilityLabel={label}
    accessibilityRole="button"
    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
    onPress={onPress}
    shrink={0.86}
    testID={`suggested_${icon}`}
  >
    <Sign icon={icon} />
  </Press>
);

/** Something on a curated list. What it is comes first. */
function EntryLine({ entry, typed }: { entry: Placed; typed: string }) {
  const cover = useRef<ViewInstance>(null);
  const { name, sign, shape } = KIND[entry.kind];
  const round = shape > 1 ? 5 : ROUND;
  const line = [name, lineFor(entry) === name ? null : lineFor(entry)].filter(Boolean).join(' · ');
  return (
    <Press
      accessibilityLabel={entryLabel(entry, true)}
      accessibilityRole="button"
      onPress={() => showEntry(entry, cover, { round })}
      shrink={0.98}
      style={styles.row}
      testID="suggested_entry"
    >
      <View style={styles.cover}>
        <EntryCover box={cover} entry={entry} width={COVER} height={shape > 1 ? TALL : COVER} round={round} />
      </View>
      <View style={styles.words}>
        <Marked text={entry.title} typed={typed} />
        <SignedLine signed>
          <Txt kind="label" numberOfLines={1} tone="muted">
            {line}
          </Txt>
        </SignedLine>
      </View>
      <Sign icon={sign} />
    </Press>
  );
}

/** How round the small squares are. */
const ROUND = 10;

function ArticleLine({ article, typed }: { article: Article; typed: string }) {
  const picture = useRef<ViewInstance>(null);
  return (
    <Press
      accessibilityLabel={`${article.title}, article, ${sourceOf(article)}`}
      accessibilityRole="button"
      onPress={() => showArticle(article, picture, ROUND)}
      shrink={0.98}
      style={styles.row}
      testID="suggested_article"
    >
      <View style={styles.cover}>
        <ArticleThumb article={article} box={picture} size={COVER} round={ROUND} />
      </View>
      <View style={styles.words}>
        <Marked text={article.title} typed={typed} />
        <Txt kind="label" numberOfLines={1} tone="muted">
          Article · {sourceOf(article)}
        </Txt>
      </View>
      <Sign icon="article" />
    </Press>
  );
}

const Waiting = () => (
  <View accessibilityLabel="Searching" accessible>
    {[0, 1, 2, 3].map(i => (
      <View key={i} style={styles.row}>
        <Skeleton style={styles.waitingCover} />
        <View style={[styles.words, styles.waitingWords]}>
          <Skeleton style={styles.waitingTitle} />
          <Skeleton style={styles.waitingLine} />
        </View>
      </View>
    ))}
  </View>
);

/** So many that the archive's own still show above the keyboard. */
const MOST_ENTRIES = 3;
const COVER = 46;
const TALL = 64;
const ROW = 76;

const styles = StyleSheet.create({
  rows: { paddingTop: space.m, paddingHorizontal: space.l, maxWidth: 760 },
  line: { flexDirection: 'row', alignItems: 'center' },
  row: { minHeight: ROW, flexDirection: 'row', alignItems: 'center', gap: 14 },
  flex: { flex: 1 },
  words: { flex: 1, gap: 3 },
  cover: { width: COVER, height: TALL, justifyContent: 'center' },
  disc: { width: COVER, height: COVER, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  discDark: { backgroundColor: '#FFFFFF1A' },
  discLight: { backgroundColor: '#00000012' },
  signs: { flexDirection: 'row', gap: 6, marginLeft: space.s },
  sign: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  arrow: { width: 40, alignItems: 'center' },
  waitingCover: { width: COVER, height: TALL, borderRadius: 7 },
  waitingWords: { gap: 9 },
  waitingTitle: { height: 16, width: '70%', borderRadius: 6 },
  waitingLine: { height: 13, width: '40%', borderRadius: 6 },
});
