import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { memo, useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { findArticles, type Article } from '../data/articles';
import { isKindOfBook } from '../data/chosen';
import { lightOf } from '../data/entryLook';
import { isComicItem, type Best } from '../data/found';
import { useIsLoved, type Edition } from '../data/library';
import { findEntries, type Placed } from '../data/lists';
import { showOf } from '../data/ours';
import { formatLength, headline } from '../data/text';
import type { Item, Side } from '../data/types';
import type { Nav } from '../nav/types';
import { Player } from '../native';
import { setLoved } from '../state/account';
import { setFrontBook } from '../state/book';
import { useHasLists } from '../state/lists';
import { useCurrentTrack, usePlayer } from '../state/player';
import { chooseKind, findOthers, runSearch, sideFrom, useSearch, type Fetched, type Kind } from '../state/search';
import { playNow, readOn } from '../state/start';
import { radius, space, useColors, useLayout } from '../theme';
import { subjectLook } from '../theme/subjects';
import { ArticleRow } from '../ui/ArticleRow';
import { Button, Chip, FullMessage, Icon, IconButton, Skeleton, Txt } from '../ui/base';
import { bookLabel, countOf, kindName, SHARP, SOFT } from '../ui/book';
import type { IconName } from '../ui/icons';
import { Cover } from '../ui/Cover';
import { useDockSpace } from '../ui/dock';
import { EntryRow } from '../ui/entry';
import { openBook } from '../ui/flight';
import { Appear, Burst, Press } from '../ui/motion';
import { CardShelf, ShelfName } from '../ui/OwnShelf';
import { PlayButton } from '../ui/PlayButton';
import { Layer, useClockShade } from '../ui/screen';
import { besideButtons, SearchTop } from '../ui/SearchTop';

const KINDS: readonly { kind: Kind | 'all'; title: string }[] = [
  { kind: 'all', title: 'All' },
  { kind: 'curated', title: 'Curated' },
  { kind: 'read', title: 'Books' },
  { kind: 'listen', title: 'Audiobooks' },
  { kind: 'comics', title: 'Comics' },
  { kind: 'articles', title: 'Articles' },
];
const NAME: Record<Kind, string> = {
  curated: 'Curated',
  read: 'Books',
  listen: 'Audiobooks',
  comics: 'Comics',
  articles: 'Articles',
};

const SIGN: Record<Kind, IconName> = {
  curated: 'bookmark',
  read: 'book',
  listen: 'audio',
  comics: 'book',
  articles: 'article',
};

const HOUR = 3600;
const LASTING = [
  { title: 'Any length', from: 0, to: Infinity },
  { title: 'Under 2 h', from: 1, to: 2 * HOUR },
  { title: '2–8 h', from: 2 * HOUR, to: 8 * HOUR },
  { title: '8–15 h', from: 8 * HOUR, to: 15 * HOUR },
  { title: 'Over 15 h', from: 15 * HOUR, to: Infinity },
] as const;

/** Whether a recording is as long as was asked for. Not all of them say. */
const lasts = ({ seconds }: Item, i: number) => !!seconds && seconds >= LASTING[i].from && seconds < LASTING[i].to;

/** How many of a kind stand on its shelf, and how many articles are listed. The rest are behind its name. */
const ON_SHELF = 14;
const LISTED = 3;
/** With this many that are called that, what's only filed under it is left to the list of all of them. */
const ENOUGH = 4;

/** Further than the overview is long. */
const ALL_OF_IT = 2000;

type Row =
  | { type: 'best'; key: string; best: Best }
  | { type: 'shelf'; key: string; kind: Fetched; items: readonly Item[] | null }
  | { type: 'heading'; key: string; of: 'articles' | 'curated'; more: boolean }
  | { type: 'entry'; key: string; entry: Placed }
  | { type: 'free'; key: string }
  | { type: 'article'; key: string; article: Article }
  | { type: 'book' | 'recording'; key: string; book: Edition; place: number }
  | { type: 'edition'; key: string; item: Item }
  | { type: 'lengths' | 'looking' | 'listing' | 'nothing' | 'others' | 'otherwise' | 'noOthers'; key: string };

const NONE: Edition[] = [];
const firstOf = ({ read, listen }: Best) => (read ?? listen)!;

/** What a search found: a little of everything, and over it all of one kind. */
export function Found(props: { close: ReactElement; back: () => void }) {
  const kind = useSearch(s => s.kind);
  const search = useSearch(s => s.search);
  return (
    <>
      {/* It stays where it was left. A new search starts at the top. */}
      <Layer key={search} shown={kind === 'all'}>
        <Results kind="all" {...props} />
      </Layer>
      {kind === 'all' ? null : (
        <Layer key={`${search}/${kind}`} shown>
          <Results kind={kind} {...props} />
        </Layer>
      )}
    </>
  );
}

function Results({ kind, close, back }: { kind: Kind | 'all'; close: ReactElement; back: () => void }) {
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const { fontScale } = useLayout();
  const bottom = useDockSpace();
  const { term, by, from, status, found, near, failed, waiting, others, best, search } = useSearch();
  const kinds = useRef<ScrollViewInstance>(null);
  const [lasting, setLasting] = useState(0);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const { shade, onScroll } = useClockShade(`${kind}${search}`);
  const isUnsure = !found.listen || !!waiting.listen;
  // An article isn't about crime because it has the word in it, as a book under that name is.
  const articles = useMemo(() => (by === 'subject' && kind === 'all' ? [] : findArticles(term)), [by, kind, term]);
  const side = sideFrom(from);
  const hasLists = useHasLists();
  const entries = useMemo(() => (hasLists && by !== 'subject' ? findEntries(term) : []), [by, hasLists, term]);
  const isLooking = status === 'loading';

  // What was found first lights the page.
  const front = best && (best[side] ?? firstOf(best));
  const subject = articles[0]?.subject;
  const { key: litBy, picture: light } = entries[0] ? lightOf(entries[0]) : { key: undefined, picture: undefined };
  useFocusEffect(
    useCallback(() => {
      if (litBy) setFrontBook({ key: litBy, picture: light });
      else if (front) setFrontBook({ key: front.itemId, picture: front.coverArt });
      else if (subject) setFrontBook({ key: `subject/${subject}`, picture: subjectLook(subject).cover });
    }, [front, light, litBy, subject]),
  );

  const open = useCallback(
    (key: string) =>
      setOpened(before => {
        const next = new Set(before);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    [],
  );
  const openArticle = useCallback(
    (article: Article) => navigation.navigate('Article', { id: article.id }),
    [navigation],
  );

  const shelf = (which: Fetched): Row[] => {
    const books = found[which];
    if (!books)
      return failed[which] || which === 'comics' ? [] : [{ type: 'shelf', key: which, kind: which, items: null }];
    const count = near[which] ?? 0;
    const items = (count >= ENOUGH ? books.slice(0, count) : books)
      .map(({ item }) => item)
      .filter(item => item !== best?.read && item !== best?.listen);
    return items.length > 0 ? [{ type: 'shelf', key: which, kind: which, items: items.slice(0, ON_SHELF) }] : [];
  };
  const listed = (): Row[] =>
    articles.length === 0
      ? []
      : [
          { type: 'heading', key: 'articles', of: 'articles', more: articles.length > LISTED },
          ...articles.slice(0, LISTED).map((article): Row => ({ type: 'article', key: article.id, article })),
        ];
  const asEntry = (entry: Placed): Row => ({ type: 'entry', key: `entry/${entry.id}`, entry });
  // They're on the phone, so they're there at once, and what the archive finds comes under them.
  const curated: Row[] =
    entries.length === 0
      ? []
      : [
          { type: 'heading', key: 'curated', of: 'curated', more: entries.length > LISTED },
          ...entries.slice(0, LISTED).map(asEntry),
        ];
  const everything = (): Row[] => {
    if (isLooking) return [...curated, { type: 'looking', key: 'looking' }];
    // What's closest to the words goes first, and then what someone came for.
    const main: Kind = best?.read && isComicItem(best.read) ? 'comics' : best?.[side] || !best ? side : other(side);
    const order = [...new Set<Kind>([main, 'read', 'listen', 'comics', 'articles'])];
    const rows = order.flatMap(which => (which === 'articles' ? listed() : which === 'curated' ? [] : shelf(which)));
    const free: Row[] = best ? [{ type: 'best', key: 'best', best }, ...rows] : rows;
    if (curated.length > 0 && free.length > 0) return [...curated, { type: 'free', key: 'free' }, ...free];
    return curated.length + free.length > 0 ? [...curated, ...free] : [{ type: 'nothing', key: 'nothing' }];
  };
  const ofKind = (which: Kind): Row[] => {
    if (which === 'articles' || which === 'curated') {
      const rows =
        which === 'curated'
          ? entries.map(asEntry)
          : articles.map((article): Row => ({ type: 'article', key: article.id, article }));
      return rows.length > 0 ? rows : [{ type: 'nothing', key: 'nothing' }];
    }
    const all = found[which];
    const lengths: Row[] = which === 'listen' ? [{ type: 'lengths', key: 'lengths' }] : [];
    // The app's own comics are known before the archive is asked for the others.
    const isWaiting = !!waiting[which === 'listen' ? 'listen' : 'read'];
    if (isLooking || (!all && !failed[which]) || (isWaiting && !all?.length))
      return [...lengths, { type: 'listing', key: 'listing' }];
    const length = which === 'listen' ? lasting : 0;
    const books = length > 0 ? (all ?? NONE).filter(({ item }) => lasts(item, length)) : all ?? NONE;
    const type = which === 'listen' ? 'recording' : 'book';
    const listing = (list: readonly Edition[], before = 0) =>
      list.flatMap((book, place): Row[] => [
        { type, key: book.item.itemId, book, place: before + place },
        ...(opened.has(book.item.itemId)
          ? book.others.map((item): Row => ({ type: 'edition', key: item.itemId, item }))
          : []),
      ]);
    const nothing: Row[] = books.length === 0 ? [{ type: 'nothing', key: 'nothing' }] : [];
    // Music and podcasts aren't audiobooks, and stand apart from them. A length was chosen for a book.
    const rest: Row[] = isWaiting
      ? [{ type: 'listing', key: 'listing' }]
      : which !== 'listen' || lasting > 0
      ? []
      : others === 'none'
      ? books.length > 0
        ? [{ type: 'others', key: 'others' }]
        : []
      : others === 'loading'
      ? [
          { type: 'otherwise', key: 'otherwise' },
          { type: 'listing', key: 'listing' },
        ]
      : others.length === 0
      ? [{ type: 'noOthers', key: 'noOthers' }]
      : [{ type: 'otherwise', key: 'otherwise' }, ...listing(others, FIRST_FEW)];
    // Once there's something to show under them, there's no need for a page that says there's nothing.
    return [...lengths, ...(others === 'none' || lasting > 0 ? nothing : []), ...listing(books), ...rest];
  };
  const rows = kind === 'all' ? everything() : ofKind(kind);
  const longest = Math.min(24 * HOUR, Math.max(...(found.listen ?? NONE).map(({ item }) => item.seconds ?? 0), HOUR));
  const name = nameOf(term, by === 'subject' || isKindOfBook(term), [
    ...(found.read ?? NONE),
    ...(found.listen ?? NONE),
  ]);

  const renderRow = (row: Row) => {
    switch (row.type) {
      case 'best':
        return (
          <Appear rise={0}>
            <BestMatch best={row.best} side={side} author={name} />
          </Appear>
        );
      case 'shelf':
        return (
          <Appear rise={0}>
            <CardShelf
              items={row.items}
              name={NAME[row.kind]}
              icon={SIGN[row.kind]}
              onAll={() => chooseKind(row.kind)}
              piles={row.kind === 'comics'}
              square={row.kind === 'listen'}
              style={styles.shelf}
              testID={`found_${row.kind}`}
            />
          </Appear>
        );
      case 'heading':
        return (
          <ShelfName
            name={row.of === 'curated' ? 'On the curated lists' : NAME.articles}
            icon={row.of === 'curated' ? undefined : SIGN.articles}
            onAll={row.more ? () => chooseKind(row.of) : undefined}
            testID={`found_${row.of}`}
          />
        );
      case 'free':
        return <ShelfName name="Free to read and hear" testID="found_free" />;
      case 'entry':
        return <EntryRow entry={row.entry} />;
      case 'article':
        return <ArticleRow article={row.article} size={70} round={radius.m} onOpen={openArticle} />;
      case 'book':
      case 'recording': {
        const props = { book: row.book, open: opened.has(row.key), onOpen: open, author: name };
        const body = row.type === 'book' ? <BookFound {...props} /> : <RecordingFound {...props} longest={longest} />;
        // They fade in where their outlines were, without moving.
        return row.place < FIRST_FEW ? (
          <Appear delay={row.place * 45} rise={0}>
            {body}
          </Appear>
        ) : (
          body
        );
      }
      case 'edition':
        return <EditionRow item={row.item} />;
      case 'lengths':
        return (
          <ScrollView
            contentContainerStyle={styles.lengths}
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
          >
            {LASTING.map((option, i) => (
              <Chip
                key={option.title}
                title={option.title}
                selected={lasting === i}
                onPress={() => setLasting(i)}
                empty={i > 0 && !isUnsure && !(found.listen ?? NONE).some(({ item }) => lasts(item, i))}
                testID={`lasting_${i}`}
              />
            ))}
          </ScrollView>
        );
      case 'looking':
        return <Looking />;
      case 'listing':
        return <Listing square={kind === 'listen'} />;
      case 'others':
        return (
          <Press
            accessibilityLabel="Other recordings: music, podcasts and talks"
            accessibilityRole="button"
            onPress={findOthers}
            shrink={0.98}
            style={styles.others}
            testID="other_recordings"
          >
            <View style={styles.lines}>
              <Txt kind="heading">Other recordings</Txt>
              <Txt kind="label" tone="muted">
                Music, podcasts and talks
              </Txt>
            </View>
            <Icon name="chevron_down" size={20} color={colors.muted} />
          </Press>
        );
      case 'otherwise':
        return (
          <View style={styles.otherwise}>
            <Txt accessibilityRole="header" kind="title">
              Other recordings
            </Txt>
            <Txt kind="label" tone="muted">
              Music, podcasts and talks
            </Txt>
          </View>
        );
      case 'noOthers':
        return (
          <Txt kind="label" tone="muted" style={styles.noOthers}>
            There are no other recordings either.
          </Txt>
        );
      case 'nothing': {
        const mayBeHeard =
          /[\p{L}\p{N}]/u.test(term) &&
          by === 'any' &&
          others === 'none' &&
          (kind === 'all' || (kind === 'listen' && lasting === 0));
        return (
          <FullMessage
            icon="search"
            title={
              kind === 'all'
                ? 'Nothing found'
                : kind === 'curated'
                ? 'Not on the curated lists'
                : `No ${NAME[kind].toLowerCase()} found`
            }
            text={
              kind === 'listen' && lasting > 0
                ? 'None of these are that length. Try another.'
                : mayBeHeard
                ? 'There may be music, podcasts or talks.'
                : by === 'any'
                ? 'Try fewer words, or another spelling.'
                : undefined
            }
            action={mayBeHeard ? 'Other recordings' : by === 'any' ? undefined : 'Search everywhere'}
            onAction={mayBeHeard ? findOthers : () => runSearch(term)}
          />
        );
      }
    }
  };

  return (
    <>
      <FlashList
        contentContainerStyle={{ paddingBottom: bottom }}
        data={rows}
        extraData={[opened, longest, lasting, kind, others, waiting]}
        getItemType={row => (row.type === 'shelf' ? row.kind : row.type)}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={row => row.key}
        ListHeaderComponent={
          <>
            <SearchTop close={close} flush>
              <View style={styles.found}>
                <IconButton name="back" label="Back" filled onPress={back} testID="search_back" />
                <Txt
                  accessibilityRole="header"
                  kind="page"
                  numberOfLines={2}
                  style={[styles.term, { paddingTop: besideButtons(fontScale) }]}
                >
                  {name}
                </Txt>
              </View>
            </SearchTop>
            <ScrollView
              ref={kinds}
              // The last ones reach over the edge of a phone.
              onContentSizeChange={() => {
                if (kind === 'comics' || kind === 'articles') kinds.current?.scrollToEnd({ animated: false });
              }}
              accessibilityLabel="What to show"
              accessibilityRole="tablist"
              contentContainerStyle={styles.kinds}
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
            >
              {KINDS.filter(option => hasLists || option.kind !== 'curated').map(option => (
                <Chip
                  key={option.kind}
                  title={option.title}
                  selected={kind === option.kind}
                  onPress={() => chooseKind(option.kind)}
                  testID={`kind_${option.kind}`}
                />
              ))}
            </ScrollView>
          </>
        }
        // There are only a few shelves. Built before anyone scrolls, they don't hold it up.
        drawDistance={kind === 'all' ? ALL_OF_IT : undefined}
        onScroll={onScroll}
        renderItem={({ item }) => renderRow(item)}
        showsVerticalScrollIndicator={false}
        testID="search_results"
      />
      {shade}
    </>
  );
}

/** As many results as fit on a phone. They show one after another; the rest are simply there. */
const FIRST_FEW = 7;

const other = (side: Side): Side => (side === 'read' ? 'listen' : 'read');
const plural = (count: number, one: string) => `${count.toLocaleString('en')} ${one}${count === 1 ? '' : 's'}`;

const SMALL = /^(?:a|an|and|as|at|by|for|from|in|of|on|or|the|to|with)$/;

/** An author's name as the archive writes it, if that's what was typed; otherwise what was typed, as a title is written. */
function nameOf(term: string, isKind: boolean, books: readonly Edition[]): string {
  const typed = term.toLowerCase();
  const author = books.map(({ item }) => item.creator).find(creator => creator?.toLowerCase() === typed);
  if (author) return author;
  if (isKind || term !== typed) return headline(term);
  return headline(term.replace(/\S+/g, word => (SMALL.test(word) ? word : headline(word))));
}

/* ---- The best match ---- */

/** How wide its cover is. */
const acrossBest = (width: number, square: boolean) => Math.round(Math.min(width * (square ? 0.33 : 0.28), 180));

/** Under this, there's only room for the words on its buttons. */
const ROOM_FOR_ICONS = 186;
/** Under this, they're a little closer to the ends of the buttons. */
const ROOM_FOR_ALL = 204;

function BestMatch({ best, side, author }: { best: Best; side: Side; author: string }) {
  const { width, wide, fontScale } = useLayout();
  const cover = useRef<ViewInstance>(null);
  const item = best[side] ?? firstOf(best);
  const square = item.mediaType === 'audio';
  const across = acrossBest(width, square);
  const { read, listen } = best;
  const show = showOf(item.itemId);
  const pages = read?.pages && read.issues === undefined ? plural(read.pages, 'page') : null;
  const length = listen?.seconds ? formatLength(listen.seconds) : null;
  const facts =
    read && listen
      ? [pages, length]
      : [kindName(item), item.issues !== undefined ? countOf(item) : show ? item.creator : pages ?? length];
  const words = width - space.l * 2 - BEST_GAP - across;
  const icons = words >= ROOM_FOR_ICONS * fontScale || !(read && listen);
  const act = [styles.act, words < ROOM_FOR_ALL * fontScale && styles.actClose];
  const readButton = read ? (
    <Button
      key="read"
      icon={icons ? 'book' : undefined}
      title="Read"
      quiet={side === 'listen' && !!listen}
      onPress={() => readOn(read)}
      style={act}
      testID="best_read"
    />
  ) : null;
  const listenButton = listen ? (
    <ListenButton key="listen" item={listen} icon={icons} quiet={!!read && side === 'read'} style={act} />
  ) : null;
  return (
    <View style={[styles.best, wide && styles.bestWide]}>
      <Press
        accessibilityLabel={bookLabel(item)}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        testID="best_match"
      >
        <Cover
          box={cover}
          uri={item.coverArt}
          width={across}
          height={square ? across : Math.round(across * 1.46)}
          mediaType={item.mediaType}
          title={item.title}
          creator={item.creator}
          round={square ? SOFT : SHARP}
          signed
          shadow
        />
      </Press>
      <View style={styles.bestWords}>
        <Txt kind="title" numberOfLines={3}>
          {item.title}
        </Txt>
        {item.creator && !show && !sameAuthor(item.creator, author) ? (
          <Txt kind="label" tone="muted" numberOfLines={1}>
            {item.creator}
          </Txt>
        ) : null}
        {read && listen ? (
          <Txt kind="label" tone="muted" numberOfLines={2}>
            Book and audiobook
          </Txt>
        ) : null}
        {facts.some(Boolean) ? (
          <Txt kind="label" tone="muted" numberOfLines={2}>
            {facts.filter(Boolean).join(' · ')}
          </Txt>
        ) : null}
        <View style={styles.acts}>{side === 'listen' ? [listenButton, readButton] : [readButton, listenButton]}</View>
      </View>
    </View>
  );
}

function ListenButton({
  item,
  icon,
  quiet,
  style,
}: {
  item: Item;
  icon: boolean;
  quiet: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const current = useCurrentTrack()?.itemId === item.itemId;
  const isPlaying = usePlayer(s => s.playing) && current;
  const [starting, setStarting] = useState(false);
  return (
    <Button
      icon={icon ? (isPlaying ? 'pause' : 'audio') : undefined}
      title={isPlaying ? 'Pause' : 'Listen'}
      quiet={quiet}
      loading={starting}
      onPress={() => {
        if (isPlaying) return Player.pause();
        setStarting(true);
        playNow(item).finally(() => setStarting(false));
      }}
      style={[style, icon ? styles.listenIcon : styles.listen]}
      testID="best_listen"
    />
  );
}

/* ---- One kind ---- */

interface FoundProps {
  book: Edition;
  /** Its other editions are shown below it. */
  open: boolean;
  onOpen: (key: string) => void;
  /** Whose books these are, when that's what was looked for. It needn't be said again in every row. */
  author: string;
}

/** A second name beside the one that was looked for is seldom more than a cataloguer's note. */
const sameAuthor = (creator: string | null, author: string) =>
  !!creator && creator.toLowerCase().includes(author.toLowerCase());

const aboutBook = (item: Item, author: string) =>
  [
    sameAuthor(item.creator, author) ? null : item.creator,
    item.issues === undefined ? item.year : countOf(item),
    item.pages && item.issues === undefined ? `${item.pages} pages` : null,
  ]
    .filter(Boolean)
    .join(' · ');

function More({ book, open, onOpen, what }: FoundProps & { what: string }) {
  const count = book.others.length;
  if (count === 0) return null;
  return (
    <Press
      accessibilityLabel={`${plural(count, `more ${what}`)} of ${book.item.title}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      hitSlop={{ top: 9, bottom: 9 }}
      onPress={() => onOpen(book.item.itemId)}
      style={styles.more}
      testID="more_editions"
    >
      <Txt kind="label" tone="accent" style={styles.strong}>
        {open ? 'Show fewer' : plural(count, `more ${what}`)}
      </Txt>
    </Press>
  );
}

const BookFound = memo(function BookFound(props: FoundProps) {
  const { item } = props.book;
  const about = aboutBook(item, props.author);
  const cover = useRef<ViewInstance>(null);
  return (
    <Press
      accessibilityLabel={`${bookLabel(item)}${item.year ? `, ${item.year}` : ''}`}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={styles.row}
      testID="search_result"
    >
      <Cover box={cover} uri={item.coverArt} width={62} height={91} mediaType={item.mediaType} round={6} />
      <View style={styles.lines}>
        <Txt kind="item" numberOfLines={2}>
          {item.title}
        </Txt>
        {about ? (
          <Txt kind="label" tone="muted" numberOfLines={1}>
            {about}
          </Txt>
        ) : null}
        <More {...props} what="edition" />
      </View>
      <Bookmark item={item} />
    </Press>
  );
});

const RecordingFound = memo(function RecordingFound({ longest, ...props }: FoundProps & { longest: number }) {
  const { item } = props.book;
  const colors = useColors();
  const cover = useRef<ViewInstance>(null);
  const length = item.seconds ? formatLength(item.seconds) : null;
  return (
    <Press
      accessibilityLabel={[bookLabel(item), length].filter(Boolean).join(', ')}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={styles.row}
      testID="search_result"
    >
      <Cover box={cover} uri={item.coverArt} width={64} height={64} mediaType="audio" round={16} />
      <View style={styles.lines}>
        <Txt kind="item" numberOfLines={2}>
          {item.title}
        </Txt>
        {item.creator && item.creator !== props.author ? (
          <Txt kind="label" tone="muted" numberOfLines={1}>
            {item.creator}
          </Txt>
        ) : null}
        {item.seconds && length ? (
          <View style={styles.length}>
            <View
              style={[
                styles.lengthBar,
                {
                  backgroundColor: colors.accent,
                  width: Math.max(5, (Math.min(item.seconds, longest) / longest) * 104),
                },
              ]}
            />
            <Txt kind="small" tone="muted">
              {length}
            </Txt>
          </View>
        ) : null}
        <More {...props} what="reading" />
      </View>
      <PlayButton item={item} size={48} quiet testID="row_play" />
    </Press>
  );
});

/** Another edition or recording of the book above it. */
function EditionRow({ item }: { item: Item }) {
  const cover = useRef<ViewInstance>(null);
  const audio = item.mediaType === 'audio';
  return (
    <Press
      accessibilityLabel={[bookLabel(item), item.year, item.seconds ? formatLength(item.seconds) : null]
        .filter(Boolean)
        .join(', ')}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={[styles.row, styles.edition]}
      testID="edition"
    >
      <Cover
        box={cover}
        uri={item.coverArt}
        width={44}
        height={audio ? 44 : 64}
        mediaType={item.mediaType}
        round={audio ? 10 : 5}
      />
      <View style={styles.lines}>
        <Txt kind="item" numberOfLines={2}>
          {item.title}
        </Txt>
        <Txt kind="small" tone="muted" numberOfLines={1}>
          {audio ? (item.seconds ? formatLength(item.seconds) : item.creator) : aboutBook(item, item.creator ?? '')}
        </Txt>
      </View>
      {audio ? <PlayButton item={item} size={48} quiet testID="row_play" /> : <Bookmark item={item} />}
    </Press>
  );
}

function Bookmark({ item }: { item: Item }) {
  const colors = useColors();
  const loved = useIsLoved(item.itemId);
  return (
    <IconButton
      name={loved ? 'bookmark_filled' : 'bookmark'}
      label={loved ? `Take the bookmark off ${item.title}` : `Bookmark ${item.title}`}
      color={loved ? colors.accent : colors.muted}
      onPress={() => setLoved(item, !loved)}
      selected={loved}
      testID="row_bookmark"
    >
      <Burst on={loved} colors={[colors.primary, colors.accent]} reach={26} />
    </IconButton>
  );
}

/** The shape of a page on its way: a cover with words beside it, and a shelf. */
function Looking() {
  const { width, wide } = useLayout();
  const across = acrossBest(width, false);
  return (
    <View accessibilityLabel="Searching" accessible>
      <View style={[styles.best, wide && styles.bestWide]}>
        <Skeleton style={{ width: across, height: Math.round(across * 1.46), borderRadius: SHARP }} />
        <View style={[styles.lookingLines, styles.lookingBest]}>
          <Skeleton style={styles.lookingTitle} />
          <Skeleton style={styles.lookingAuthor} />
          <Skeleton style={styles.lookingButton} />
        </View>
      </View>
      <CardShelf items={null} name={NAME.read} icon={SIGN.read} style={styles.shelf} testID="looking" />
    </View>
  );
}

/** Rows as high as they'll be. */
const Listing = ({ square }: { square: boolean }) => (
  <View accessibilityLabel="Searching" accessible>
    {[1, 2, 3, 4, 5].map(i => (
      <View key={i} style={styles.row}>
        <Skeleton style={square ? styles.lookingRecording : styles.lookingBook} />
        <View style={styles.lookingLines}>
          <Skeleton style={styles.lookingTitle} />
          <Skeleton style={styles.lookingAuthor} />
        </View>
      </View>
    ))}
  </View>
);

const BEST_GAP = 18;

const styles = StyleSheet.create({
  strong: { fontWeight: '600' },
  /** The arrow is level with the cross. */
  found: { flexDirection: 'row', gap: space.s, marginLeft: space.m - space.l },
  term: { flex: 1, marginRight: 52 },
  kinds: { gap: space.s, paddingHorizontal: space.l, paddingVertical: space.gutter },
  lengths: { gap: space.s, paddingHorizontal: space.l, paddingBottom: space.m },
  shelf: { paddingBottom: space.s },
  best: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: BEST_GAP,
    paddingHorizontal: space.l,
    paddingTop: space.xs,
    paddingBottom: space.gutter,
  },
  bestWide: { maxWidth: 620 },
  bestWords: { flex: 1, gap: 5 },
  acts: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, marginTop: space.s },
  act: { minHeight: 46, paddingHorizontal: 13, gap: 7 },
  actClose: { paddingHorizontal: 11, gap: 6 },
  // As wide with "Pause" on it.
  listen: { minWidth: 76 },
  listenIcon: { minWidth: 94 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
    paddingLeft: space.l,
    paddingRight: space.gutter,
    paddingVertical: 8,
  },
  lines: { flex: 1, gap: 4 },
  more: { alignSelf: 'flex-start', minHeight: 30, justifyContent: 'center' },
  length: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 3 },
  lengthBar: { height: 5, borderRadius: 3 },
  others: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    marginTop: space.m,
    paddingHorizontal: space.l,
  },
  otherwise: { gap: 2, paddingHorizontal: space.l, paddingTop: space.l, paddingBottom: space.s },
  noOthers: { paddingHorizontal: space.l, paddingTop: space.l },
  edition: { paddingLeft: 44 },
  lookingBook: { width: 62, height: 91, borderRadius: 6 },
  lookingRecording: { width: 64, height: 64, borderRadius: radius.m },
  lookingLines: { flex: 1, gap: 10 },
  lookingBest: { gap: 10 },
  lookingButton: { height: 46, width: 104, borderRadius: radius.pill, marginTop: space.s },
  lookingTitle: { height: 18, width: '80%', borderRadius: 6 },
  lookingAuthor: { height: 14, width: '45%', borderRadius: 6 },
});
