import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Image, ScrollView, StyleSheet, View, type ViewInstance } from 'react-native';
import { getArticle, useArticles, type Article } from '../data/articles';
import { isDoneItem, useDone } from '../data/completed';
import { entryLabel, KIND, lightOf, pictureFor } from '../data/entryLook';
import { useCopies, type Placed } from '../data/lists';
import { useOpened, useProgress } from '../data/library';
import { coverUrl, isAudioType } from '../data/mappers';
import { shelvesOf } from '../data/shelves';
import { MONTHS } from '../data/text';
import type { Item } from '../data/types';
import { openArticle } from '../nav/actions';
import { openDay, useToday } from '../state/articles';
import { setFrontBook } from '../state/book';
import { useHomeSections, useHomeUpkeep } from '../state/home';
import { useLists } from '../state/lists';
import { pickAnother, useDate, usePicks, type Slot } from '../state/picks';
import { heardOf, usePlayer } from '../state/player';
import { readOn } from '../state/start';
import { CoverTheme, radius, space, type, useColors, useLayout } from '../theme';
import { subjectFor, subjectLook } from '../theme/subjects';
import { ArticleRow } from '../ui/ArticleRow';
import { Icon, Skeleton, Txt } from '../ui/base';
import { bookLabel } from '../ui/book';
import { BookmarkedShelf } from '../ui/Bookmarked';
import { bookmarkIcon, bookmarkLabel } from '../ui/BookmarkButton';
import { cardTitleSize } from '../ui/cardTitle';
import { Cover } from '../ui/Cover';
import { useDockSpace, usePane } from '../ui/dock';
import { CuratedBadge, CuratedSign } from '../ui/Curated';
import { EntryCover, keepEntry, OnCard, Score } from '../ui/entry';
import { growPart } from '../ui/HomeHead';
import { ShelfName } from '../ui/ShelfName';
import { growArticle, openBook, showEntry } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { TOP_LIGHT } from '../ui/Lights';
import { Press } from '../ui/motion';
import { PlayButton } from '../ui/PlayButton';
import { Screen, useClockShade } from '../ui/screen';
import { placeWords } from '../ui/Shelf';
import { HomeTop } from '../ui/Side';
import { Sign } from '../ui/SubjectArt';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const sayDate = (now: Date) => `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`;

/** How many of the day's articles are listed. The rest are behind their name. */
const LISTED = 4;
/** How many of the last things opened are looked through for one to go on with. */
const LOOK_BACK = 12;
/** On a tablet the tiles don't get wider than this. */
const WIDEST = 720;

