import { StackActions, useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getValue, setValue } from '../data/db';
import { getDetail, getFile, getOnlineCopy, keptPage, keepPage } from '../data/library';
import {
  keepScans,
  LentBookError,
  loadScans,
  pageText,
  paragraphsOf,
  streamable,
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
  startOf,
  type ScanText,
} from '../data/scanText';
import { formatSize } from '../data/text';
import type { BookFile, ItemDetail } from '../data/types';
import { navigationRef } from '../nav/actions';
import type { Route } from '../nav/types';
import { Device, Downloads, PdfView } from '../native';
import { readAloud, readOn, useIsAloud, type AloudBook } from '../state/aloud';
import { isFlowing, startDownload, useDownload } from '../state/downloads';
import { showMessage } from '../state/messages';
import { usePlayer } from '../state/player';
import type { HeardAt } from '../state/together';
import { CoverTheme, radius, space, useColors } from '../theme';
import { Button, FullMessage, IconButton, TextButton, Txt } from '../ui/base';
import { DownloadButton } from '../ui/DownloadButton';
import { FromHere } from '../ui/FromHere';
import { MiniPlayer } from '../ui/MiniPlayer';
import { Opening } from '../ui/Opening';
import { Dialog } from '../ui/overlay';
import { TextSettings, TextSettingsButton, usePaper } from '../ui/reading';
import { Screen, TopBar } from '../ui/screen';
import { isScreenReaderOn } from '../ui/voice';
import { EpubReader } from './EpubReader';
import { PageText, type TextOfPage } from './PageText';

/** Reads the copy on the device if there is one, straight from the archive if that's possible, or downloads it. */
export function ReaderScreen() {
  const { fileId } = useRoute<Route<'Reader'>>().params;
  // Listening leads to another book's page through the same screen.
  return <Opened key={fileId} />;
}

function Opened() {
  const { fileId, itemId, heard } = useRoute<Route<'Reader'>>().params;
  const [cover] = useState(() => getFile(fileId)?.coverArt);
  // Its colours have to be seen on the paper, whatever the rest of the app is like.
  const { dark } = usePaper();
  return (
    <CoverTheme itemId={itemId ?? fileId} cover={cover} dark={dark}>
      <Copy fileId={fileId} itemId={itemId} heard={heard} />
    </CoverTheme>
  );
}

function Copy({ fileId, itemId, heard }: { fileId: string; itemId?: string; heard?: HeardAt }) {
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

  return (
    <PagesScreen
      fileId={fileId}
      title={detail.title}
      readText={scans ? readText : undefined}
      loadWhole={loadWhole}
      loadSome={loadSome}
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

function PdfReader({ fileId, itemId, uri, title }: { fileId: string; itemId: string; uri: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const readText = useCallback((page: number) => textOfPdf(uri, itemId, fileId, page), [uri, itemId, fileId]);
  const loadWhole = useCallback(() => loadTextOfPdf(uri, getDetail(itemId, fileId)), [uri, itemId, fileId]);
  return (
    <PagesScreen
      fileId={fileId}
      title={title}
      uri={uri}
      readText={readText}
      loadWhole={loadWhole}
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

/** Reads a scan aloud. The first time, it says what to expect. */
function useVoice({
  fileId,
  itemId,
  title,
  textual,
  loadWhole,
  loadSome,
}: {
  fileId: string;
  itemId: string;
  title: string;
  textual: boolean;
  loadWhole: () => Promise<ScanText>;
  loadSome?: (page: number) => Promise<ScanText>;
}) {
  const [whole, setWhole] = useState<ScanText | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [wanted, setWanted] = useState<{ page: number; paragraph: number } | null>(null);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  useEffect(() => {
    if (!textual) return;
    let current = true;
    // It's on its way before anyone presses Listen. If it doesn't come, that says so.
    loadWhole().then(
      text => current && setWhole(text),
      () => {},
    );
    return () => {
      current = false;
    };
  }, [textual, loadWhole]);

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
        source: { key: fileId, kind: 'book', itemId, blocks: scan.paragraphs.length, pages: scan.pages },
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
    else setWanted({ page, paragraph });
  };
  const start = () => {
    if (!wanted) return;
    setValue(TOLD, [fileId, ...getValue<string[]>(TOLD, []).filter(id => id !== fileId)].slice(0, 300));
    setWanted(null);
    play(wanted.page, wanted.paragraph);
  };
  return { whole, waiting, asking: wanted !== null, ask, start, cancel: () => setWanted(null) };
}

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
  const { whole, waiting, asking, ask, start, cancel } = useVoice({
    fileId,
    itemId,
    title,
    textual,
    loadWhole,
    loadSome,
  });
  const isAloud = useIsAloud(fileId);
  const top = useRef(0);
  const setTop = useCallback((paragraph: number) => {
    top.current = paragraph;
  }, []);
  const paper = usePaper();
  const insets = useSafeAreaInsets();
  const here = place?.page ?? saved ?? 1;
  const arrive = (page: number, pages: number) => {
    setPlace({ page, pages });
    keepPage(fileId, page, pages);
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
      <View style={[styles.flex, textual && { backgroundColor: paper.color }]}>
        <TopBar
          title={title}
          right={
            <>
              {place && !message && !textual ? (
                <Txt kind="label" tone="muted" style={styles.place} testID="pdf_page">
                  {place.page} / {place.pages}
                </Txt>
              ) : null}
              {readText && !message ? (
                <>
                  {textual ? <TextSettingsButton onPress={() => setSettings(true)} /> : null}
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
            >
              {playing ?? <View style={styles.listen}>{listen}</View>}
            </PageText>
          ) : (
            <>
              <PdfView
                accessibilityLabel={place ? `Page ${place.page} of ${place.pages}` : 'Pages'}
                accessible
                initialPage={here}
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
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  place: { paddingHorizontal: space.s },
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
