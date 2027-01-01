import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useEffect, useRef, useState } from 'react';
import { Share } from 'react-native';
import { getFile, isLeftAtEnd, keepPage, pageOf, useDetail } from '../data/library';
import { onlinePlaceOf, onlineReaderUrl, watchPages } from '../data/onlineReader';
import type { Nav, Route } from '../nav/types';
import { useDownload } from '../state/downloads';
import { finishBook } from '../state/finished';
import { useColors } from '../theme';
import { IconButton } from '../ui/base';
import { DownloadButton } from '../ui/DownloadButton';
import { Dialog } from '../ui/overlay';
import { Pages } from '../ui/Pages';
import { Screen, TopBar } from '../ui/screen';
import { WebPage } from '../ui/WebPage';

/** Archive.org's own page viewer, for reading straight away or borrowing. */
export function OnlineReaderScreen() {
  const { itemId, fileId } = useRoute<Route<'OnlineReader'>>().params;
  const navigation = useNavigation<Nav>();
  const colors = useColors();
  const detail = useDetail(itemId);
  const [file] = useState(() => getFile(fileId));
  // What its place is kept under. A lent book may have no file that's known here.
  const key = fileId || itemId;
  // An issue of a comic may have no file of its own, but the archive knows it by name.
  const [name] = useState(() => file?.name ?? (detail?.inside ? fileId.slice(itemId.length + 1) : null));
  const [url] = useState(() => onlineReaderUrl(itemId, name, pageOf(key)));
  const status = useDownload(fileId)?.status;
  const [asking, setAsking] = useState(false);

  // Offer the offline copy once it lands, not when it was there all along.
  const before = useRef(status);
  useEffect(() => {
    if (status === 'COMPLETED' && before.current && before.current !== 'COMPLETED') setAsking(true);
    before.current = status;
  }, [status]);

  // Few turn the empty pages at the end of a scan as well.
  useEffect(
    () => () => {
      if (isLeftAtEnd(key)) finishBook(itemId, '');
    },
    [key, itemId],
  );

  const openOffline = () => {
    setAsking(false);
    navigation.goBack();
    navigation.navigate('Reader', { fileId });
  };

  return (
    <Pages>
      <Screen>
        <TopBar
          close
          title={detail?.title}
          right={
            <>
              <IconButton
                name="share"
                label="Share"
                color={colors.primary}
                onPress={() =>
                  Share.share({
                    message: `${detail?.title ?? ''}\nhttps://archive.org/details/${itemId}`,
                  })
                }
              />
              {!file || detail?.lent ? null : status === 'COMPLETED' ? (
                <IconButton
                  name="book"
                  label="Read the downloaded copy"
                  color={colors.primary}
                  onPress={openOffline}
                  testID="open_offline"
                />
              ) : (
                <DownloadButton fileId={fileId} file={file} title={detail?.title} />
              )}
            </>
          }
        />
        <WebPage
          url={url}
          script={watchPages}
          onSaid={(said, from) => {
            const place = onlinePlaceOf(said, from);
            if (!place) return;
            keepPage(key, place.page, place.pages);
            if (place.last === place.pages) finishBook(itemId, '');
          }}
        />
        <Dialog
          visible={asking}
          title="Your copy is ready"
          text="Carry on with the downloaded book? It works without a connection."
          confirm="Open it"
          cancel="Stay here"
          onConfirm={openOffline}
          onCancel={() => setAsking(false)}
        />
      </Screen>
    </Pages>
  );
}
