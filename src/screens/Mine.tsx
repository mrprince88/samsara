import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useRef, useState } from 'react';
import { StyleSheet, View, type ViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getFile, getFiles, nameOf, useLoved, useProgress, useStarted } from '../data/library';
import { isAudioFile } from '../data/mappers';
import { formatLength, formatSize } from '../data/text';
import type { Item, Side } from '../data/types';
import { Downloads } from '../native';
import { openItem } from '../nav/actions';
import type { Nav, Route } from '../nav/types';
import { accountsEnabled, forgetAllOpened, forgetOpened, useSignedIn } from '../state/account';
import { chooseFolder, useDownload, useDownloadIds, useDownloads } from '../state/downloads';
import { showMessage } from '../state/messages';
import { heardOf, playFile, usePlayer } from '../state/player';
import { readOn } from '../state/start';
import { CoverTheme, radius, space, useColors, useLayout } from '../theme';
import { Button, FullMessage, IconButton, Notice, Progress, Txt } from '../ui/base';
import { bookLabel } from '../ui/book';
import { Cover } from '../ui/Cover';
import { DownloadButton } from '../ui/DownloadButton';
import { useDockSpace } from '../ui/dock';
import { openBook } from '../ui/flight';
import { Glow } from '../ui/Glow';
import { Press } from '../ui/motion';
import { Dialog, SwipeAway } from '../ui/overlay';
import { PlayButton } from '../ui/PlayButton';
import { Screen, useClockShade } from '../ui/screen';
import { MINE } from '../ui/Shelf';
import { useRowRemoval } from '../ui/voice';

type Row =
  | { type: 'top' | 'favourites' | 'folder' | 'invite'; key: string }
  | { type: 'heading'; key: string; text: string; count: number }
  | { type: 'started' | 'now'; key: string; item: Item }
  | { type: 'download'; key: string };

/** Everything of yours on one side: what you're in the middle of, what you love, and what's on the phone. */
export function MineScreen() {
  const { side } = useRoute<Route<'Mine'>>().params;
  const started = useStarted(side);
  const favourites = useLoved(side);
  const downloads = useDownloadIds(side);
  const signedIn = useSignedIn();
  const progress = useProgress();
  const playing = usePlayer(s => s.playing);
  const bottom = useDockSpace();
  const [now, ...others] = started;
  const [clearing, setClearing] = useState(false);

  const rows: Row[] = [{ type: 'top', key: 'top' }];
  if (now) rows.push({ type: 'now', key: `now/${now.itemId}`, item: now });
  if (others.length > 0) {
    rows.push({ type: 'heading', key: 'started', text: 'Also started', count: others.length });
    for (const item of others) rows.push({ type: 'started', key: item.itemId, item });
  }
  if (favourites.length > 0) {
    rows.push({ type: 'heading', key: 'loved', text: 'Favourites', count: favourites.length });
    if (accountsEnabled && !signedIn) rows.push({ type: 'invite', key: 'invite' });
    rows.push({ type: 'favourites', key: 'favourites' });
  }
  if (downloads.length > 0) {
    rows.push({ type: 'heading', key: 'phone', text: 'On this phone', count: downloads.length });
    for (const id of downloads) rows.push({ type: 'download', key: id });
    rows.push({ type: 'folder', key: 'folder' });
  }
  const empty = rows.length === 1;
  const { shade, onScroll } = useClockShade();

  return (
    <Screen>
      <CoverTheme itemId={now?.itemId} cover={now?.coverArt}>
        <FlashList
          contentContainerStyle={{ paddingBottom: bottom }}
          data={rows}
          extraData={[progress, playing]}
          getItemType={row => row.type}
          keyExtractor={row => row.key}
          onScroll={onScroll}
          ListFooterComponent={
            empty ? (
              <FullMessage
                quiet
                icon={side === 'read' ? 'book' : 'audio'}
                title="Nothing here yet"
                text={
                  side === 'read'
                    ? 'Books you open, save or download wait here.'
                    : 'Audiobooks you play, save or download wait here.'
                }
              />
            ) : null
          }
          renderItem={({ item: row }) => {
            switch (row.type) {
              case 'top':
                return <Top side={side} />;
              case 'now':
                return (
                  <SwipeAway onDelete={() => forgetOpened(row.item.itemId)}>
                    <Now item={row.item} side={side} read={progress.get(row.item.itemId) ?? 0} />
                  </SwipeAway>
                );
              case 'heading':
                return (
                  <Heading
                    text={row.text}
                    count={row.count}
                    onClear={row.key === 'started' ? () => setClearing(true) : undefined}
                  />
                );
              case 'started':
                return (
                  <SwipeAway onDelete={() => forgetOpened(row.item.itemId)}>
                    <StartedRow item={row.item} side={side} read={progress.get(row.item.itemId) ?? 0} />
                  </SwipeAway>
                );
              case 'favourites':
                return <Favourites items={favourites} side={side} />;
              case 'invite':
                return <Invite />;
              case 'download':
                return (
                  <SwipeAway onDelete={() => Downloads.remove(row.key)}>
                    <DownloadRow id={row.key} side={side} />
                  </SwipeAway>
                );
              case 'folder':
                return <Folder />;
            }
          }}
          showsVerticalScrollIndicator={false}
          testID="mine_list"
        />
      </CoverTheme>
      <Dialog
        visible={clearing}
        title={side === 'read' ? 'Clear these books?' : 'Clear these audiobooks?'}
        text="Your favourites and downloads stay, and so does your place in each."
        confirm="Clear"
        onConfirm={() => {
          setClearing(false);
          forgetAllOpened(others);
        }}
        onCancel={() => setClearing(false)}
      />
      {shade}
    </Screen>
  );
}

