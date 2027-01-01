import { StackActions } from '@react-navigation/native';
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { create } from 'zustand';
import { articleAfter, useArticle, useIsSaved } from '../data/articles';
import { useEntry, type Placed } from '../data/lists';
import { Device } from '../native';
import { navigationRef } from '../nav/actions';
import { setSaved, useToday } from '../state/articles';
import { showMessage } from '../state/messages';
import { useColors } from '../theme';
import { Button, Txt } from './base';
import { DOCK_GAP, TAB_BAR } from './dock';
import { markEntry } from './entry';
import type { IconName } from './icons';
import { Burst, glideTo } from './motion';
import { Round } from './PageActions';
import { useScreenReader } from './voice';

/** What the bar at the bottom and the page of an article have to know of each other. */
export const useReading = create(() => ({
  /** Someone is reading on, and the bars have stepped aside. */
  away: false,
  /** The choice of letters and paper is open. */
  setting: false,
  /** What there is to do with an article that can't be read here. */
  instead: null as Instead | null,
}));

interface Instead {
  /** Of the article. */
  id: string;
  title: string;
  icon?: IconName;
  onPress: () => void;
  testID: string;
}

export function setBarsAway(away: boolean) {
  if (useReading.getState().away !== away) useReading.setState({ away });
}

/** From 0 to 1, how far the bars have gone. For a screen reader they never go, and neither do they off an article's page. */
export function useBarsAway(onArticle = true): [value: Animated.Value, away: boolean] {
  const reader = useScreenReader();
  const away = useReading(s => s.away) && !reader && onArticle;
  const value = useRef(new Animated.Value(away ? 1 : 0)).current;
  useEffect(() => glideTo(value, away ? 1 : 0, 220), [away, value]);
  return [value, away];
}

/** Opens a website in the browser chosen on the phone, over the app and in a bar of this colour. */
export function openWebsite(link: string, { background, dark }: { background: string; dark: boolean }) {
  if (!Device.openInBrowser(link, background, dark)) showMessage('There’s no browser to open it in');
}

/** The article that comes after this one takes its place, so that going back leads to where someone started. */
export const openNext = (id: string) => navigationRef.dispatch(StackActions.replace('Article', { id }));

/**
 * What can be done with an article, where a thumb finds it: go on to the next, keep it, choose the letters. One that can't
 * be read here has the way to it in the first place, and the next one is right below it on the page.
 */
export function ArticleActions({ id, style }: { id: string; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  const article = useArticle(id);
  const saved = useIsSaved(id);
  const entry = useEntry(id);
  const { ids } = useToday();
  const instead = useReading(s => (s.instead?.id === id ? s.instead : null));
  const goOn = () => {
    const next = articleAfter(id, ids);
    if (next) openNext(next.id);
    else navigationRef.dispatch(StackActions.popToTop());
  };
  if (!article) return null;
  return (
    <View style={[styles.row, style]}>
      {instead ? (
        <Button
          icon={instead.icon}
          inBar
          onPress={instead.onPress}
          style={styles.next}
          testID={instead.testID}
          title={instead.title}
        />
      ) : (
        <Button inBar onPress={goOn} style={styles.next} testID="next_article" title="Next article" />
      )}
      {entry ? (
        <EssayMarks entry={entry} />
      ) : (
        <Round
          icon={saved ? 'bookmark_filled' : 'bookmark'}
          label={saved ? 'Remove from saved' : 'Save this article'}
          color={saved ? colors.accent : colors.text}
          selected={saved}
          onPress={() => setSaved(article, !saved)}
          testID="save_article"
        >
          <Burst on={saved} colors={[colors.primary, colors.accent, colors.text]} />
        </Round>
      )}
      <Round label="Letters and paper" onPress={() => useReading.setState({ setting: true })} testID="article_text">
        <Txt kind="title" allowFontScaling={false}>
          Aa
        </Txt>
      </Round>
    </View>
  );
}

/** An essay on a curated list is ticked off, or up next, like everything else there. */
function EssayMarks({ entry }: { entry: Placed }) {
  const colors = useColors();
  const { mark } = entry;
  return (
    <>
      <Round
        icon="check"
        label="Read"
        color={mark === 'done' ? colors.accent : colors.text}
        selected={mark === 'done'}
        onPress={() => markEntry(entry, 'done')}
        testID="entry_done"
      >
        <Burst on={mark === 'done'} colors={[colors.primary, colors.accent, colors.text]} />
      </Round>
      <Round
        icon={mark === 'next' ? 'bookmark_filled' : 'bookmark'}
        label="Up next"
        color={mark === 'next' ? colors.accent : colors.text}
        selected={mark === 'next'}
        onPress={() => markEntry(entry, 'next')}
        testID="entry_next"
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: DOCK_GAP },
  next: { flex: 1, height: TAB_BAR },
});
