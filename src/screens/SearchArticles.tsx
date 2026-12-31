import { useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactElement } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { findArticles, type Article } from '../data/articles';
import { findBooks } from '../data/library';
import { LOOKUP_FIELDS, type Item } from '../data/types';
import { openItem } from '../nav/actions';
import type { Nav } from '../nav/types';
import { setFrontBook } from '../state/book';
import { usePrefs } from '../state/prefs';
import { useSearch } from '../state/search';
import { radius, space, useColors } from '../theme';
import { subjectLook } from '../theme/subjects';
import { ArticleRow } from '../ui/ArticleRow';
import { Icon, Txt } from '../ui/base';
import { bookLabel } from '../ui/book';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { Appear, Press } from '../ui/motion';
import { useClockShade } from '../ui/screen';
import { SearchTop } from '../ui/SearchTop';
import { say } from '../ui/voice';
import { SubjectTiles } from './Articles';

/** The side of the search page that looks for articles. They're on the phone, so they're found as someone types. */
export function SearchArticles({ close }: { close: ReactElement }) {
  const typed = useSearch(s => s.keyword).trim();
  return typed ? <Found typed={typed} close={close} /> : <Start close={close} />;
}

function Start({ close }: { close: ReactElement }) {
  const bottom = useDockSpace();
  const { shade, onScroll } = useClockShade('articles');
  return (
    <>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        showsVerticalScrollIndicator={false}
      >
        <SearchTop close={close}>
          <Txt accessibilityRole="header" kind="page" style={styles.question}>
            What would you like to read about?
          </Txt>
        </SearchTop>
        <View style={styles.tiles}>
          <SubjectTiles />
        </View>
      </ScrollView>
      {shade}
    </>
  );
}

/** Someone who types on doesn't need the books for half a word. */
const PAUSE = 600;
const MOST_BOOKS = 3;
const NO_BOOKS: Item[] = [];

/** A few books on the same thing, once someone has stopped typing. */
function useBooksOn(term: string): Item[] {
  const [found, setFound] = useState({ term: '', books: NO_BOOKS });
  const hideAdult = usePrefs(s => s.hideAdult);
  useEffect(() => {
    if (term.length < 3) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      findBooks(term, LOOKUP_FIELDS, 'read', hideAdult, controller.signal)
        .then(({ items }) => {
          if (!controller.signal.aborted) setFound({ term, books: items.slice(0, MOST_BOOKS) });
        })
        // The articles are what was asked for.
        .catch(() => {});
    }, PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [hideAdult, term]);
  return found.term === term ? found.books : NO_BOOKS;
}

function Found({ typed, close }: { typed: string; close: ReactElement }) {
  const navigation = useNavigation<Nav>();
  const bottom = useDockSpace();
  // Letters appear at once, and the list follows.
  const term = useDeferredValue(typed);
  const articles = useMemo(() => findArticles(term), [term]);
  const books = useBooksOn(term);
  const { shade, onScroll } = useClockShade(term);
  const open = useCallback((article: Article) => navigation.navigate('Article', { id: article.id }), [navigation]);

  // What was found first lights the page.
  const subject = articles[0]?.subject;
  useEffect(() => {
    if (subject) setFrontBook({ key: `subject/${subject}`, picture: subjectLook(subject).cover });
  }, [subject]);
  const count = articles.length;
  useEffect(() => {
    const timer = setTimeout(() => say(count === 1 ? '1 article found' : `${count} articles found`), 900);
    return () => clearTimeout(timer);
  }, [count, term]);

  return (
    <>
      <FlashList
        // Another search starts at its top.
        key={term}
        contentContainerStyle={{ paddingBottom: bottom }}
        data={articles}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={article => article.id}
        ListHeaderComponent={
          <SearchTop close={close}>
            <Txt accessibilityRole="header" kind="page" style={styles.question}>
              Articles
            </Txt>
          </SearchTop>
        }
        ListEmptyComponent={
          <Txt style={styles.nothing} tone="muted">
            Nothing found. Try one word, or a name.
          </Txt>
        }
        ListFooterComponent={
          books.length > 0 ? (
            <Appear rise={0}>
              <Txt accessibilityRole="header" kind="title" style={styles.books}>
                Books
              </Txt>
              {books.map(book => (
                <BookRow key={book.itemId} book={book} />
              ))}
            </Appear>
          ) : null
        }
        onScroll={onScroll}
        renderItem={({ item }) => <ArticleRow article={item} size={70} round={radius.m} onOpen={open} />}
        showsVerticalScrollIndicator={false}
        testID="found_articles"
      />
      {shade}
    </>
  );
}

function BookRow({ book }: { book: Item }) {
  const colors = useColors();
  return (
    <Press
      accessibilityLabel={bookLabel(book)}
      accessibilityRole="button"
      onPress={() => openItem(book.itemId, book)}
      shrink={0.98}
      style={styles.book}
      testID="found_book"
    >
      <Cover uri={book.coverArt} title={book.title} creator={book.creator} width={48} height={70} round={6} />
      <View style={styles.bookWords}>
        <Txt kind="heading" numberOfLines={2}>
          {book.title}
        </Txt>
        {book.creator ? (
          <Txt kind="label" numberOfLines={1} tone="muted">
            {book.creator}
          </Txt>
        ) : null}
      </View>
      <Icon name="chevron_right" size={20} color={colors.muted} />
    </Press>
  );
}

const styles = StyleSheet.create({
  question: { marginRight: 60 },
  tiles: { paddingTop: space.s, maxWidth: 900 },
  nothing: { paddingHorizontal: space.l, paddingTop: space.gutter },
  books: { paddingHorizontal: 22, paddingTop: space.l, paddingBottom: space.xs },
  book: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10, paddingHorizontal: 22 },
  bookWords: { flex: 1, gap: space.xs },
});