function Top({ side }: { side: Side }) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  return (
    <View>
      <Glow height={480} />
      <View style={[styles.top, { paddingTop: insets.top + space.s }]}>
        <IconButton name="back" label="Back" filled onPress={() => navigation.goBack()} testID="top_back" />
        <Txt accessibilityRole="header" kind="page" style={styles.name}>
          {MINE[side]}
        </Txt>
      </View>
    </View>
  );
}

function Heading({ text, count, onClear }: { text: string; count: number; onClear?: () => void }) {
  return (
    <View style={styles.heading}>
      <View accessible accessibilityLabel={`${text}, ${count}`} accessibilityRole="header" style={styles.headingWords}>
        <Txt kind="title" style={onClear ? null : styles.flex}>
          {text}
        </Txt>
        <Txt kind="label" tone="muted">
          {count}
        </Txt>
      </View>
      {onClear ? (
        <Press
          accessibilityLabel="Clear what you've also started"
          accessibilityRole="button"
          hitSlop={14}
          onPress={onClear}
          testID="clear_started"
        >
          <Txt kind="label" tone="accent">
            Clear
          </Txt>
        </Press>
      ) : null}
    </View>
  );
}

/** Where you are, in a word or two and as a part of the whole. */
function placeIn(item: Item, side: Side, read: number): { words: string | null; part: number } {
  if (side === 'read') return { words: read > 0 ? `${Math.max(1, Math.round(read * 100))}%` : null, part: read };
  const heard = heardOf(item.itemId);
  return { words: heard ? `${formatLength(heard.left)} left` : null, part: heard?.part ?? 0 };
}

