import { useNavigation, useRoute } from '@react-navigation/native';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, DeviceEventEmitter } from 'react-native';
import { create } from 'zustand';
import type { Article } from '../data/articles';
import { goBack } from '../nav/actions';
import { useLayout, type CoverSource } from '../theme';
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
  | { kind: 'article'; article: Article }
  | GrownPage;

/** A whole page that a card grows into. */
export interface GrownPage {
  kind: 'page';
  /** The cover that lights it. Left out, it's the one that lights the app. */
  light?: CoverSource;
  /** What it begins with, drawn as it is there. */
  head: ReactNode;
  /** Where something from the card is on it, by where its head is. What it doesn't have goes as the card does. */
  placeFor?: (part: string, head: Place) => Place | undefined;
  /** It's in another tab, which takes the place of this one once nothing of that is to be seen. */
  isTab?: boolean;
}

type Size = Pick<Place, 'width' | 'height'>;

/** Something on a card that its page has as well, such as a cover. */
export interface Part {
  key: string;
  /** Its place on the card, and how it's turned there. */
  from: (card: Place) => Place;
  turn?: string;
  /** Draws it in one size. `stands` is how large it is on the card. */
  draw: (size: Size, stands: Size) => ReactNode;
}

/** Where something was pressed. */
export interface Pressed {
  /** It isn't seen there while it flies. */
  box: Box;
  /** Where it sets out from, if that's only a part of it. */
  frame?: Box;
  /** An article's picture on its card. */
  picture?: Box;
  /** What only the card has, such as its words. */
  face?: ReactNode;
  parts?: readonly Part[];
  /** A picture that's larger than what's seen of it: where all of it would be, and how it's drawn there. */
  poster?: { from: (card: Place) => Place; drawn: ReactNode };
  /** The picture there, if its page has another one. */
  cover?: { uri: string | null; round: number };
  /** A list has nothing but a small square of an article's picture, or of its subject's drawing. */
  thumb?: 'photo' | 'drawing';
  /** How round its corners are, and the colour it has. */
  round?: number;
  ground?: string;
  /** All that's written and drawn on its ground. That goes along, and the ground stays. */
  content?: Box;
  /** Nothing goes back there, unless what it opened is in sight as well. */
  once?: boolean;
  /** It's always in the same place, though it isn't there while the page is open. */
  fixed?: boolean;
  /** Brings it into sight, and says where it is then. */
  bring?: () => Place;
}

interface Origin extends Pressed {
  key: string;
  /** From 0, where it was pressed, to 1, its place on the page. */
  way: Animated.Value;
  /** Where it was then. */
  at?: Place;
}

export interface Flight {
  origin: Origin;
  what: Flown;
  /** Its place where it was pressed, and its picture's. */
  small: Place;
  picture: Place | null;
  /**
   * Its place on the page. An article's head finds that out for itself on the way there. On the way back it's null if
   * the page has been scrolled past it, and then all of the page goes back.
   */
  large: Place | null;
  /** How much of it there is to see on the page. */
  seen: number;
  back: boolean;
  /** When it set out. */
  since: number;
  /** Called once it's drawn where it sets out, and what it stands for can go. */
  begun: () => void;
}

interface Flying {
  flight: Flight | null;
  landed: boolean;
  /** The page has drawn what it shows first, or the one that's gone back to is under it again. */
  there: boolean;
  /** A window that grows over a page has covered all but a hair of it. Only then may that change. */
  covered: boolean;
}
export const useFlight = create<Flying>(() => ({ flight: null, landed: false, there: false, covered: false }));
export const pageIsThere = () => useFlight.setState({ there: true });

/** Whether it's still on its way to its page. */
export const useIsFlying = (key: string) => useFlight(s => s.flight?.origin.key === key && !s.flight.back && !s.landed);

/** Whether it's growing over what was there, which has to stay as it is for so long. */
export const isGrowing = ({ flight, covered }: Flying, key: string) =>
  flight !== null && flight.origin.key === key && !flight.back && !covered;

/** Whether it lies over its page, which it does for a moment longer. */
export const useIsUnder = (key: string) => useFlight(s => s.flight?.origin.key === key && !s.flight.back);

