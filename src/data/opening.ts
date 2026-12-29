import { useEffect, useMemo, useState } from 'react';
import { Device } from '../native';
import { openingWords, piecesOfScan } from './beginning';
import { getValue, setValue } from './db';
import { getFile } from './library';
import { isAudioType } from './mappers';
import { loadBeginning } from './openBook';
import FAMOUS from './openings.json';
import { plainTitle } from './text';
import type { ItemDetail } from './types';

/** Enough of a scanned book to get past its preface. */
const PART = 240_000;

const surname = (name: string) => name.trim().split(/\s+/).pop()!.toLowerCase();
/** These begin in somebody else's words. */
const RETOLD = /abridg|adapt|retold|simplif|graded|\blevel\b|comic|graphic|classics illustrated|study|notes|guide/i;

/** The best-known books have theirs with the app: right for every edition, and there without a connection. */
function famousOpening({ title, creators, language }: ItemDetail): string | undefined {
  if (RETOLD.test(title) || (language && !/^en/i.test(language))) return undefined;
  const name = plainTitle(title);
  const all: Record<string, string> = FAMOUS;
  return creators.map(creator => all[`${name}/${surname(creator)}`]).find(Boolean);
}

const keyOf = (itemId: string) => `opening/${itemId}`;

/** The words a book opens with; null if there's no telling, undefined if nobody has looked. */
const knownOpening = (detail: ItemDetail): string | null | undefined =>
  famousOpening(detail) ?? getValue<string | null | undefined>(keyOf(detail.itemId), undefined);

async function lookForOpening(detail: ItemDetail): Promise<string | null> {
  const file = getFile(detail.mainFile ?? '');
  const typed = file && (await loadBeginning(file.fileId, file.url));
  let words: string | null = null;
  if (typed) {
    const { blocks } = typed.book;
    words = openingWords(
      blocks.map(block => ('text' in block ? block.text : '')),
      blocks.map(block => block.type !== 'text'),
    );
  } else if (detail.scans && detail.home) {
    const { server, dir } = detail.home;
    const url = `https://${server}${dir}/${encodeURIComponent(detail.scans)}_djvu.txt`;
    words = openingWords(piecesOfScan(await Device.readText(url, PART)));
  }
  setValue(keyOf(detail.itemId), words);
  return words;
}

/** The words a book opens with. Undefined while they're looked for, null if there are none to show. */
export function useOpening(detail: ItemDetail | null): string | null | undefined {
  const known = useMemo(() => {
    if (!detail) return undefined;
    return detail.lent || isAudioType(detail.mediaType) ? famousOpening(detail) ?? null : knownOpening(detail);
  }, [detail]);
  const [found, setFound] = useState<{ itemId: string; words: string | null } | null>(null);
  const looking = detail && known === undefined ? detail.itemId : null;
  useEffect(() => {
    if (!looking || !detail) return;
    let wanted = true;
    const done = (words: string | null) => wanted && setFound({ itemId: looking, words });
    lookForOpening(detail).then(done, () => done(null));
    return () => {
      wanted = false;
    };
    // The page fetches its book again each time it opens; the words don't change with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looking]);
  if (known !== undefined) return known;
  return found && found.itemId === detail?.itemId ? found.words : undefined;
}
