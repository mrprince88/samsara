import { useRoute } from '@react-navigation/native';
import React, { useState } from 'react';
import { Device } from '../native';
import type { Route } from '../nav/types';
import { showMessage } from '../state/messages';
import { useColors } from '../theme';
import { IconButton } from '../ui/base';
import { Screen, TopBar } from '../ui/screen';
import { WebPage } from '../ui/WebPage';

export function WebScreen() {
  const { url, title: given } = useRoute<Route<'Web'>>().params;
  const colors = useColors();
  const [title, setTitle] = useState(given);
  const [current, setCurrent] = useState(url);
  return (
    <Screen>
      <TopBar
        quiet
        title={title}
        right={
          <IconButton
            name="copy"
            label="Copy link"
            color={colors.primary}
            onPress={() => {
              Device.copyText(current);
              showMessage('Link copied');
            }}
            testID="copy_link"
          />
        }
      />
      <WebPage url={url} onUrl={setCurrent} onTitle={setTitle} />
    </Screen>
  );
}