/** Takes something off its place, or puts it back, without anything being drawn anew. */
export const show = (box: Box, shown: boolean) => box.current?.setNativeProps({ style: { opacity: shown ? 1 : 0 } });

/** What was pressed last. Its page takes it along, to know where to go back to. */
let pressed: Origin | null = null;

/** Opens a page with `go`, and has `what` fly there. Anything that can't be seen or may not move just opens. */
export function flyTo(key: string, from: Pressed, what: Flown, large: Place | null, go: () => void) {
  const small = isStill() ? null : placeOf((from.frame ?? from.box).current);
  const origin: Origin = { ...from, key, way: new Animated.Value(0), at: small ?? undefined };
  pressed = small && origin;
  if (!small) return go();
  const picture = placeOf(origin.picture?.current);
  // It's on its way before its page is made, or it would have to wait for that.
  useFlight.setState({
    landed: false,
    there: false,
    covered: false,
    flight: { origin, what, small, picture, large, seen: 1, back: false, since: Date.now(), begun: go },
  });
}

/** Articles on the pages that are open, by page. Whoever reads on from one to the next goes back to the last of them. */
const standing = new Map<string, Pressed>();
export const standingOn = (page: string | undefined, key: string) => standing.get(`${page}/${key}`);

/** For a card that a page can go back to, though it was opened from somewhere else. */
export function useStanding(key: string, card: Pressed | null) {
  const { key: page } = useRoute();
  useEffect(() => {
    if (!card) return;
    const place = `${page}/${key}`;
    standing.set(place, card);
    return () => {
      if (standing.get(place) === card) standing.delete(place);
    };
  });
}

/** Where a part of something is when that's at `at`, which may not be where the layout has it now. */
function placeIn(box: Box, part: Box | undefined, at: Place): Place | null {
  const around = box.current?.getBoundingClientRect();
  const inside = part?.current?.getBoundingClientRect();
  if (!around || !inside) return null;
  const { width, height } = inside;
  return { x: at.x + inside.x - around.x, y: at.y + inside.y - around.y, width, height };
}

const BACK = ['GO_BACK', 'POP'];

/** The whole of a page, which goes out of sight when something else takes its place. */
export const PageBox = createContext<Box>({ current: null });
/** What a page begins with, to know how far it has been scrolled. */
export const HeadBox = createContext<Box | undefined>(undefined);

/** What's seen of it on the page: it may have been scrolled. */
export interface Seen {
  at: Place;
  seen: number;
}

/**
 * For the page something flies to. `isComing` while it's on its way, and its place there has to be left empty. When the
 * page is closed it flies back to where it was pressed, if that's in sight. `look` says what's seen of it on the page.
 */
export function useFlown(key: string, box: Box, what: Flown, look: (at: Place) => Seen = at => ({ at, seen: 1 })) {
  const navigation = useNavigation();
  const { wide } = useLayout();
  const page = useContext(PageBox);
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
    if (wide) return;
    let going: 'no' | 'soon' | 'now' = 'no';
    const stop = navigation.addListener('beforeRemove', event => {
      const { action } = event.data;
      if (going === 'now' || !BACK.includes(action.type) || isStill() || !navigation.isFocused()) return;
      if (going === 'soon') return event.preventDefault();
      const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };
      const isThere = origin && !origin.once && placeOf(origin.box.current);
      const stood = isThere ? undefined : standingOn(routes[index - 1]?.key, key);
      const to = stood ? { ...stood, key, way: new Animated.Value(1) } : origin?.once ? null : origin;
      if (!to || !placeOf((page.current ? page : box).current) || useFlight.getState().flight) return;
      const small = to.bring?.() ?? placeOf((to.frame ?? to.box).current) ?? (to.fixed ? to.at : null);
      if (!small) return;
      event.preventDefault();
      going = 'soon';
      const now = latest.current;
      const at = placeOf(box.current);
      const { at: large, seen } = at ? now.look(at) : { at: null, seen: 1 };
      const begun = () => {
        going = 'now';
        show(at && now.what.kind !== 'page' ? box : page.current ? page : box, false);
        navigation.dispatch(action);
      };
      const flight = {
        origin: to,
        what: now.what,
        small,
        picture: placeIn(to.box, to.picture, small),
        large,
        seen,
        back: true,
        since: Date.now(),
        begun,
      };
      useFlight.setState({ landed: false, there: false, covered: false, flight });
    });
    return () => {
      stop();
      if (going === 'now') pageIsThere();
    };
  }, [box, key, navigation, origin, page, wide]);
  return { isComing: useIsFlying(key), origin };
}

