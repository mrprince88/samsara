import { useDetail, useIssueToRead, useProgress } from '../data/library';
import { partOf } from '../data/issues';
import { isAudioType } from '../data/mappers';
import type { Item } from '../data/types';
import { Player } from '../native';
import { navigationRef } from '../nav/actions';
import { markOpened } from '../state/account';
import { useUnavailable } from '../state/book';
import { openPages } from '../state/opening';
import { canResume, usePlayer } from '../state/player';
import { openPlayer } from '../state/rising';
import { playNow, readOn, useIsStarting } from '../state/start';

/** The main thing to do with a book or a recording, and what that's called. Its cover does it as well. */
export function useStart(item: Item) {
  const detail = useDetail(item.itemId);
  const unavailable = useUnavailable(item.itemId);
  const audio = isAudioType((detail ?? item).mediaType);
  const opened = usePlayer(s => audio && s.queue.tracks[0]?.itemId === item.itemId);
  const playing = usePlayer(s => s.playing) && opened;
  const begun = useProgress().has(item.itemId);
  const next = useIssueToRead(detail);
  const starting = useIsStarting(item.itemId);

  // A few hold something else entirely, such as a program or a set of pictures.
  const elsewhere = detail !== null && !detail.lent && (audio ? detail.parts === 0 : !detail.mainFile);
  let title: string;
  if (elsewhere) title = 'Open on archive.org';
  else if (audio) title = playing ? 'Pause' : opened || canResume(item.itemId) ? 'Resume' : 'Play';
  else if (next)
    title = next.begun ? 'Read on' : next.issue.number ? `Read ${partOf(detail ?? item)} ${next.issue.number}` : 'Read';
  else title = detail?.lent ? 'Borrow' : begun ? 'Read on' : 'Read';

  const start = () => {
    if (elsewhere) {
      navigationRef.navigate('Web', { url: `https://archive.org/details/${detail.itemId}`, title: detail.title });
      return;
    }
    if (playing) return Player.pause();
    if (detail?.lent) {
      return openPages(detail, () => {
        navigationRef.navigate('OnlineReader', { itemId: detail.itemId, fileId: detail.mainFile ?? '' });
        markOpened(detail);
      });
    }
    (audio ? playNow : readOn)(detail ?? item);
  };

  /** Null if there's nothing in it for this app. One that's being played opens its player. */
  const open = unavailable || elsewhere ? null : playing ? openPlayer : start;
  return { title, icon: audio && !elsewhere ? (playing ? 'pause' : 'play') : 'book', start, starting, open } as const;
}
