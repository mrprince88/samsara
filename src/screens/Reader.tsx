import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getValue, setValue } from '../data/db';
import type { Contents } from '../data/epub';
import { wordsToFind, type Find } from '../data/find';
import { getDetail, getFile, getOnlineCopy, isLeftAtEnd, keptPage, keepPage } from '../data/library';
import type { Highlight } from '../data/highlights';
import {
  boxesOn,
  keepScans,
  LentBookError,
  loadScans,
  pageText,
  paragraphsOf,
  streamable,
  type Box,
  type Scan,
  type Scans,
} from '../data/scans';
import {
  aloudOfScan,
  fillIn,
  loadScanText,
  loadSomePages,
  inHindi,
  loadTextOfPdf,
  ownWords,
  pageAt,
  startOf,
  type ScanText,
} from '../data/scanText';
import { formatSize } from '../data/text';
import type { BookFile, ItemDetail } from '../data/types';
import { navigationRef } from '../nav/actions';
import type { LookAt, Route } from '../nav/types';
import { Device, Downloads, PdfView } from '../native';
import { readAloud, readOn, useIsAloud, type AloudBook } from '../state/aloud';
import { isFlowing, startDownload, useDownload } from '../state/downloads';
import { finishBook } from '../state/finished';
import { clearMessage, showMessage } from '../state/messages';
import { usePlayer } from '../state/player';
import type { HeardAt } from '../state/together';
import { CoverTheme, radius, space, useColors, useIsDark } from '../theme';
import { Button, FullMessage, IconButton, TextButton, Txt } from '../ui/base';
import type { Seen } from '../ui/BookBlock';
import { BookSheet, HighlightList } from '../ui/BookSheet';
import { DownloadButton } from '../ui/DownloadButton';
import { FromHere } from '../ui/FromHere';
import { HighlightBar, NotePage, useHighlighting } from '../ui/Highlighting';
import { MiniPlayer } from '../ui/MiniPlayer';
import { Opening } from '../ui/Opening';
import { Dialog } from '../ui/overlay';
import { Pages } from '../ui/Pages';
import { TextSettings, usePaper } from '../ui/reading';
import { Screen, TopBar } from '../ui/screen';
import { SearchInside, SearchNote, useLit } from '../ui/SearchInside';
import { isScreenReaderOn } from '../ui/voice';
import { EpubReader } from './EpubReader';
import { PageText, type TextOfPage } from './PageText';

/** Reads the copy on the device if there is one, straight from the archive if that's possible, or downloads it. */
export function ReaderScreen() {
  const { fileId } = useRoute<Route<'Reader'>>().params;
  // Listening leads to another book's page through the same screen.
  return (
    <Pages>
      <Opened key={fileId} />
    </Pages>
  );
}

function Opened() {
  const { fileId, itemId, heard, look } = useRoute<Route<'Reader'>>().params;
  const [cover] = useState(() => getFile(fileId)?.coverArt);
  // Its colours have to be seen on the paper, whatever the rest of the app is like.
  const { dark } = usePaper();
  return (
    <CoverTheme itemId={itemId ?? fileId} cover={cover} dark={dark}>
      <Copy fileId={fileId} itemId={itemId} heard={heard} look={look} />
    </CoverTheme>
  );
}

