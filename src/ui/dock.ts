import { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePlayer } from '../state/player';
import { space, useLayout } from '../theme';
import { glideTo } from './motion';
import { useScreenReader } from './voice';

/** The tab bar floats over the page, with the player bar on top of it while something is loaded. */
export const TAB_BAR = 64;
export const PLAYER_BAR = 64;
export const DOCK_GAP = 8;
/** On a tablet the tabs stand at the side instead. */
const RAIL = 92;
const DRAWER = 220;

/** How wide the tabs at the side are, beside a camera that's cut out of the screen there. */
export function useSide() {
  const { wide, expanded } = useLayout();
  const { left } = useSafeAreaInsets();
  return wide ? (expanded ? DRAWER : RAIL) + left : 0;
}

/** How much of the screen's width the tabs leave to the page. */
export const usePane = () => useLayout().width - useSide();

/** How much of the bottom of a page the bars cover. */
export function useDockHeight() {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const loaded = usePlayer(s => s.index >= 0);
  if (wide) return 0;
  return Math.max(insets.bottom, DOCK_GAP) + TAB_BAR + DOCK_GAP + (loaded ? PLAYER_BAR + DOCK_GAP : 0);
}

/**
 * Room to leave under the last thing on a page. For a screen reader the bars stand below the page instead of over
 * it, as they would hide whatever it's reading.
 */
export function useDockSpace() {
  const height = useDockHeight();
  return (useScreenReader() ? 0 : height) + space.l;
}

/** Raises the bar over the keyboard while there's a field in it, and says whether it's up there. */
export function useKeyboardLift(on: boolean) {
  const insets = useSafeAreaInsets();
  const lift = useRef(new Animated.Value(0)).current;
  const [isUp, setIsUp] = useState(false);
  useEffect(() => {
    if (!on) {
      lift.setValue(0);
      setIsUp(false);
      return;
    }
    const shown = Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
      setIsUp(true);
      glideTo(lift, Math.min(0, endCoordinates.screenY - Dimensions.get('window').height + insets.bottom), 160);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => {
      setIsUp(false);
      glideTo(lift, 0, 160);
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [insets.bottom, lift, on]);
  return [lift, isUp] as const;
}
