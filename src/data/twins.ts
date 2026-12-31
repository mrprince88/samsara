let known: { texts: Map<string, string>; recordings: Map<string, string> } | null = null;

/** Every recording whose text the archive has, checked chapter by chapter by scripts/both/pairs.mjs. */
function pairs() {
  if (!known) {
    const all = Object.entries(require('./pairs.json') as Record<string, string>);
    // Of several recordings of a text, the one that comes first is heard the most.
    const byText = all.map(([recording, text]): [string, string] => [text, recording]).reverse();
    known = { texts: new Map(all), recordings: new Map(byText) };
  }
  return known;
}

/** The recording that was read from this text, and the text a recording was read from. */
export const recordingOf = (textId: string): string | undefined => pairs().recordings.get(textId);
export const textOf = (recording: string): string | undefined => pairs().texts.get(recording);
