import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { nameOfFile } from '../data/text';
import type { BookFile } from '../data/types';
import { Downloads } from '../native';
import { startDownload, useDownload, type Download } from '../state/downloads';
import { useColors } from '../theme';
import { IconButton, ProgressRing } from './base';
import type { IconName } from './icons';
import { Burst } from './motion';
import { say } from './voice';

const ICON: Record<Download['status'], { icon: IconName; label: (name: string) => string }> = {
  QUEUED: { icon: 'clock', label: name => `${name} is waiting to download. Pause` },
  DOWNLOADING: { icon: 'pause', label: name => `Downloading ${name}. Pause` },
  PAUSED: { icon: 'download', label: name => `Continue downloading ${name}` },
  FAILED: { icon: 'retry', label: name => `${name} couldn't be downloaded. Try again` },
  COMPLETED: { icon: 'trash', label: name => `Delete the download of ${name}` },
  REMOVED: { icon: 'download', label: name => `Download ${name}` },
};

const act = (download: Download) => {
  switch (download.status) {
    case 'QUEUED':
    case 'DOWNLOADING':
      return Downloads.pause(download.id);
    case 'COMPLETED':
      return Downloads.remove(download.id);
    default:
      return Downloads.resume(download.id);
  }
};

/** True for a moment after a download finishes in front of you. */
function useJustDone(status: Download['status'] | undefined, name: string) {
  const [done, setDone] = useState(false);
  const before = useRef(status);
  useEffect(() => {
    const finished = status === 'COMPLETED' && before.current !== undefined && before.current !== 'COMPLETED';
    before.current = status;
    if (!finished) return;
    say(`${name} downloaded`);
    setDone(true);
    const timer = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(timer);
  }, [status, name]);
  return done;
}

interface Props {
  fileId: string;
  file?: BookFile;
  /** What to call it, if there's something better than what its file is called. */
  title?: string;
}

/** Shows how a file's download is going, and does the next sensible thing when pressed. */
export function DownloadButton({ fileId, file, title }: Props) {
  const colors = useColors();
  const download = useDownload(fileId);
  const about = download?.request ?? file;
  const name = title ?? (about ? nameOfFile(about) : 'this book');
  const done = useJustDone(download?.status, name);
  if (!download) {
    return (
      <IconButton
        name="download"
        label={ICON.REMOVED.label(name)}
        color={colors.primary}
        onPress={() => file && startDownload(file)}
        testID="download"
      />
    );
  }
  const { icon, label } = ICON[download.status];
  const waiting = download.status === 'QUEUED' || (download.status === 'DOWNLOADING' && download.total === 0);
  const running = download.status === 'DOWNLOADING' || download.status === 'QUEUED';
  return (
    <View style={styles.box}>
      {waiting ? (
        <ActivityIndicator color={colors.primary} size={34} style={styles.around} />
      ) : (
        running && (
          <View style={styles.around}>
            <ProgressRing value={download.done / download.total} size={36} color={colors.primary} />
          </View>
        )
      )}
      <Burst on={done} colors={[colors.primary, colors.accent, colors.text]} reach={30} />
      <IconButton
        name={done ? 'check' : icon}
        label={label(name)}
        size={running ? 16 : 22}
        color={download.status === 'FAILED' ? colors.danger : colors.primary}
        // A tick isn't there to be pressed; the bin is on its way.
        onPress={() => done || act(download)}
        testID={`download_${download.status.toLowerCase()}`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 48, height: 48 },
  around: { position: 'absolute', left: 6, top: 6, width: 36, height: 36 },
});
