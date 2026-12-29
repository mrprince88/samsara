import { useNavigation, useRoute } from '@react-navigation/native';
import { FlashList } from '@shopify/flash-list';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { getDetail, useFiles } from '../data/library';
import { isAudioFile } from '../data/mappers';
import { nameOfFile, formatClock, formatSize, sayClock } from '../data/text';
import type { BookFile } from '../data/types';
import type { Nav, Route } from '../nav/types';
import { markOpened } from '../state/account';
import { useBookInView } from '../state/book';
import { useDownload } from '../state/downloads';
import { playFile } from '../state/player';
import { CoverTheme, space } from '../theme';
import { Chip, FullMessage, Txt } from '../ui/base';
import { DownloadButton } from '../ui/DownloadButton';
import { useDockSpace } from '../ui/dock';
import { Press } from '../ui/motion';
import { Screen, TopBar } from '../ui/screen';

export function FilesScreen() {
  const bottom = useDockSpace();
  const { itemId } = useRoute<Route<'Files'>>().params;
  const navigation = useNavigation<Nav>();
  const files = useFiles(itemId);
  const [format, setFormat] = useState<string | null>(null);

  const counts = new Map<string, number>();
  for (const file of files) counts.set(file.format, (counts.get(file.format) ?? 0) + 1);
  const shown = format ? files.filter(f => f.format === format) : files;

  const open = (file: BookFile) => {
    const detail = getDetail(itemId);
    if (detail) markOpened(detail);
    if (isAudioFile(file)) playFile(file, files);
    else navigation.navigate('Reader', { fileId: file.fileId });
  };

  const cover = getDetail(itemId)?.coverArt;
  useBookInView(itemId, cover);
  return (
    <CoverTheme itemId={itemId} cover={cover}>
      <Screen glow={300}>
        <TopBar title={files[0]?.itemTitle ?? 'Files'} />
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
              {[...counts].map(([name, count]) => (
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
              keyExtractor={file => file.fileId}
              renderItem={({ item }) => <FileRow file={item} onOpen={open} />}
            />
          </>
        )}
      </Screen>
    </CoverTheme>
  );
}

function FileRow({ file, onOpen }: { file: BookFile; onOpen: (file: BookFile) => void }) {
  const download = useDownload(file.fileId);
  const busy = download?.status === 'DOWNLOADING' && download.total > 0;
  const name = nameOfFile(file);
  const length = file.seconds > 0 ? formatClock(file.seconds) : '';
  const facts = [
    // Two scans of one book differ in nothing but this.
    file.format || file.extension.toUpperCase(),
    busy ? `${formatSize(download.done)} of ${formatSize(download.total)}` : formatSize(file.size),
    length,
    download?.status === 'COMPLETED' ? 'Downloaded' : download?.status === 'PAUSED' ? 'Paused' : '',
  ].filter(Boolean);
  return (
    <Press
      accessibilityLabel={[name, ...facts.map(fact => (fact === length ? sayClock(file.seconds) : fact))].join(', ')}
      accessibilityRole="button"
      onPress={() => onOpen(file)}
      shrink={0.98}
      style={styles.row}
      testID="file_row"
    >
      <View style={styles.flex}>
        <Txt kind="item">{name}</Txt>
        <Txt kind="label" tone="muted">
          {facts.join(' · ')}
        </Txt>
      </View>
      <DownloadButton fileId={file.fileId} file={file} />
    </Press>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  filterBar: { flexGrow: 0 },
  filters: {
    gap: space.s,
    paddingHorizontal: space.gutter,
    paddingVertical: space.s,
  },
  row: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingLeft: space.gutter,
    paddingRight: space.s,
    paddingVertical: space.m,
  },
});
