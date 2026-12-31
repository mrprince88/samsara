import { createContext, useContext, useEffect, useRef } from 'react';
import { AccessibilityInfo, type PressableProps, type TextInstance } from 'react-native';
import { create } from 'zustand';

/** Whether TalkBack, or another screen reader, is reading the app aloud. */
const useVoice = create(() => ({ on: false }));
AccessibilityInfo.isScreenReaderEnabled().then(on => useVoice.setState({ on }));
AccessibilityInfo.addEventListener('screenReaderChanged', on => useVoice.setState({ on }));
export const useScreenReader = () => useVoice(s => s.on);
export const isScreenReaderOn = () => useVoice.getState().on;

/** Says something that would otherwise only be seen. */
export function say(text: string) {
  if (isScreenReaderOn()) AccessibilityInfo.announceForAccessibility(text);
}

/** Long enough for a page to have slid into place. */
const SETTLED = 450;
/** Long enough for a sheet to have closed. A screen reader goes back to its button then, and has to be led on after that. */
export const SHEET_CLOSED = 1300;

/**
 * Give the result to a page's title. A screen reader then starts there, instead of saying nothing about the page
 * having changed. It starts there again whenever `about` changes.
 */
export function useReadFirst(about: string | number | undefined = '', wait = SETTLED) {
  const title = useRef<TextInstance>(null);
  useEffect(() => {
    if (about === undefined) return;
    const timer = setTimeout(() => {
      if (title.current && isScreenReaderOn()) AccessibilityInfo.sendAccessibilityEvent(title.current, 'focus');
    }, wait);
    return () => clearTimeout(timer);
  }, [about, wait]);
  return title;
}

/** How to delete the row this is in, for those who can't swipe it away. */
export const RowRemoval = createContext<(() => void) | null>(null);

export function useRowRemoval(): Pick<PressableProps, 'accessibilityActions' | 'onAccessibilityAction'> {
  const remove = useContext(RowRemoval);
  if (!remove) return {};
  return { accessibilityActions: [{ name: 'delete', label: 'Delete' }], onAccessibilityAction: remove };
}
