import React, { useEffect } from 'react';
import { Linking } from 'react-native';
import { showMessage } from '../state/messages';
import { noticeSeen, useNotices } from '../state/notices';
import { Dialog } from './overlay';

const STORE = 'market://details?id=org.samsara.app';
const openStore = () => Linking.openURL(STORE).catch(() => showMessage("The app store won't open."));

/** The owner's announcements: quiet ones as a message, important ones as a dialog. */
export function Notices() {
  const { update, notice } = useNotices();
  useEffect(() => {
    if (update === 'offered')
      showMessage('A new version is ready.', {
        title: 'Update',
        onPress: openStore,
      });
  }, [update]);
  useEffect(() => {
    if (!notice || notice.asks) return;
    const { link } = notice;
    showMessage(
      notice.heading || notice.body,
      link
        ? {
            title: notice.yes || 'Open',
            onPress: () => Linking.openURL(link),
          }
        : undefined,
    );
    noticeSeen(notice.id);
  }, [notice]);
  return (
    <>
      <Dialog
        visible={update === 'needed'}
        title="Time for an update"
        text="This version no longer works. Get the new one to carry on reading."
        confirm="Update"
        cancel={null}
        onConfirm={openStore}
      />
      <Dialog
        visible={update !== 'needed' && Boolean(notice?.asks)}
        title={notice?.heading || ' '}
        text={notice?.body}
        confirm={notice?.yes || 'OK'}
        cancel={notice?.no || null}
        onConfirm={() => {
          if (notice?.link) Linking.openURL(notice.link).catch(() => {});
          if (notice) noticeSeen(notice.id);
        }}
        onCancel={() => notice && noticeSeen(notice.id)}
      />
    </>
  );
}
