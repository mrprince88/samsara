import { useCallback, useSyncExternalStore } from 'react';
import { all, write } from '../data/db';
import { Device } from '../native';
import { chooseColor } from './colors';
import { isDrawn, jacketOf } from './jackets';

/**
 * What a cover looks like: its colour as "#rrggbb", 'none' for one without colour, or 'plain' for one with nothing on it
 * worth showing, which gets a drawn jacket in its place.
 */
let looks: Map<string, string> | null = null;
const looking = new Map<string, Promise<string>>();
const watching = new Map<string, Set<() => void>>();

/** Every cover ever looked at is remembered, so shelves are right from the first frame. */
function known(): Map<string, string> {
  looks ??= new Map(
    all<{ picture: string; look: string }>('SELECT picture, look FROM cover_look').map(row => [row.picture, row.look]),
  );
  return looks;
}

/** Where a cover's colour is known without looking at it, the colour stands in its place. */
const isColour = (picture: string) => picture.startsWith('#');

/** Looks at a cover once, in the background. */
export function lookAt(picture: string): Promise<string> {
  if (isColour(picture)) return Promise.resolve(picture);
  if (isDrawn(picture)) return Promise.resolve('plain');
  const already = looking.get(picture) ?? (known().has(picture) ? Promise.resolve(known().get(picture)!) : null);
  if (already) return already;
  const search = Device.coverColors(picture).then(found => {
    looking.delete(picture);
    // Nothing found means the picture didn't load, so it's tried again another time.
    if (!found) return '';
    const look = found === 'plain' ? found : chooseColor(found) ?? 'none';
    known().set(picture, look);
    write('cover_look', 'INSERT OR REPLACE INTO cover_look VALUES (?,?)', [picture, look]);
    watching.get(picture)?.forEach(tell => tell());
    return look;
  });
  looking.set(picture, search);
  return search;
}

/** What's known of a cover by now. An empty string if that's nothing. */
export const knownLook = (picture: string) =>
  isColour(picture) ? picture : isDrawn(picture) ? 'plain' : known().get(picture) ?? '';

/** An empty string until it's known. */
export function useLook(picture: string | null | undefined): string {
  const subscribe = useCallback(
    (tell: () => void) => {
      if (!picture) return () => {};
      if (!watching.has(picture)) watching.set(picture, new Set());
      watching.get(picture)!.add(tell);
      return () => {
        const others = watching.get(picture);
        others?.delete(tell);
        if (others?.size === 0) watching.delete(picture);
      };
    },
    [picture],
  );
  return useSyncExternalStore(subscribe, () => {
    return picture ? knownLook(picture) : '';
  });
}

/** The colour to light a page in, or null for none. */
export function colorOfLook(look: string, picture: string): string | null {
  if (look === 'plain') return jacketOf(picture).theme;
  return look.startsWith('#') ? look : null;
}
