import React, { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';
import { features } from '../config';
import { usePrefs } from '../state/prefs';
import { colorsFromCover, darkColors, lightColors, type Colors } from './colors';
import { colorOfLook, lookAt, useLook } from './looks';

export type { Colors };

export const space = { xs: 4, s: 8, m: 12, gutter: 16, l: 24, xl: 32 } as const;
export const radius = { s: 8, m: 14, l: 22, xl: 30, pill: 999 } as const;

/**
 * The app's own letters. They come with it: on phones where people choose their own typeface, Android's turns into that
 * one, and every page would look different on every phone.
 */
export const TEXT = 'Figtree';
const TITLE = 'Bricolage';

/** Labels and text start at 13. */
export const type = {
  /** What a page is called. */
  page: { fontFamily: TITLE, fontSize: 27, lineHeight: 33, fontWeight: '700', letterSpacing: -0.6 },
  display: { fontFamily: TITLE, fontSize: 32, lineHeight: 38, fontWeight: '700', letterSpacing: -0.8 },
  title: { fontFamily: TITLE, fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontFamily: TEXT, fontSize: 16, lineHeight: 21, fontWeight: '600', letterSpacing: -0.1 },
  item: { fontFamily: TEXT, fontSize: 15, lineHeight: 20, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontFamily: TEXT, fontSize: 16, lineHeight: 25 },
  label: { fontFamily: TEXT, fontSize: 14, lineHeight: 19 },
  small: { fontFamily: TEXT, fontSize: 13, lineHeight: 17 },
} as const;

const ColorContext = createContext<Colors>(darkColors);
export const useColors = () => useContext(ColorContext);

export function useIsDark() {
  const choice = usePrefs(s => s.appearance);
  const system = useColorScheme();
  return choice === 'system' ? system === 'dark' : choice === 'dark';
}

/** A cover to take colours from. `key` names the book it belongs to. */
export interface CoverSource {
  key: string;
  picture: string | undefined | null;
}

function useColorsOf(picture: string | undefined | null, dark: boolean): Colors {
  const look = useLook(picture);
  useEffect(() => {
    if (picture && !look && features.coverColours) lookAt(picture);
  }, [picture, look]);
  const color = picture && look ? colorOfLook(look, picture) : null;
  if (!color) return dark ? darkColors : lightColors;
  return colorsFromCover(color, dark);
}

/** Colours for the whole app, from the cover of `book`. */
export function ThemeProvider({ book, children }: { book: CoverSource | null; children: ReactNode }) {
  const colors = useColorsOf(book?.picture, useIsDark());
  return <ColorContext.Provider value={colors}>{children}</ColorContext.Provider>;
}

/** Gives what's inside it the colours of a cover, or leaves them as they are when `itemId` is missing. */
export function CoverTheme({
  itemId,
  cover,
  dark,
  children,
}: {
  itemId: string | undefined;
  cover: string | undefined | null;
  dark?: boolean;
  children: ReactNode;
}) {
  const around = useColors();
  const appDark = useIsDark();
  const own = useColorsOf(cover, dark ?? appDark);
  return <ColorContext.Provider value={itemId ? own : around}>{children}</ColorContext.Provider>;
}

/** Gives what's inside it colours that were taken from somewhere else on the screen. */
export const WithColors = ColorContext.Provider;

/** Phone, small tablet, large tablet: tabs move from the bottom to a rail to a drawer. */
export function useLayout() {
  const { width, height, fontScale } = useWindowDimensions();
  const wide = width >= 600;
  // `lying`: a phone held sideways, with little room from top to bottom.
  // `fontScale` lets anything with a fixed height leave room for larger text.
  return { width, wide, lying: wide && height < 500, expanded: width >= 1000, fontScale };
}
