import { keepPart } from '../data/articles';
import { isCompleted, isTakenBack, setCompleted } from '../data/completed';
import { getDetail, getPlayable, isLeftAtEnd } from '../data/library';
import { shorten } from '../data/text';
import type { Item } from '../data/types';
import { Player } from '../native';
import { showMessage } from './messages';
import { heardIn, TO_THE_END, usePlayer } from './player';

/** `item` is what's known of it, if it's one of the archive's. */
export function complete(id: string, on: boolean, item?: Item) {
  setCompleted(id, on, item);
  showMessage(on ? 'Completed. It won’t be picked for you again.' : 'Not completed any more');
}

/** Whoever gets to the end of something is done with it, unless they have said before that they aren't. */
export function finish(id: string, title: string, item?: Item) {
  if (isCompleted(id) || isTakenBack(id)) return;
  setCompleted(id, true, item);
  showMessage(`You’ve finished ${shorten(title, 60)}. It’s marked as completed.`, {
    title: 'Undo',
    onPress: () => complete(id, false, item),
  });
}

/** One of a book's files has come to its end. A series of comics has only when all of its issues have. */
export function finishBook(itemId: string, title: string) {
  const detail = getDetail(itemId);
  if (detail?.inside && !detail.inside.every(issue => isLeftAtEnd(issue.fileId))) return;
  const { title: name = title } = detail ?? {};
  finish(itemId, name, detail ?? { itemId, title, creator: null, mediaType: 'texts', coverArt: '' });
}

/** A show is done with once every episode of it has been heard. */
function finishShow(itemId: string) {
  const heard = heardIn(itemId);
  const episodes = getPlayable(itemId);
  const detail = getDetail(itemId);
  if (!detail || heard.size < episodes.length) return;
  if (episodes.every(({ fileId }) => heard.get(fileId) === TO_THE_END)) finish(itemId, detail.title, detail);
}

/** What the player has played to its end since this was last asked. */
function takeFinished() {
  for (const id of Player.takeFinished().split('\n').filter(Boolean)) {
    const { aloud, title, tracks } = usePlayer.getState().queue;
    if (aloud && tracks[0]?.itemId === id) {
      // The voice came to the end of what there was of it, and the rest didn't arrive.
      if (aloud.partial) continue;
      if (aloud.kind === 'book') finishBook(id, title);
      else {
        keepPart(id, 1);
        finish(id, title);
      }
      continue;
    }
    const detail = getDetail(id);
    if (detail) finish(id, detail.title, detail);
  }
}

/** Something may have ended while the app was closed, so that's asked first. */
export function watchPlayer() {
  takeFinished();
  return usePlayer.subscribe((now, before) => {
    if (now.playing && now.index === before.index) return;
    const last = before.queue.tracks[before.index];
    if (last?.episode) finishShow(last.itemId);
    if (!now.playing) takeFinished();
  });
}