/** What to do with the day: go on with something, or begin one of a few things that change at midnight. */
export function TodayScreen() {
  useHomeUpkeep();
  const bottom = useDockSpace();
  const width = Math.min(usePane(), WIDEST) - space.l * 2;
  const { fontScale } = useLayout();
  const { where, trouble } = useLists();
  const date = useDate();
  const { film, book, listen, essay } = usePicks(date);
  const { ids } = useToday();
  const articles = useArticles(ids);
  const sections = useHomeSections();
  const { shade, onScroll } = useClockShade();
  const done = useDone();
  const last = useOpened(LOOK_BACK).find(item => !isDoneItem(done, item));

  // Without the lists, and until it's known which of their books were recorded, the app has something to offer.
  const own = useMemo(() => {
    const oneOf = (items: readonly Item[]) => items[date % Math.max(1, items.length)] as Item | undefined;
    return {
      read: oneOf(shelvesOf(sections, 'read', done).front),
      listen: oneOf(shelvesOf(sections, 'listen', done).front),
    };
  }, [date, done, sections]);

  const light = film ?? book ?? essay;
  const key = light?.id ?? own.read?.itemId;
  const picture = light ? lightOf(light).picture : own.read?.coverArt;
  useFocusEffect(
    useCallback(() => {
      openDay();
      if (key) setFrontBook({ key, picture });
    }, [key, picture]),
  );

  const [first, ...others] = articles;
  const half = (width - GAP) / 2;
  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottom }}
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        testID="today"
      >
        <Glow height={TOP_LIGHT} />
        <HomeTop />
        <Txt accessibilityRole="header" kind="page" style={styles.date}>
          {sayDate(new Date())}
        </Txt>
        <View style={[styles.tiles, { width }]}>
          {last ? <GoOn item={last} /> : null}
          {film ? <FilmTile entry={film} width={width} /> : null}
          {where === 'coming' && !trouble ? (
            <Skeleton style={[styles.tile, { height: filmHeight(posterWidth(width, fontScale)) }]} />
          ) : null}
          <View style={styles.pair}>
            {book ? (
              <SmallTile entry={book} slot="book" width={half} />
            ) : own.read ? (
              <ItemTile item={own.read} width={half} />
            ) : null}
            {listen ? (
              <SmallTile entry={listen} slot="listen" width={half} />
            ) : own.listen ? (
              <ItemTile item={own.listen} width={half} />
            ) : null}
          </View>
          {essay ? <EssayTile entry={essay} width={width} /> : null}
          {!essay && first ? <ArticleTile article={first} width={width} /> : null}
        </View>
        <BookmarkedShelf style={styles.shelf} />
        {articles.length > 0 ? (
          <View style={styles.shelf}>
            <ShelfName
              name="Today’s articles"
              count={String(articles.length)}
              onAll={card => growPart('Articles', card)}
              testID="today_articles"
            />
            {(essay ? articles : others).slice(0, LISTED).map(article => (
              <ArticleRow key={article.id} article={article} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      {shade}
    </Screen>
  );
}

const GAP = 12;

/** What was open last, to go on with. */
function GoOn({ item }: { item: Item }) {
  const colors = useColors();
  const cover = useRef<ViewInstance>(null);
  const audio = isAudioType(item.mediaType);
  const progress = useProgress();
  // Where you are is written down when playing stops, and looked up again then.
  usePlayer(s => s.playing);
  const heard = audio ? heardOf(item.itemId) : null;
  const part = audio ? heard?.part ?? 0 : progress.get(item.itemId) ?? 0;
  const words = part > 0 ? `${placeWords('started', part, heard?.left)}${audio ? '' : ' read'}` : item.creator;
  return (
    <View style={[styles.tile, styles.goOn, { backgroundColor: colors.dark ? '#FFFFFF17' : '#0000000F' }]}>
      <Press
        accessibilityHint="Opens its page"
        accessibilityLabel={`${bookLabel(item)}, ${words}`}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        shrink={0.98}
        style={styles.goOnBook}
        testID="go_on_book"
      >
        <Cover
          box={cover}
          uri={item.coverArt}
          width={audio ? 58 : 42}
          height={58}
          mediaType={item.mediaType}
          title={item.title}
          round={audio ? 12 : 6}
        />
        <View style={styles.flex}>
          <Txt kind="heading" numberOfLines={1}>
            {item.title}
          </Txt>
          <Txt kind="label" numberOfLines={1} tone="muted" style={styles.under}>
            {words}
          </Txt>
        </View>
      </Press>
      {audio ? (
        <PlayButton item={item} size={52} testID="go_on" />
      ) : (
        <OnCard icon="book" label="Read on" filled size={52} onPress={() => readOn(item, cover)} testID="go_on" />
      )}
    </View>
  );
}

/** A tile in the colour of what's on it. */
function Ground({ entry, children }: { entry: Placed; children: React.ReactNode }) {
  const { key, picture } = lightOf(entry);
  return (
    <CoverTheme itemId={key} cover={picture}>
      <Painted>{children}</Painted>
    </CoverTheme>
  );
}

function Painted({ children }: { children: React.ReactNode }) {
  const { glow } = useColors();
  return <View style={[styles.tile, { backgroundColor: glow }]}>{children}</View>;
}

/** Beside larger letters there's less room for the poster. */
const posterWidth = (width: number, fontScale: number) =>
  Math.round(Math.min(width * (fontScale > 1.3 ? 0.28 : 0.37), 210));
const filmHeight = (poster: number) => Math.round(poster * KIND.film.shape) + 2 * 14;

/** What to watch today, to keep for later or to change for something else. */
function FilmTile({ entry, width }: { entry: Placed; width: number }) {
  const { fontScale } = useLayout();
  const poster = posterWidth(width, fontScale);
  const cover = useRef<ViewInstance>(null);
  const open = () => showEntry(entry, cover);
  return (
    <Ground entry={entry}>
      <View style={styles.film}>
        <Press
          accessibilityLabel={entryLabel(entry)}
          accessibilityRole="button"
          onPress={open}
          shrink={0.97}
          testID="today_film"
        >
          <EntryCover box={cover} entry={entry} width={poster} />
        </Press>
        <View style={styles.filmWords}>
          <Press accessible={false} onPress={open} shrink={1}>
            <View style={styles.what}>
              <Txt kind="label">{KIND[entry.kind].name}</Txt>
              <CuratedBadge />
            </View>
            <Txt kind="title" maxFontSizeMultiplier={1.4} numberOfLines={3} style={styles.filmTitle}>
              {entry.title}
            </Txt>
            <Txt kind="label" maxFontSizeMultiplier={1.5} numberOfLines={2} style={styles.under}>
              {[entry.year, entry.section].filter(Boolean).join(' · ')}
            </Txt>
            <View style={styles.under}>
              <Score entry={entry} />
            </View>
          </Press>
          <View style={styles.buttons}>
            <Buttons entry={entry} slot="film" />
          </View>
        </View>
      </View>
    </Ground>
  );
}

function Buttons({ entry, slot }: { entry: Placed; slot: Slot }) {
  const { title, kind, kept } = entry;
  return (
    <>
      <OnCard
        icon={bookmarkIcon(kept)}
        label={bookmarkLabel(kept, title)}
        selected={kept}
        onPress={() => keepEntry(entry)}
        testID={`${slot}_next`}
      />
      <OnCard
        icon="shuffle"
        label={slot === 'film' ? 'Something else to watch' : `Another ${KIND[kind].name.toLowerCase()}`}
        onPress={() => pickAnother(slot)}
        testID={`${slot}_another`}
      />
    </>
  );
}

const COVER = { book: 118, listen: 118 };
/** Two lines of title and one of author. */
const WORDS = 2 * type.heading.lineHeight + type.small.lineHeight + 4;

/** A recording's own cover, which turns into that of the book on its page. */
const SQUARE = (pictured: Placed) => ({ cover: { uri: pictureFor(pictured), round: radius.l } });

/** The book of the day, or what to listen to. */
function SmallTile({ entry, slot, width }: { entry: Placed; slot: 'book' | 'listen'; width: number }) {
  const { title, creator } = entry;
  const name = slot === 'book' ? KIND[entry.kind].name : 'Audiobook';
  const cover = useRef<ViewInstance>(null);
  // The cover of a book is too tall for a recording, which has a square one of its own.
  const recording = useCopies(entry.id)?.listen;
  const own = slot === 'listen' ? pictureFor(entry) : null;
  // It's on the page that this opens, and has to be here by then.
  useEffect(() => {
    if (own) Image.prefetch(own).catch(() => {});
  }, [own]);
  const pictured =
    slot === 'listen' && recording ? { ...entry, id: recording, colour: null, cover: coverUrl(recording) } : entry;
  return (
    <View style={{ width }}>
      <Ground entry={pictured}>
        <Press
          accessibilityLabel={`${name} for today. ${entryLabel(entry)}`}
          accessibilityRole="button"
          onPress={() => showEntry(entry, cover, slot === 'listen' ? SQUARE(pictured) : undefined)}
          shrink={0.97}
          style={styles.small}
          testID={`today_${slot}`}
        >
          <TileName name={name} curated />
          <View style={styles.smallCover}>
            {slot === 'book' ? (
              <EntryCover
                box={cover}
                entry={entry}
                width={Math.round(COVER.book / 1.48)}
                height={COVER.book}
                round={radius.s}
              />
            ) : (
              <EntryCover box={cover} entry={pictured} width={COVER.listen} height={COVER.listen} round={radius.l} />
            )}
          </View>
          <TileWords title={title} line={creator} />
        </Press>
        <View style={styles.corner}>
          <OnCard
            icon="shuffle"
            label={`Another ${slot === 'book' ? 'book' : 'audiobook'}`}
            onPress={() => pickAnother(slot)}
            size={40}
            testID={`${slot}_another`}
          />
        </View>
      </Ground>
    </View>
  );
}

/** A book the app offers by itself. */
function ItemTile({ item, width }: { item: Item; width: number }) {
  const cover = useRef<ViewInstance>(null);
  const audio = isAudioType(item.mediaType);
  const name = audio ? 'Audiobook' : 'Book';
  return (
    <View style={{ width }}>
      <CoverTheme itemId={item.itemId} cover={item.coverArt}>
        <Painted>
          <Press
            accessibilityLabel={`${name} for today. ${bookLabel(item)}`}
            accessibilityRole="button"
            onPress={() => openBook(item, cover)}
            shrink={0.97}
            style={styles.small}
            testID={audio ? 'today_listen' : 'today_book'}
          >
            <TileName name={name} />
            <View style={styles.smallCover}>
              <Cover
                box={cover}
                uri={item.coverArt}
                width={audio ? COVER.listen : Math.round(COVER.book / 1.46)}
                height={audio ? COVER.listen : COVER.book}
                mediaType={item.mediaType}
                title={item.title}
                creator={item.creator}
                round={audio ? radius.l : radius.s}
              />
            </View>
            <TileWords title={item.title} line={item.creator} />
          </Press>
        </Painted>
      </CoverTheme>
    </View>
  );
}

const TileName = ({ name, curated }: { name: string; curated?: boolean }) => {
  const { text } = useColors();
  return (
    <View style={styles.tileName}>
      <Txt kind="label" maxFontSizeMultiplier={curated ? 1.2 : 1.4} numberOfLines={1} style={styles.shrinks}>
        {name}
      </Txt>
      {curated ? <CuratedSign color={text} /> : null}
    </View>
  );
};

/** They take the same room whatever is in them, so two tiles end together, and the next book doesn't move the page. */
const TileWords = ({ title, line }: { title: string; line: string | null }) => (
  <View style={[styles.tileWords, { height: WORDS * Math.min(useLayout().fontScale, 1.4) }]}>
    <Txt kind="heading" maxFontSizeMultiplier={1.4} numberOfLines={2}>
      {title}
    </Txt>
    <Txt kind="small" maxFontSizeMultiplier={1.4} numberOfLines={1}>
      {line ?? ' '}
    </Txt>
  </View>
);

/** The essay of the day, on paper in the colour of its subject. */
function EssayTile({ entry, width }: { entry: Placed; width: number }) {
  return (
    <PaperTile
      id={entry.id}
      name="Essay"
      curated
      title={entry.title}
      line={entry.creator ?? entry.section}
      subject={subjectFor(entry.section)}
      width={width}
    >
      <Press
        accessibilityLabel="Another essay"
        accessibilityRole="button"
        onPress={() => pickAnother('essay')}
        shrink={0.86}
        style={styles.paperButton}
        testID="essay_another"
      >
        <Icon name="shuffle" size={22} color={subjectLook(subjectFor(entry.section)).ink} />
      </Press>
    </PaperTile>
  );
}

function ArticleTile({ article, width }: { article: Article; width: number }) {
  return (
    <PaperTile
      id={article.id}
      name="Article"
      title={article.title}
      line={article.source}
      subject={article.subject}
      width={width}
    />
  );
}

function PaperTile({
  id,
  name,
  curated,
  title,
  line,
  subject,
  width,
  children,
}: {
  /** Of the article. */
  id: string;
  name: string;
  curated?: boolean;
  title: string;
  line: string;
  subject: Article['subject'];
  width: number;
  children?: React.ReactNode;
}) {
  const { fontScale } = useLayout();
  const { ground, ink, tint } = subjectLook(subject);
  // The sign stands beside the words, and never behind them.
  const { size, lines } = cardTitleSize(title, width - 22 - BESIDE, Math.min(fontScale, 1.3));
  const fitting = Math.min(size, 38);
  const box = useRef<ViewInstance>(null);
  const face = (
    <>
      <View style={styles.paperSign}>
        <Sign subject={subject} size={150} color={tint} />
      </View>
      <View style={styles.what}>
        <Txt kind="label" maxFontSizeMultiplier={1.3} style={[styles.strong, { color: ink }]}>
          {name}
        </Txt>
        {curated ? <CuratedBadge ink={ink} /> : null}
      </View>
      <Txt
        kind="display"
        maxFontSizeMultiplier={1.3}
        numberOfLines={lines}
        style={[styles.paperTitle, { color: ink, fontSize: fitting, lineHeight: Math.round(fitting * 1.1) }]}
      >
        {title}
      </Txt>
      <Txt kind="label" maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.paperLine, { color: ink }]}>
        {line}
      </Txt>
    </>
  );
  const card = { box, face: <View style={styles.paper}>{face}</View> };
  const open = () => growArticle(getArticle(id), card, () => openArticle(id));
  return (
    <View ref={box} collapsable={false}>
      <Press
        accessibilityLabel={`${name} for today. ${title}, ${line}`}
        accessibilityRole="button"
        onPress={open}
        shrink={0.98}
        style={[styles.tile, styles.paper, { backgroundColor: ground }]}
        testID="today_essay"
      >
        {face}
      </Press>
      {children}
    </View>
  );
}

/** How much room the sign on a tile of paper takes. */
const BESIDE = 118;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  strong: { fontWeight: '600' },
  under: { marginTop: 4 },
  date: { paddingHorizontal: space.l, paddingTop: 6, paddingBottom: space.m },
  tiles: { gap: GAP, marginHorizontal: space.l, alignSelf: 'center' },
  tile: { borderRadius: 26, overflow: 'hidden' },
  goOn: { flexDirection: 'row', alignItems: 'center', paddingRight: 14, minHeight: 82 },
  goOnBook: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, paddingLeft: 16 },
  film: { flexDirection: 'row', gap: 16, padding: 14 },
  filmWords: { flex: 1, justifyContent: 'space-between', gap: space.m, paddingVertical: 2 },
  filmTitle: { fontSize: 24, lineHeight: 28, marginTop: 3 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  pair: { flexDirection: 'row', gap: GAP },
  small: { paddingTop: 14, paddingBottom: 15 },
  what: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  tileName: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 16, paddingRight: 52 },
  shrinks: { flexShrink: 1 },
  smallCover: { height: COVER.book, marginTop: 14, alignItems: 'center', justifyContent: 'center' },
  tileWords: { paddingHorizontal: 16, marginTop: 12, gap: 1 },
  corner: { position: 'absolute', top: 7, right: 8 },
  paper: { padding: 22, paddingBottom: 20, minHeight: 168 },
  paperSign: { position: 'absolute', right: -38, bottom: -44, opacity: 0.9 },
  paperTitle: { marginTop: 8, marginRight: BESIDE - 22, fontWeight: '800', letterSpacing: -0.9 },
  paperLine: { marginTop: 10, marginRight: BESIDE - 22, fontWeight: '500' },
  paperButton: {
    position: 'absolute',
    top: 8,
    right: 10,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shelf: { marginTop: 22 },
});