function Copy({ fileId, itemId, heard, look }: { fileId: string; itemId?: string; heard?: HeardAt; look?: LookAt }) {
  const download = useDownload(fileId);
  const [file] = useState(() => getFile(fileId));
  const [detail] = useState(() => (itemId ? getDetail(itemId, fileId) : null));
  // Settled on arrival: a download that finishes mustn't pull the page out from under the reader.
  const [stream] = useState(() => (detail && download?.status !== 'COMPLETED' ? streamable(detail, file) : null));
  const missing = download === undefined && !stream;

  useEffect(() => {
    if (missing && file) startDownload(file);
    // Only on arrival: cancelling the download must not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (detail && stream === 'scans') return <ScanReader detail={detail} fileId={fileId} file={file} />;
  if (detail && file && stream === 'text') {
    return (
      <EpubReader
        fileId={fileId}
        itemId={detail.itemId}
        heard={heard}
        look={look}
        uri={getOnlineCopy(file).url}
        title={detail.title}
        author={detail.creator}
        cover={detail.coverArt}
        onOnline={() => openOnline(detail.itemId, fileId)}
      />
    );
  }
  if (download?.status === 'COMPLETED') {
    return isFlowing(download) ? (
      <EpubReader
        fileId={fileId}
        itemId={download.request.itemId}
        heard={heard}
        look={look}
        uri={download.uri}
        title={download.request.itemTitle}
        author={download.request.creator}
        cover={file?.coverArt}
      />
    ) : (
      <PdfReader
        fileId={fileId}
        itemId={download.request.itemId}
        uri={download.uri}
        title={getDetail(download.request.itemId, fileId)?.title ?? download.request.itemTitle}
      />
    );
  }
  return (
    <Screen>
      <TopBar title={download?.request.itemTitle ?? file?.itemTitle} />
      {!file && !download ? (
        <FullMessage icon="files" title="This file isn't there" text="Open the book again to refresh its files." />
      ) : (
        <Fetching fileId={fileId} />
      )}
    </Screen>
  );
}

/** Archive.org's own reader, for the few books that won't open in this one. */
const openOnline = (itemId: string, fileId: string) =>
  navigationRef.dispatch(StackActions.replace('OnlineReader', { itemId, fileId }));

/** Scanned pages, each fetched as it's reached. Nothing has to be downloaded first. */
function ScanReader({ detail, fileId, file }: { detail: ItemDetail; fileId: string; file: BookFile | null }) {
  const [scans, setScans] = useState<Scans | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { itemId } = detail;

  useEffect(() => {
    let current = true;
    setFailed(false);
    loadScans(detail)
      .then(list => {
        if (!current) return;
        setScans(list);
        // So that it opens at once next time.
        requestIdleCallback(() => keepScans(detail, list));
      })
      .catch(error => {
        if (!current) return;
        if (error instanceof LentBookError) openOnline(itemId, fileId);
        else setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [detail, itemId, fileId, attempt]);

  const readText = useCallback(
    async (page: number) => ({
      pages: scans!.pages.length,
      paragraphs: await pageText(detail, scans!.numbers[page - 1]),
      recognised: true,
    }),
    [detail, scans],
  );

  const loadWhole = useCallback(() => loadScanText(detail, scans!), [detail, scans]);
  const loadSome = useCallback((page: number) => loadSomePages(detail, scans!, page), [detail, scans]);
  const locate = useCallback(
    async (page: number, words: string) => (scans ? boxesOn(detail, scans.numbers[page - 1], words) : []),
    [detail, scans],
  );

  return (
    <PagesScreen
      fileId={fileId}
      title={detail.title}
      readText={scans ? readText : undefined}
      loadWhole={loadWhole}
      loadSome={loadSome}
      locate={locate}
      itemId={itemId}
      scans={scans?.pages}
      right={file ? <DownloadButton fileId={fileId} file={file} title={detail.title} /> : null}
      message={
        failed ? (
          <FullMessage
            icon="book"
            title="The pages won't load"
            text="Check your connection, or read it on archive.org instead."
            action="Try again"
            onAction={() => setAttempt(n => n + 1)}
            second="Open archive.org"
            onSecond={() => openOnline(itemId, fileId)}
          />
        ) : scans ? null : (
          <Opening uri={detail.coverArt} title={detail.title} creator={detail.creator} />
        )
      }
    />
  );
}

function Fetching({ fileId }: { fileId: string }) {
  const navigation = useNavigation();
  const colors = useColors();
  const download = useDownload(fileId);
  const failed = download?.status === 'FAILED';
  const paused = download?.status === 'PAUSED';
  const { done = 0, total = 0 } = download ?? {};
  return (
    <View style={styles.fetching}>
      <Txt kind="title">{failed ? "The book couldn't be downloaded" : paused ? 'Paused' : 'Fetching your book'}</Txt>
      <View style={[styles.track, { backgroundColor: colors.border }]}>
        <View
          style={[
            styles.fill,
            {
              backgroundColor: colors.primary,
              width: `${total > 0 ? (done / total) * 100 : 0}%`,
            },
          ]}
        />
      </View>
      <Txt kind="label" tone="muted" testID="reader_progress">
        {total > 0 ? `${formatSize(done)} of ${formatSize(total)}` : failed ? 'Check your connection.' : 'Starting'}
      </Txt>
      {failed || paused ? (
        <Button
          title={failed ? 'Try again' : 'Continue'}
          onPress={() => Downloads.resume(fileId)}
          style={styles.action}
        />
      ) : (
        <TextButton
          title="Cancel"
          tone="muted"
          onPress={() => {
            Downloads.remove(fileId);
            navigation.goBack();
          }}
          testID="reader_cancel"
        />
      )}
      <Txt kind="label" tone="muted" style={styles.hint}>
        You can leave this page. The book will be waiting under My books.
      </Txt>
    </View>
  );
}

/** A PDF holds its own text, if Android is new enough to get it out. If not, the archive may have it. */
async function textOfPdf(uri: string, itemId: string, fileId: string, page: number): Promise<TextOfPage> {
  const { pages, text } = JSON.parse(await Device.pdfText(uri, page)) as { pages: number; text: string | null };
  const detail = getDetail(itemId, fileId);
  const said = Boolean(text?.trim());
  if (said && (!inHindi(detail) || (await ownWords(uri, detail)))) return { pages, paragraphs: paragraphsOf(text!) };
  if (detail?.scans && detail.home) {
    const scans = await loadScans(detail);
    // Only the same number of pages means the same pages.
    if (scans.pages.length === pages) {
      return { pages, paragraphs: await pageText(detail, scans.numbers[page - 1]), recognised: true };
    }
  }
  if (said) throw new Error("The words of this PDF don't make sense.");
  if (text === null) throw new Error('This device is too old to read the text of a PDF.');
  return { pages, paragraphs: [] };
}

/** Where some words stand on a page of a PDF. Those it doesn't hold itself, the archive may have read off it. */
async function locateInPdf(uri: string, detail: ItemDetail | null, page: number, words: string): Promise<Box[]> {
  const own = JSON.parse(await Device.findInPdf(uri, page, words)) as Box[];
  if (own.length > 0 || !detail?.scans || !detail.home || detail.lent) return own;
  const scans = await loadScans(detail);
  const { pages } = JSON.parse(await Device.pdfText(uri, 1)) as { pages: number };
  return scans.pages.length === pages ? boxesOn(detail, scans.numbers[page - 1], words) : [];
}

function PdfReader({ fileId, itemId, uri, title }: { fileId: string; itemId: string; uri: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const readText = useCallback((page: number) => textOfPdf(uri, itemId, fileId, page), [uri, itemId, fileId]);
  const loadWhole = useCallback(() => loadTextOfPdf(uri, getDetail(itemId, fileId)), [uri, itemId, fileId]);
  const locate = useCallback(
    (page: number, words: string) => locateInPdf(uri, getDetail(itemId, fileId), page, words),
    [uri, itemId, fileId],
  );
  return (
    <PagesScreen
      fileId={fileId}
      title={title}
      uri={uri}
      readText={readText}
      loadWhole={loadWhole}
      locate={locate}
      itemId={itemId}
      onFail={message => {
        setFailed(true);
        showMessage(message);
      }}
      message={
        failed ? (
          <FullMessage
            icon="files"
            title="This book can't be opened"
            text="The file may be damaged. Delete it and download it again."
            action="Delete download"
            onAction={() => Downloads.remove(fileId)}
          />
        ) : null
      }
    />
  );
}

const isInPlayer = (fileId: string) => {
  const { index, queue } = usePlayer.getState();
  return index >= 0 && queue.aloud?.key === fileId;
};

const after = (ms: number) => new Promise<null>(resolve => setTimeout(resolve, ms, null));

/** Whichever comes first. It only fails if all of them do. */
const firstOf = <T,>(all: Promise<T>[]) =>
  new Promise<T>((resolve, reject) => {
    let left = all.length;
    for (const one of all) one.then(resolve, error => --left === 0 && reject(error));
  });

/** The words of a scan, and the voice that reads them. The first time, it says what to expect. */
function useWords({
  fileId,
  itemId,
  title,
  wanted,
  loadWhole,
  loadSome,
}: {
  fileId: string;
  itemId: string;
  title: string;
  /** Someone looks at its words, or for some of them. */
  wanted: boolean;
  loadWhole: () => Promise<ScanText>;
  loadSome?: (page: number) => Promise<ScanText>;
}) {
  const [whole, setWhole] = useState<ScanText | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [asked, setAsked] = useState<{ page: number; paragraph: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    // It's on its way before anyone presses Listen. If it doesn't come, that says so.
    loadWhole().then(
      text => current && setWhole(text),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [wanted, loadWhole, attempt]);

  const play = async (page: number, paragraph: number) => {
    setWaiting(true);
    try {
      const all = loadWhole();
      const soon = await Promise.race([all.catch(() => null), after(500)]);
      const text = soon ?? (await (loadSome ? firstOf([all, loadSome(page)]) : all));
      if (!here.current) return;
      setWhole(text);
      const detail = getDetail(itemId, fileId);
      const bookOf = (scan: ScanText): AloudBook => ({
        source: {
          key: fileId,
          kind: 'book',
          itemId,
          blocks: scan.paragraphs.length,
          pages: scan.pages,
          partial: scan.only !== undefined,
        },
        title,
        author: detail?.creator ?? '',
        cover: detail?.coverArt ?? '',
        language: detail?.language,
        text: aloudOfScan(title, scan),
      });
      if (!readAloud(bookOf(text), startOf(page) + paragraph)) showMessage('There are no words to read here.');
      if (text.only) {
        // Whoever has left the book by then still wants to hear the rest of it.
        all.then(
          whole => {
            const full = fillIn(whole, text);
            if (here.current) setWhole(full);
            readOn(bookOf(full));
          },
          () => {},
        );
      }
    } catch {
      if (here.current) showMessage("The words of this book won't load. Check your connection and try again.");
    } finally {
      if (here.current) setWaiting(false);
    }
  };
  const ask = (page: number, paragraph: number) => {
    if (getValue<string[]>(TOLD, []).includes(fileId)) play(page, paragraph);
    else setAsked({ page, paragraph });
  };
  const start = () => {
    if (!asked) return;
    setValue(TOLD, [fileId, ...getValue<string[]>(TOLD, []).filter(id => id !== fileId)].slice(0, 300));
    setAsked(null);
    play(asked.page, asked.paragraph);
  };
  const again = () => {
    setFailed(false);
    setAttempt(n => n + 1);
  };
  return { whole, failed, again, waiting, asking: asked !== null, ask, start, cancel: () => setAsked(null) };
}

const NO_CONTENTS: Contents[] = [];
const pageName = (block: number) => `Page ${pageAt(block)}`;

/** The scans someone has been told about, last one first. */
const TOLD = 'scansTold';

/** Pages under a bar that says which one you're on. */
function PagesScreen({
  fileId,
  itemId,
  title,
  uri,
  scans,
  right,
  message,
  readText,
  loadWhole,
  loadSome,
  locate,
  onFail,
}: {
  fileId: string;
  itemId: string;
  title: string;
  uri?: string;
  scans?: Scan[];
  right?: ReactNode;
  /** Shown in place of the pages. */
  message: ReactNode;
  readText?: (page: number) => Promise<TextOfPage>;
  /** The text of all pages at once, which takes longer. The voice needs it, to go on from page to page. */
  loadWhole: () => Promise<ScanText>;
  /** The text around a page, if that can be had sooner. */
  loadSome?: (page: number) => Promise<ScanText>;
  /** Where some words stand on the picture of a page. */
  locate: (page: number, words: string) => Promise<Box[]>;
  onFail?: (message: string) => void;
}) {
  const [saved] = useState(() => keptPage(fileId));
  const list = useMemo(() => (scans ? JSON.stringify(scans) : undefined), [scans]);
  const [place, setPlace] = useState<{ page: number; pages: number } | null>(null);
  // Pictures of pages say nothing to a screen reader, so with one the text comes first.
  // So it does for whoever comes to follow the voice.
  const [asText, setAsText] = useState(() => isScreenReaderOn() || isInPlayer(fileId));
  const { follow } = useRoute<Route<'Reader'>>().params;
  const [followed, setFollowed] = useState(follow);
  if (follow !== followed) {
    setFollowed(follow);
    setAsText(true);
    const page = keptPage(fileId);
    if (place && page) setPlace({ ...place, page });
  }
  const [settings, setSettings] = useState(false);
  const textual = asText && readText !== undefined;
  /** Not there until it's first asked for, and kept from then on. */
  const [searching, setSearching] = useState<boolean | null>(null);
  const [listing, setListing] = useState(false);
  const { whole, failed, again, waiting, asking, ask, start, cancel } = useWords({
    fileId,
    itemId,
    title,
    wanted: textual || searching !== null,
    loadWhole,
    loadSome,
  });
  const isAloud = useIsAloud(fileId);
  const top = useRef(0);
  const setTop = useCallback((paragraph: number) => {
    top.current = paragraph;
  }, []);
  const paper = usePaper();
  const isDark = useIsDark();
  const insets = useSafeAreaInsets();
  const here = place?.page ?? saved ?? 1;

  const words = whole && !whole.only ? whole.paragraphs : null;
  const highlighting = useHighlighting({
    fileId,
    itemId,
    texts: whole?.paragraphs ?? null,
    whole: words !== null,
    chapterOf: pageName,
  });
  const [lit, setLit] = useState<Find | null>(null);
  const washes = useLit(highlighting.washes, lit);
  const { stretch } = highlighting;
  const seen = useMemo(
    (): Seen | undefined => (stretch ? [stretch.block, stretch.lastBlock] : lit ? [lit.block, lit.block] : undefined),
    [stretch, lit],
  );
  const [aim, setAim] = useState<{ block: number; part: number } | null>(null);
  /** The page to go to in the pictures, and what to light up there. */
  const [look, setLook] = useState<{ id: number; page: number; boxes: Box[] } | null>(null);
  /** Looking something up isn't reading on. The place is kept until someone goes on from there. */
  const [glance, setGlance] = useState<{ page: number; before: number } | null>(null);
  const arrive = (page: number, pages: number) => {
    setPlace({ page, pages });
    const isFar = (from: number) => Math.abs(from - page) > 1;
    if (look && isFar(look.page)) setLook(null);
    if (lit && isFar(pageAt(lit.block))) setLit(null);
    if (glance && !isFar(glance.page)) return;
    setGlance(null);
    keepPage(fileId, page, pages);
    if (page >= pages) finishBook(itemId, title);
  };
  // Few turn the empty pages at the end of a scan as well.
  useEffect(
    () => () => {
      if (isLeftAtEnd(fileId)) finishBook(itemId, title);
    },
    [fileId, itemId, title],
  );
  const turnTo = (page: number) => {
    setPlace({ page, pages: place?.pages ?? whole?.pages ?? page });
    setLook({ id: Date.now(), page, boxes: [] });
  };
  const goBack = (page: number) => {
    setGlance(null);
    setLit(null);
    clearMessage();
    turnTo(page);
  };
  const lookUp = (block: number, from: number) => {
    const page = pageAt(block);
    const before = glance?.before ?? here;
    setSearching(old => old && false);
    setListing(false);
    highlighting.close();
    turnTo(page);
    setAim({ block, part: from / Math.max(1, whole?.paragraphs[block]?.length ?? 1) });
    if (page === before) return setGlance(null);
    setGlance({ page, before });
    showMessage(`You’re on page ${page}`, { title: `Back to page ${before}`, onPress: () => goBack(before) });
  };
  // Whatever is in front of the page goes first, and sees to that itself.
  const covered = highlighting.stretch || highlighting.noted || searching;
  useEffect(() => {
    if (covered || !glance) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack(glance.before);
      return true;
    });
    return () => back.remove();
  });
  const goToFind = (find: Find) => {
    setLit(find);
    lookUp(find.block, find.from);
    if (textual || !whole) return;
    const page = pageAt(find.block);
    locate(page, whole.paragraphs[find.block].slice(find.from, find.to)).then(
      boxes => setLook(old => (old?.page === page ? { ...old, boxes } : old)),
      // The page is there, only nothing is lit up on it.
      () => {},
    );
  };
  const goToHighlight = ({ block, from }: Highlight) => {
    if (block < 0) return setListing(false);
    setAsText(true);
    lookUp(block, from);
  };
  const listen = (
    <FromHere
      busy={waiting}
      icon="audio"
      onPress={() => {
        setSettings(false);
        ask(here, top.current);
      }}
      plays
      raised={settings}
      testID="listen_from_here"
      text={waiting ? 'Getting the words' : 'Read to you by your phone’s own voice'}
      title="Listen from here"
    />
  );
  const playing = isAloud ? (
    <View style={styles.playing}>
      <MiniPlayer />
    </View>
  ) : null;
  return (
    <Screen>
      <View
        importantForAccessibility={searching || highlighting.noted ? 'no-hide-descendants' : 'auto'}
        style={[styles.flex, textual && { backgroundColor: paper.color }]}
      >
        <TopBar
          title={title}
          note={message ? undefined : whole || place ? `${here} / ${(place ?? whole)!.pages}` : ' '}
          right={
            <>
              {readText && !message ? (
                <>
                  <IconButton
                    name="search"
                    label="Find in this book"
                    onPress={() => setSearching(true)}
                    testID="reader_search"
                  />
                  <IconButton
                    name={textual ? 'files' : 'text'}
                    label={textual ? 'Show the printed page' : 'Show as text'}
                    onPress={() => setAsText(!textual)}
                    testID="reader_as_text"
                  />
                </>
              ) : null}
              {right}
            </>
          }
        />
        {message ??
          (textual ? (
            <PageText
              key={followed}
              fileId={fileId}
              title={title}
              page={here}
              load={readText}
              whole={whole}
              onPage={arrive}
              onTop={setTop}
              onPicture={() => setAsText(false)}
              select={highlighting.page}
              washes={washes}
              seen={seen}
              aim={aim}
              onPress={event => highlighting.press(event, () => {})}
              onPaint={highlighting.paintAll}
              onMove={() => setAim(null)}
              onSettings={() => setSettings(true)}
              onHighlights={() => setListing(true)}
            >
              {playing ?? <View style={styles.listen}>{listen}</View>}
            </PageText>
          ) : (
            <>
              <PdfView
                accessibilityLabel={place ? `Page ${place.page} of ${place.pages}` : 'Pages'}
                accessible
                initialPage={here}
                isDark={isDark}
                look={look ? JSON.stringify([look.id, look.page, look.boxes]) : ''}
                onFail={e => onFail?.(e.nativeEvent.message)}
                onPageChange={e => arrive(e.nativeEvent.page, e.nativeEvent.pages)}
                scans={list}
                style={styles.flex}
                testID="pdf_view"
                uri={uri}
              />
              {playing ? <View style={{ paddingBottom: Math.max(insets.bottom, space.s) }}>{playing}</View> : null}
            </>
          ))}
        <TextSettings visible={settings} onClose={() => setSettings(false)}>
          {textual ? listen : null}
        </TextSettings>
        <Dialog
          visible={asking}
          title="Read from a scan"
          text={
            'A computer recognised the words on these scanned pages, and it makes mistakes. ' +
            'Your phone reads them as they are, so some may sound wrong.'
          }
          confirm="Listen"
          onConfirm={start}
          onCancel={cancel}
        />
        {highlighting.bar ? (
          <HighlightBar bar={highlighting.bar} title={title} author={getDetail(itemId, fileId)?.creator} />
        ) : null}
      </View>
      {searching !== null ? (
        <SearchInside
          shown={searching}
          onClose={() => setSearching(false)}
          texts={words}
          words={() => wordsToFind(words!)}
          contents={NO_CONTENTS}
          placeOf={pageName}
          onGo={goToFind}
          hint={
            whole?.recognised
              ? 'Try another word. These were read from scans by a computer, so some of them may be wrong.'
              : undefined
          }
          waiting={
            failed ? (
              <SearchNote
                title="This book can't be searched"
                text="Its words couldn't be loaded, or the archive has none for it."
                action="Try again"
                onAction={again}
              />
            ) : (
              <SearchNote
                title="Getting the words"
                text="You can type already. The first time, this takes a few seconds."
              />
            )
          }
          empty={
            highlighting.highlights.length > 0 ? (
              <View style={styles.highlights}>
                <Txt kind="title" accessibilityRole="header">
                  Your highlights
                </Txt>
                <HighlightList highlights={highlighting.highlights} onHighlight={goToHighlight} />
              </View>
            ) : null
          }
        />
      ) : null}
      {highlighting.noted ? (
        <NotePage key={highlighting.noted.id} on={highlighting.noted} onClose={highlighting.closeNote} />
      ) : null}
      <BookSheet
        visible={listing}
        onClose={() => setListing(false)}
        contents={NO_CONTENTS}
        chapter={-1}
        onChapter={() => {}}
        highlights={highlighting.highlights}
        title={title}
        author={getDetail(itemId, fileId)?.creator}
        onHighlight={goToHighlight}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  highlights: { flex: 1, paddingHorizontal: space.l, paddingTop: space.s, gap: space.s },
  listen: {
    paddingHorizontal: space.gutter,
    paddingVertical: space.s,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  playing: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingVertical: space.xs },
  fetching: {
    flex: 1,
    justifyContent: 'center',
    padding: space.xl,
    gap: space.m,
    alignItems: 'center',
  },
  track: {
    alignSelf: 'stretch',
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: space.s,
  },
  fill: { height: 6, borderRadius: radius.pill },
  action: { marginTop: space.s },
  hint: { textAlign: 'center', marginTop: space.l, maxWidth: 300 },
});
