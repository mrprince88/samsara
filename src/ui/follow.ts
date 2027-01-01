import type { FlashListRef } from '@shopify/flash-list';

/** How far down the screen a voice may get before the page moves on, and where it's put then. */
export const LOW = 0.76;
export const HIGH = 0.2;

/**
 * Keeps the line in sight that's being read aloud: so far into a block, from 0 to 1. True if it's there, or on its way.
 * Unless it's `led`, nothing moves: someone is looking at another page.
 */
export function followDown<T>(
  list: FlashListRef<T> | null,
  block: number,
  part: number,
  led: boolean,
  { top, height }: { top: number; height: number },
): boolean {
  if (!list) return false;
  const box = list.getLayout(block);
  const shown = list.computeVisibleIndices();
  const near = box && block >= shown.startIndex && block <= shown.endIndex;
  const line = box ? list.getFirstItemOffset() + box.y + part * box.height : 0;
  const at = line - list.getAbsoluteLastScrollOffset();
  const inSight = near && at >= top - 8 && at <= height * 0.94;
  if (inSight && at <= height * LOW) return true;
  if (!led) return Boolean(inSight);
  if (near) list.scrollToOffset({ offset: Math.max(0, line - Math.max(top, height * HIGH)), animated: true });
  else list.scrollToIndex({ index: block, animated: false, viewOffset: -top });
  return true;
}

const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

/** Goes to a block. What's before it may turn out taller than it was taken for, so it looks again where it has landed. */
export async function landOn<T>(list: FlashListRef<T> | null, block: number, top: number) {
  for (let tries = 0; list && tries < 4; tries++) {
    const box = list.getLayout(block);
    const off = box ? list.getFirstItemOffset() + box.y - top - list.getAbsoluteLastScrollOffset() : 0;
    if (tries && Math.abs(off) < 2) return;
    await list.scrollToIndex({ index: block, animated: false, viewOffset: -top });
    await pause(50);
  }
}
