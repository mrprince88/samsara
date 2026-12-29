import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { useColors } from '../theme';
import { FullMessage } from './base';

/** A web page with a loading line along its top. */
export function WebPage({
  url,
  onUrl,
  onTitle,
}: {
  url: string;
  onUrl?: (url: string) => void;
  onTitle?: (title: string) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);
  return (
    <View style={[styles.flex, { paddingBottom: insets.bottom }]}>
      <WebView
        key={attempt}
        allowsFullscreenVideo
        domStorageEnabled
        onLoadProgress={e => setProgress(e.nativeEvent.progress)}
        onNavigationStateChange={e => {
          onUrl?.(e.url);
          if (e.title && !e.title.startsWith('http')) onTitle?.(e.title);
        }}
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
