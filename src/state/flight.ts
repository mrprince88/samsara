import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import type { Article } from '../data/articles';
import { useLayout } from '../theme';
import { isStill } from '../ui/motion';
import { placeOf, type Box, type Place } from '../ui/place';

/** What flies between where something was pressed and its page. */
export type Flown =
  | {
      kind: 'cover';
      uri: string | null;
      title: string;
      creator: string | null;
      mediaType?: string | null;
      /** How round its corners are on the page. */
      round: number;
      /** See `Cover`. */
      plainToo?: boolean;
    }
  | { kind: 'article'; article: Article };

/** Where something was pressed. */
interface Origin {
  key: string;
  box: Box;
  /** An article's picture on its card, and the words beside it, which only the card has. */
  picture?: Box;
  face?: ReactNode;
}

export interface Flight {
  origin: Origin;
  what: Flown;
  /** Its place where it was pressed, and its picture's. */
  small: Place;
  picture: Place | null;
  /** Its place on the page. An article's head finds that out for itself on the way there. */
  large: Place | null;
  /** How much of it there is to see on the page. */
  seen: number;
  back: boolean;
  /** Called once it's drawn where it sets out, and what it stands for can go. */
  begun: () => void;
}

export const useFlight = create<{ flight: Flight | null; landed: boolean }>(() => ({ flight: null, landed: false }));

/** Whether it's still on its way to its page. */
export const useIsFlying = (key: string) => useFlight(s => s.flight?.origin.key === key && !s.flight.back && !s.landed);

/** Whether it lies over its page, which it does for a moment longer. */
export const useIsUnder = (key: string) => useFlight(s => s.flight?.origin.key === key && !s.flight.back);

/** Takes something off its place, or puts it back, without anything being drawn anew. */
export const show = (box: Box, shown: boolean) => box.current?.setNativeProps({ style: { opacity: shown ? 1 : 0 } });

/** What was pressed last. Its page takes it along, to know where to go back to. */
let pressed: Origin | null = null;

/** Opens a page with `go`, and has `what` fly there. Anything that can't be seen or may not move just opens. */
export function flyTo(origin: Origin, what: Flown, large: Place | null, go: () => void) {
  const small = isStill() ? null : placeOf(origin.box.current);
  pressed = small && origin;
  if (!small) return go();
  const picture = placeOf(origin.picture?.current);
  // It's on its way before its page is made, or it would have to wait for that.
  useFlight.setState({
    landed: false,
    flight: { origin, what, small, picture, large, seen: 1, back: false, begun: go },
  });
}

const BACK = ['GO_BACK', 'POP'];

/** What's seen of it on the page: it may have been scrolled. */
export interface Seen {
  at: Place;
  seen: number;
}

/**
 * For the page something flies to. True while it's on its way, and its place there has to be left empty. When the page is
 * closed it flies back to where it was pressed, if both places are in sight.
 */
export function useFlown(key: string, box: Box, what: Flown, look: (at: Place) => Seen = at => ({ at, seen: 1 })) {
  const navigation = useNavigation();
  const { wide } = useLayout();
  const [origin] = useState(() => {
    const mine = pressed?.key === key ? pressed : null;
    if (mine) pressed = null;
    return mine;
  });
  const latest = useRef({ what, look });
  useEffect(() => {
    latest.current = { what, look };
  });
  useEffect(() => {
    if (!origin || wide) return;
    let going: 'no' | 'soon' | 'now' = 'no';
    return navigation.addListener('beforeRemove', event => {
      const { action } = event.data;
      if (going === 'now' || !BACK.includes(action.type) || isStill()) return;
      if (going === 'soon') return event.preventDefault();
      const large = placeOf(box.current);
      const small = placeOf(origin.box.current);
      if (!large || !small || useFlight.getState().flight) return;
      event.preventDefault();
      going = 'soon';
      const now = latest.current;
      const { at, seen } = now.look(large);
      const begun = () => {
        going = 'now';
        show(box, false);
        navigation.dispatch(action);
      };
      const picture = placeOf(origin.picture?.current);
      const flight = { origin, what: now.what, small, picture, large: at, seen, back: true, begun };
      useFlight.setState({ landed: false, flight });
    });
  }, [box, navigation, origin, wide]);
  return useIsFlying(key);
}
