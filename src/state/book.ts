import { useFocusEffect } from '@react-navigation/native';
import { useCallback } from 'react';
import { create } from 'zustand';
import type { CoverSource } from '../theme';
import { useCurrentTrack } from './player';

/** The books in view, which the app takes its colours from. */
const useInView = create<{ open: CoverSource | null; front: CoverSource | null }>(() => ({ open: null, front: null }));

/** The book at the front of the featured shelf. */
export function setFrontBook(front: CoverSource) {
  if (useInView.getState().front?.key !== front.key) useInView.setState({ front });
}

/** Lights a home for as long as it's open and shows this part of it. */
export function useFrontWhen(shown: boolean, key: string | undefined, picture: string | undefined | null) {
  useFocusEffect(
    useCallback(() => {
      if (shown && key) setFrontBook({ key, picture });
    }, [key, picture, shown]),
  );
}

/** The books whose pages have nothing on them, because they're gone or won't load. */
const useNothing = create<Record<string, true>>(() => ({}));

export function setUnavailable(itemId: string, unavailable: boolean) {
  const { [itemId]: before, ...others } = useNothing.getState();
  if (unavailable !== (before === true))
    useNothing.setState(unavailable ? { ...others, [itemId]: true } : others, true);
}

export const useUnavailable = (itemId: string) => useNothing(s => s[itemId] === true);

/** Marks a book's page as the one being looked at, for as long as it is. */
export function useBookInView(key: string, picture: string | undefined | null) {
  useFocusEffect(
    useCallback(() => {
      const open = { key, picture };
      useInView.setState({ open });
      return () => {
        if (useInView.getState().open === open) useInView.setState({ open: null });
      };
    }, [key, picture]),
  );
}

export const useOpenBook = () => useInView(s => s.open);

/** The book at the front of the featured shelf lights the app. Until there is one, the book playing does. */
export function useAppBook(): CoverSource | null {
  const track = useCurrentTrack();
  const front = useInView(s => s.front);
  return front ?? (track ? { key: track.itemId, picture: track.cover } : null);
}
