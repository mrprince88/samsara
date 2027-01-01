import React, { useEffect, useRef, useState } from 'react';
import { findNodeHandle, StyleSheet, View, type ViewInstance } from 'react-native';
import { WebView } from 'react-native-webview';
import { AD_HOSTS, mayGoTo, messageOf, readPage, startPage } from '../data/page';
import { isGone, isNowhere } from '../data/pageCopy';
import { Device } from '../native';

/** What became of an article's page. */
export type Outcome =
  | { type: 'text'; html: string; author: string }
  /** The text is what everyone gets. */
  | { type: 'settled' }
  /** Its website has to show it, and may have asked its reader to subscribe. */
  | { type: 'website'; asks?: boolean }
  /** The website doesn't have it any more, or is gone itself. */
  | { type: 'gone' }
  /** It didn't come, and nobody knows why. */
  | { type: 'failed' };

/** How long a page has to arrive, and then to give its text. Longer than this nobody waits, and the website can still be opened. */
const PATIENCE = 20_000;

/** What isn't on this list goes to another app without asking, so `mayGoTo` decides instead. */
const ANYWHERE = ['*'];

/**
 * Opens the page of an article out of sight and asks it for its text. It has to have the size of a screen, as what a
 * website shows depends on it.
 */
export function PageReader({ link, onOutcome }: { link: string; onOutcome: (outcome: Outcome) => void }) {
  const box = useRef<ViewInstance>(null);
  const web = useRef<WebView>(null);
  const tell = useRef(onOutcome);
  const met = useRef(false);
  const asked = useRef(false);
  const answered = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const beginWait = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!answered.current) tell.current({ type: 'website' });
    }, PATIENCE);
  };
  // The page only starts to load once it's known whom not to ask for anything.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    tell.current = onOutcome;
  });
  useEffect(() => {
    let current = true;
    const view = findNodeHandle(box.current);
    const start = () => current && setReady(true);
    if (!view) start();
    else Device.quietPage(view, AD_HOSTS).then(start, start);
    beginWait();
    return () => {
      current = false;
      clearTimeout(timer.current);
    };
  }, []);
  const lost = useRef(false);
  const answer = (outcome: Outcome) => {
    // What a website shows instead of the page isn't the page.
    if (lost.current) return;
    lost.current = outcome.type === 'gone' || outcome.type === 'failed';
    answered.current = true;
    tell.current(outcome);
  };
  return (
    <View
      ref={box}
      accessibilityElementsHidden
      collapsable={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.unseen}
    >
      <WebView
        ref={web}
        allowsFullscreenVideo={false}
        domStorageEnabled
        injectedJavaScript={startPage}
        mediaPlaybackRequiresUserAction
        onError={({ nativeEvent }) => answer({ type: isNowhere(nativeEvent.description) ? 'gone' : 'failed' })}
        onHttpError={({ nativeEvent }) => {
          if (isGone(nativeEvent.statusCode)) answer({ type: 'gone' });
        }}
        // What's given to a page as it starts can still end up in the empty one before it. The page takes this only once.
        onLoadProgress={() => {
          if (!met.current) web.current?.injectJavaScript(startPage);
        }}
        onMessage={({ nativeEvent }) => {
          const message = messageOf(nativeEvent.data);
          switch (message?.type) {
            case 'ready':
              met.current = true;
              if (!answered.current) beginWait();
              // A page that sends its visitors on to another says this twice.
              if (!asked.current) web.current?.injectJavaScript(readPage);
              break;
            case 'text':
              asked.current = true;
              answer({ type: 'text', html: message.html, author: message.author });
              break;
            case 'settled':
              answer({ type: 'settled' });
              break;
            case 'notice':
              answer({ type: 'website', asks: true });
              break;
            case 'nothing':
              answer({ type: 'website' });
          }
        }}
        onRenderProcessGone={() => answer({ type: 'website' })}
        // Left to itself, the web view hands every address it can't open to another app.
        onShouldStartLoadWithRequest={({ url }) => mayGoTo(url)}
        originWhitelist={ANYWHERE}
        setSupportMultipleWindows={false}
        source={ready ? { uri: link } : undefined}
        style={styles.web}
        testID="page_reader"
        thirdPartyCookiesEnabled={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: { ...StyleSheet.absoluteFill, opacity: 0 },
  web: { flex: 1 },
});
