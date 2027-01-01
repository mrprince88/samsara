import { Animated } from 'react-native';
import { navigationRef } from '../nav/actions';
import type { Colors } from '../theme';
import { EASE, isStill, OPENS, settleTo, SHUTS } from '../ui/motion';
import { placeOf, type Box, type Place } from '../ui/place';

/** From 0, the bar at the bottom, to 1, the player all over the screen. They're one thing, that grows and shrinks. */
export const risen = new Animated.Value(0);

interface Bar {
  box: Box;
  colors: Colors;
}

const bars: Bar[] = [];

/** There's one over the tabs, and another over a book that's read aloud. */
export function addBar(bar: Bar) {
  bars.push(bar);
  return () => void bars.splice(bars.indexOf(bar), 1);
}

export interface BarPlace {
  at: Place;
  colors: Colors;
}

/** Where the player comes from, and goes back to. Null if there's no bar in sight. */
export function barPlace(): BarPlace | null {
  const bar = bars[bars.length - 1];
  const at = placeOf(bar?.box.current);
  return at && { at, colors: bar.colors };
}

/** How far a finger has pulled it, while there's one on it. */
let pulled: number | null = null;
let letGo: ((open: boolean) => void) | null = null;
let wasPulled = false;
/** How far the finger was ahead when the player got there, and when that was. */
let ahead = { part: 0, at: 0 };
const CATCHES_UP = 160;

/** Stays under the finger, or gets there from where it is in a moment. */
function follow(part: number) {
  pulled = Math.max(0, Math.min(1, part));
  const left = Math.max(0, 1 - (Date.now() - ahead.at) / CATCHES_UP);
  risen.setValue(Math.max(0, pulled - ahead.part * left));
}

export const openPlayer = () => navigationRef.navigate('Player');

/** A finger pulls the bar up. */
export function pullUp(part: number) {
  if (pulled === null) {
    pulled = 0;
    openPlayer();
  }
  if (letGo) follow(part);
  else pulled = part;
}

/** It has let go, and wants the player `open` or not. */
export function endPull(open: boolean) {
  const end = letGo;
  letGo = null;
  pulled = null;
  wasPulled = end !== null;
  end?.(open);
}

export function settle(open: boolean, then?: () => void) {
  const toValue = open ? 1 : 0;
  // A finger had it until now.
  if (wasPulled) {
    wasPulled = false;
    return settleTo(risen, toValue, then, SHUTS);
  }
  if (isStill()) {
    risen.setValue(toValue);
    return then?.();
  }
  Animated.timing(risen, { toValue, duration: open ? OPENS : SHUTS, easing: EASE, useNativeDriver: true }).start(
    ({ finished }) => finished && then?.(),
  );
}

/** The player is there. It rises, or hangs on the finger that's pulling it, and `then` is told how that ended. */
export function rise(then: (open: boolean) => void) {
  const end = (open: boolean) => settle(open, () => then(open));
  if (pulled === null) return end(true);
  letGo = end;
  ahead = { part: pulled, at: Date.now() };
}

/** A finger pulls the player down. */
export const pullDown = (part: number) => follow(1 - part);
export function endPullDown() {
  pulled = null;
  wasPulled = true;
}