/** What you're in the middle of, large, with the way straight back into it. */
function Now({ item, side, read }: { item: Item; side: Side; read: number }) {
  const cover = useRef<ViewInstance>(null);
  const { wide, fontScale } = useLayout();
  // Beside a cover there's no room for long words in large letters.
  const under = fontScale > 1.4 && !wide;
  const removal = useRowRemoval();
  const { words, part } = placeIn(item, side, read);
  const width = side === 'read' ? 150 : 164;
  const height = side === 'read' ? 222 : 164;
  return (
    <View style={[styles.now, wide && styles.nowWide, under && styles.nowUnder]}>
      <Press
        {...removal}
        accessibilityLabel={bookLabel(item)}
        accessibilityRole="button"
        onPress={() => openBook(item, cover)}
        testID="now_cover"
      >
        <Cover
          box={cover}
          uri={item.coverArt}
          width={width}
          height={height}
          mediaType={item.mediaType}
          title={item.title}
          creator={item.creator}
          round={side === 'read' ? radius.s : radius.l}
          shadow
        />
      </Press>
      <View style={under ? styles.wordsUnder : styles.nowWords}>
        <Txt kind="label" tone="muted">
          {side === 'read' ? 'Reading now' : 'Listening now'}
        </Txt>
        <Txt kind="title" numberOfLines={side === 'read' ? 3 : 2}>
          {item.title}
        </Txt>
        {words ? (
          <>
            {side === 'read' ? (
              <Txt kind="display" style={styles.percent}>
                {words}
              </Txt>
            ) : (
              <Txt kind="label" tone="accent" style={styles.left}>
                {words}
              </Txt>
            )}
            <Progress value={part} />
          </>
        ) : null}
        {side === 'read' ? (
          <Button icon="book" title="Read on" onPress={() => readOn(item)} style={styles.goOn} testID="read_on" />
        ) : (
          <View style={styles.play}>
            <PlayButton item={item} size={56} testID="play_on" />
          </View>
        )}
      </View>
    </View>
  );
}

function StartedRow({ item, side, read }: { item: Item; side: Side; read: number }) {
  const cover = useRef<ViewInstance>(null);
  const removal = useRowRemoval();
  const { words, part } = placeIn(item, side, read);
  return (
    <Press
      {...removal}
      accessibilityLabel={[bookLabel(item), words && (side === 'read' ? `${words} read` : words)]
        .filter(Boolean)
        .join(', ')}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      shrink={0.98}
      style={styles.row}
      testID="started_row"
    >
      <Cover
        box={cover}
        uri={item.coverArt}
        width={side === 'read' ? 58 : 66}
        height={side === 'read' ? 84 : 66}
        mediaType={item.mediaType}
        round={side === 'read' ? radius.s : radius.m}
      />
      <View style={styles.lines}>
        <Txt kind="heading" numberOfLines={2}>
          {item.title}
        </Txt>
        <Txt kind="label" tone="muted" numberOfLines={1}>
          {[words, item.creator].filter(Boolean).join('  ·  ')}
        </Txt>
        {part > 0 ? (
          <View style={styles.progress}>
            <Progress value={part} />
          </View>
        ) : null}
      </View>
      {side === 'listen' ? <PlayButton item={item} size={48} quiet testID="row_play" /> : null}
    </Press>
  );
}

function Favourites({ items, side }: { items: Item[]; side: Side }) {
  return (
    <FlashList
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.favourites}
      data={items}
      ItemSeparatorComponent={Between}
      keyExtractor={item => item.itemId}
      renderItem={({ item }) => <Favourite item={item} side={side} />}
    />
  );
}

const Between = () => <View style={styles.between} />;

function Favourite({ item, side }: { item: Item; side: Side }) {
  const cover = useRef<ViewInstance>(null);
  const { fontScale } = useLayout();
  const width = Math.round((side === 'read' ? 110 : 128) * Math.min(1.5, Math.max(1, fontScale)));
  return (
    <Press
      accessibilityLabel={bookLabel(item)}
      accessibilityRole="button"
      onPress={() => openBook(item, cover)}
      style={{ width }}
      testID="loved_item"
    >
      <Cover
        box={cover}
        uri={item.coverArt}
        width={width}
        height={side === 'read' ? Math.round(width * 1.46) : width}
        mediaType={item.mediaType}
        title={item.title}
        creator={item.creator}
        round={side === 'read' ? radius.s : radius.l}
      />
      <Txt kind="item" numberOfLines={2} style={styles.under}>
        {item.title}
      </Txt>
    </Press>
  );
}

function Invite() {
  const navigation = useNavigation<Nav>();
  return (
    <Notice
      icon="user"
      onPress={() => navigation.navigate('Login')}
      style={styles.invite}
      text="Log in to keep your favourites on every device."
    />
  );
}

