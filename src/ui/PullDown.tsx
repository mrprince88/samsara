import React, { useState } from 'react';
import { RefreshControl, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { refreshLists, whyNot } from '../state/lists';
import { showMessage } from '../state/messages';
import { useColors } from '../theme';

/** Pulled down, a page with curated lists on it has them read again. */
export function PullDown(props: Partial<RefreshControlProps>) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const refresh = () => {
    setBusy(true);
    refreshLists(true)
      .then(
        () => showMessage('The curated lists are up to date.'),
        error => showMessage(whyNot(error)),
      )
      .finally(() => setBusy(false));
  };
  return (
    <RefreshControl
      {...props}
      colors={[colors.primary]}
      onRefresh={refresh}
      progressBackgroundColor={colors.raised}
      progressViewOffset={insets.top}
      refreshing={busy}
    />
  );
}