/* ---- Places that aren't pages of their own ---- */

/** Somewhere else in the app that was opened out of something: another tab, or what a search found. */
interface Gone {
  flight: Flight;
  where: () => string;
  /** What that said there. */
  here: string;
}
const isHere = ({ where, here }: Gone) => where() === here;

const gone: Gone[] = [];
/** Whoever wants to go back while it's still on its way there does so as soon as it has arrived. */
let isWaiting = false;
function onceThere(then: () => void) {
  if (isWaiting) return;
  isWaiting = true;
  const stop = useFlight.subscribe(({ flight }) => {
    if (flight) return;
    stop();
    // What has just arrived is drawn first, or it would still be taken for that.
    requestAnimationFrame(() => {
      isWaiting = false;
      then();
    });
  });
}

/** Until it's there, going back would be from where it set out. */
function holdBack(flight: Flight) {
  const hold = BackHandler.addEventListener('hardwareBackPress', () => {
    onceThere(() => DeviceEventEmitter.emit('hardwareBackPress'));
    return true;
  });
  const stop = useFlight.subscribe(now => {
    if (now.flight === flight) return;
    stop();
    hold.remove();
  });
  return hold;
}

/** By then it has set out. */
const WARMS = 30;
/** Further back than this, nobody remembers where they came from. */
const MOST = 8;

/**
 * Opens such a place with `go`. `where` says in a word where someone is, so that it's known whether they're still there when
 * they want to go back. Nothing is closed for that, so it's up to the place to call `flyHome`. `warm` gets it ready while
 * it's on its way there.
 */
export function flyAway(
  key: string,
  from: Pressed,
  what: GrownPage,
  go: () => void,
  where: () => string,
  warm?: () => void,
) {
  let hold: { remove: () => void } | undefined;
  flyTo(key, from, what, null, () => {
    hold?.remove();
    go();
    requestAnimationFrame(pageIsThere);
    const { flight } = useFlight.getState();
    if (flight?.origin.key !== key) return;
    const place = { flight, where, here: where() };
    gone.push(place);
    if (gone.length > MOST) gone.shift();
    if (what.isTab) watchBack(place);
    // A tab that's opened for the first time only knows its page a little later.
    const stop = useFlight.subscribe(now => {
      place.here = where();
      if (now.flight !== flight) stop();
    });
  });
  const { flight } = useFlight.getState();
  if (flight?.origin.key !== key) return;
  hold = holdBack(flight);
  if (warm) setTimeout(warm, WARMS);
}

/** Goes back from there with `go`, and has it all go into what it came out of. */
export function flyHome(go: () => void) {
  const { flight: now } = useFlight.getState();
  if (now && !now.back && gone.some(({ flight }) => flight === now)) return onceThere(() => flyHome(go));
  let at = gone.length - 1;
  while (at >= 0 && !isHere(gone[at])) at--;
  const last = at < 0 ? undefined : gone.splice(at)[0];
  const small = last && placeOf((last.flight.origin.frame ?? last.flight.origin.box).current);
  if (!small || isStill() || useFlight.getState().flight) return go();
  const origin: Origin = { ...last.flight.origin, way: new Animated.Value(1) };
  const large = { x: 0, y: 0, width: 0, height: 0 };
  const begun = () => {
    go();
    requestAnimationFrame(pageIsThere);
  };
  useFlight.setState({
    landed: false,
    there: false,
    covered: false,
    flight: { ...last.flight, origin, small, large, back: true, since: Date.now(), begun },
  });
}

/** Another tab knows nothing of this, and the phone's own way back would only change tabs. */
function watchBack(place: Gone) {
  const watch = BackHandler.addEventListener('hardwareBackPress', () => {
    if (!gone.includes(place)) watch.remove();
    else if (isHere(place)) {
      watch.remove();
      flyHome(goBack);
      return true;
    }
    return false;
  });
}
