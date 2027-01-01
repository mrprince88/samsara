import { useEffect, useState } from 'react';
import { Device } from '../native';

/** How much of a picture its own frame takes on each side, from 0 to 1. */
export interface Frame {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** How far down there's something to see, for a poster that's mostly sky at its top. */
  scene: number;
}

const NO_FRAME: Frame = { left: 0, top: 0, right: 0, bottom: 0, scene: 0 };
const known = new Map<string, Frame>();

/** What's known of it already. */
export const frameOf = (uri: string): Frame | undefined => known.get(uri);

/** Undefined until the picture has been looked at. For one picture: another needs a component of its own. */
export function useFrame(uri: string): Frame | undefined {
  const [frame, setFrame] = useState(() => known.get(uri));
  useEffect(() => {
    if (frame) return;
    let current = true;
    Device.pictureFrame(uri).then(([left, top, right, bottom, scene]) => {
      const found = scene === undefined ? NO_FRAME : { left, top, right, bottom, scene };
      known.set(uri, found);
      if (current) setFrame(found);
    });
    return () => {
      current = false;
    };
  }, [frame, uri]);
  return frame;
}

/** Even one without a frame is a little larger than its place, as some have a thin line around them. */
const LARGER = 1.06;

/**
 * Where a picture goes so that its frame is out of sight: it fills the width without it, and reaches down as far as it's
 * `seen`. One that's empty at its top begins further down, but still ends where it's `covered`.
 */
export function placeWithin(
  width: number,
  shape: number,
  seen: number,
  { left, top, right, bottom, scene }: Frame,
  covered = seen,
) {
  const across = 1 - left - right;
  const larger = Math.max(LARGER, LARGER / across, seen / (width * shape * (1 - top - bottom)));
  const [wide, high] = [width * larger, width * shape * larger];
  const lower = Math.max(0, Math.min(scene * high, high - covered));
  return { width: wide, height: high, left: width / 2 - (left + across / 2) * wide, top: -top * high - lower };
}