function Folder() {
  const colors = useColors();
  const folder = useDownloads(s => s.folder);
  return (
    <Press
      accessibilityRole="button"
      shrink={0.98}
      onPress={() => chooseFolder().catch(error => showMessage(String(error.message)))}
      style={[styles.folder, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID="downloads_folder"
    >
      <View style={styles.lines}>
        <Txt kind="item">Save downloads to</Txt>
        <Txt kind="label" tone="muted" numberOfLines={1}>
          {folder || 'Samsara’s own storage. Removed with the app.'}
        </Txt>
      </View>
      <Txt kind="heading" tone="primary">
        Change
      </Txt>
    </Press>
  );
}

function DownloadRow({ id, side }: { id: string; side: Side }) {
  const navigation = useNavigation<Nav>();
  const download = useDownload(id);
  const removal = useRowRemoval();
  if (!download) return null;
  const { request, status, done, total } = download;
  const name = nameOf({ ...request, fileId: id });
  const state = {
    QUEUED: 'Waiting',
    DOWNLOADING: total > 0 ? `${Math.floor((done / total) * 100)}% of ${formatSize(total)}` : 'Starting',
    PAUSED: 'Paused',
    COMPLETED: formatSize(total),
    FAILED: "Couldn't be downloaded",
    REMOVED: '',
  }[status];
  const open = () => {
    const file = getFile(id);
    if (!file || status !== 'COMPLETED') return openItem(request.itemId);
    if (isAudioFile(file)) playFile(file, getFiles(request.itemId));
    else navigation.navigate('Reader', { fileId: id });
  };
  return (
    <Press
      {...removal}
      accessibilityRole="button"
      onPress={open}
      shrink={0.98}
      style={styles.row}
      testID="download_row"
    >
      <Cover
        uri={request.cover}
        width={side === 'read' ? 58 : 66}
        height={side === 'read' ? 84 : 66}
        mediaType={side === 'read' ? 'texts' : 'audio'}
        round={side === 'read' ? radius.s : radius.m}
      />
      <View style={styles.lines}>
        <Txt kind="heading" numberOfLines={2}>
          {request.itemTitle}
        </Txt>
        {name === request.itemTitle ? null : (
          <Txt kind="label" tone="muted" numberOfLines={1}>
            {name}
          </Txt>
        )}
        <Txt kind="label" tone={status === 'FAILED' ? 'danger' : 'muted'}>
          {request.fileName.split('.').pop()?.toUpperCase()} · {state}
        </Txt>
      </View>
      <DownloadButton fileId={id} title={name} />
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingBottom: space.m },
  name: { flex: 1 },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.l,
    paddingTop: 30,
    paddingBottom: space.m,
  },
  headingWords: { flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: space.s },
  now: { flexDirection: 'row', gap: 22, paddingHorizontal: space.l, paddingTop: space.s },
  nowWide: { maxWidth: 620 },
  nowUnder: { flexDirection: 'column', alignItems: 'flex-start' },
  wordsUnder: { alignSelf: 'stretch', gap: 5 },
  nowWords: { flex: 1, justifyContent: 'flex-end', gap: 5 },
  percent: { fontSize: 42, lineHeight: 50, letterSpacing: -1.4 },
  left: { fontWeight: '600', marginBottom: 5 },
  goOn: { minHeight: 48, marginTop: 14, paddingHorizontal: space.gutter },
  play: { marginTop: 10, alignItems: 'flex-end' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
    paddingLeft: space.l,
    paddingRight: space.gutter,
    paddingVertical: 9,
  },
  lines: { flex: 1, gap: 4 },
  progress: { marginTop: 5, marginRight: space.m },
  favourites: { paddingHorizontal: space.l },
  between: { width: space.m },
  under: { marginTop: space.s },
  invite: { marginHorizontal: space.l, marginBottom: space.gutter },
  folder: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.gutter,
    padding: space.gutter,
    marginHorizontal: space.l,
    marginTop: space.m,
    borderRadius: radius.l,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
