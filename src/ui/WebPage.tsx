import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { isArchive } from '../data/onlineReader';
import { useColors, useIsDark } from '../theme';
import { openWebsite } from './ArticleActions';
import { FullMessage } from './base';

/** What isn't on this list goes to another app without asking, so `stays` decides instead. */
const ANYWHERE = ['*'];

/**
 * A page of the archive, with a loading line along its top. Every other website opens in the browser, which shows whose it
 * is: here nobody could tell, and this is where people give the archive their password.
 */
export function WebPage({
  url,
  onUrl,
  onTitle,
  script,
  onSaid,
}: {
  url: string;
  onUrl?: (url: string) => void;
  onTitle?: (title: string) => void;
  /** Runs in the page once it's there. */
  script?: string;
  /** What the script has to say, and the address of the page it says that from. */
  onSaid?: (said: string, from: string) => void;
}) {
  const colors = useColors();
  const dark = useIsDark();
  const insets = useSafeAreaInsets();
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const stays = (to: string) => {
    if (isArchive(to) || /^about:/i.test(to)) return true;
    if (/^https?:/i.test(to)) openWebsite(to, { background: colors.background, dark });
    else if (/^mailto:/i.test(to)) Linking.openURL(to).catch(() => {});
    return false;
  };
  return (
    <View style={[styles.flex, { paddingBottom: insets.bottom }]}>
      <WebView
        key={attempt}
        allowsFullscreenVideo
        domStorageEnabled
        injectedJavaScript={script}
        onLoadProgress={e => setProgress(e.nativeEvent.progress)}
        onNavigationStateChange={e => {
          onUrl?.(e.url);
          if (e.title && !e.title.startsWith('http')) onTitle?.(e.title);
        }}
        onMessage={({ nativeEvent }) => onSaid?.(nativeEvent.data, nativeEvent.url)}
        onShouldStartLoadWithRequest={({ url: to }) => stays(to)}
        originWhitelist={ANYWHERE}
        renderError={() => (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
            <FullMessage
              icon="book"
              title="This page won't load"
              text="Check your connection."
              action="Try again"
              onAction={() => setAttempt(n => n + 1)}
            />
          </View>
        )}
        source={{ uri: url }}
        style={{ backgroundColor: colors.background }}
        testID="web_view"
        thirdPartyCookiesEnabled={false}
      />
      {progress < 1 ? (
        <View pointerEvents="none" style={styles.track}>
          <View
            style={{
              height: 3,
              width: `${Math.max(0.05, progress) * 100}%`,
              backgroundColor: colors.primary,
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  track: { position: 'absolute', left: 0, right: 0, top: 0, height: 3 },
});
