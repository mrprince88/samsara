import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { dayOf, episodesOf, stretchesOf } from '../data/episodes';
import { getDetail, useFiles } from '../data/library';
import { isAudioFile } from '../data/mappers';
import { showOf } from '../data/ours';
import { nameOfFile, formatClock, formatSize, sayClock, unbroken } from '../data/text';
import type { BookFile } from '../data/types';
import type { Nav, Route } from '../nav/types';
import { markOpened } from '../state/account';
import { useBookInView } from '../state/book';
import { useDownload } from '../state/downloads';
import { openPagesAt } from '../state/opening';
import { playFile } from '../state/player';
import { CoverTheme, space } from '../theme';
import { Chip, FullMessage, Txt } from '../ui/base';
import { filesKey } from '../ui/bookPages';
import { DownloadButton } from '../ui/DownloadButton';
import { useDockSpace } from '../ui/dock';
import { NamedPage } from '../ui/NamedPage';
import { Opener } from '../ui/Opener';
import type { Box } from '../ui/place';
import { PageTop } from '../ui/screen';

export function FilesScreen() {
  const bottom = useDockSpace();
  const { itemId } = useRoute<Route<'Files'>>().params;
  const navigation = useNavigation<Nav>();
  const files = useFiles(itemId);
  const [format, setFormat] = useState<string | null>(null);

  const show = showOf(itemId);
  // A show's episodes are all of one format, and found by their year.
  const groups = show
    ? stretchesOf(episodesOf(show)).map(({ name, from, to }) => [name, files.slice(from, to)] as const)
    : [];
  if (!show)
    for (const name of new Set(files.map(file => file.format)))
      groups.push([name, files.filter(f => f.format === name)]);
  const shown = groups.find(([name]) => name === format)?.[1] ?? files;

  const open = (file: BookFile, row: Box) => {
    const detail = getDetail(itemId);
    if (detail) markOpened(detail);
    if (isAudioFile(file)) playFile(file, files);
    else openPagesAt(row, () => navigation.navigate('Reader', { fileId: file.fileId }));
  };

  const cover = getDetail(itemId)?.coverArt;
  useBookInView(itemId, cover);
  const title = files[0]?.itemTitle ?? 'Files';
  return (
    <CoverTheme itemId={itemId} cover={cover}>
      <NamedPage id={filesKey(itemId)} title={title} light={{ key: itemId, picture: cover }} glow>
        <PageTop title={title} />
        {files.length === 0 ? (
          <FullMessage icon="files" title="No files to open" text="This book has nothing this app can read or play." />
        ) : (
          <>
            <ScrollView
              contentContainerStyle={styles.filters}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.filterBar}
            >
              <Chip
                title={`All (${files.length})`}
                selected={format === null}
                onPress={() => setFormat(null)}
                testID="format_all"
              />
              {groups.map(([name, { length: count }]) => (
                <Chip
                  key={name}
                  title={`${name} (${count})`}
                  selected={format === name}
                  onPress={() => setFormat(name)}
                  testID={`format_${name}`}
                />
              ))}
            </ScrollView>
            <FlashList
              contentContainerStyle={{ paddingBottom: bottom }}
              data={shown}
              showsVerticalScrollIndicator={false}
              keyExtractor={file => file.fileId}
              renderItem={({ item }) => <FileRow file={item} onOpen={open} />}
            />
          </>
        )}
      </NamedPage>
    </CoverTheme>
  );
}

function FileRow({ file, onOpen }: { file: BookFile; onOpen: (file: BookFile, row: Box) => void }) {
  const download = useDownload(file.fileId);
  const busy = download?.status === 'DOWNLOADING' && download.total > 0;
  const name = nameOfFile(file);
  const length = file.seconds > 0 ? formatClock(file.seconds) : '';
  const date = 'date' in file ? dayOf(String(file.date)) : '';
  const facts = [
    date,
    // Two scans of one book differ in nothing but this.
    date ? '' : file.format || file.extension.toUpperCase(),
    busy ? `${formatSize(download.done)} of ${formatSize(download.total)}` : formatSize(file.size),
    length,
    download?.status === 'COMPLETED' ? 'Downloaded' : download?.status === 'PAUSED' ? 'Paused' : '',
  ].filter(Boolean);
  return (
    <Opener
      accessibilityLabel={[name, ...facts.map(fact => (fact === length ? sayClock(file.seconds) : fact))].join(', ')}
      inside={styles.row}
      onOpen={({ box }) => onOpen(file, box)}
      testID="file_row"
    >
      <View style={styles.flex}>
        <Txt kind="item">{name}</Txt>
        <Txt kind="label" tone="muted">
          {facts.map(unbroken).join(' · ')}
        </Txt>
      </View>
      <DownloadButton fileId={file.fileId} file={file} />
    </Opener>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  filterBar: { flexGrow: 0 },
  filters: {
    gap: space.s,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingLeft: space.l,
    paddingRight: space.m,
    paddingVertical: space.m,
  },
});
