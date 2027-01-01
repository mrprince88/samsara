import { useState } from 'react';
import { highlightFiles, useHighlightCount, type TextFile } from '../data/markdown';
import { Device } from '../native';
import { showMessage } from './messages';

const count = (many: number, one: string) => `${many} ${one}${many === 1 ? '' : 's'}`;

/** Files that are in the folder already, and aren't what would be saved now. */
interface Older {
  folder: string;
  name: string;
  files: TextFile[];
  saved: number;
}

/** Saves all highlights in a folder of someone's choosing, one Markdown file for every book. */
export function useHighlightExport() {
  const { highlights, books } = useHighlightCount();
  const [older, setOlder] = useState<Older | null>(null);
  const [asking, setAsking] = useState(false);
  const tell = (saved: number, name: string) =>
    showMessage(saved > 0 ? `Saved ${count(saved, 'file')} in ${name || 'the folder'}` : 'Nothing was changed');

  const save = async () => {
    const files = highlightFiles();
    if (files.length === 0)
      return showMessage('Hold a word in a book to highlight it. Then you can save it from here.');
    try {
      const chosen = await Device.chooseFolder();
      if (!chosen) return;
      const { uri, name } = JSON.parse(chosen) as { uri: string; name: string };
      const left = JSON.parse(await Device.saveTexts(uri, JSON.stringify(files), false)) as string[];
      const saved = files.length - left.length;
      if (left.length === 0) return tell(saved, name);
      setOlder({ folder: uri, name, files: files.filter(file => left.includes(file.name)), saved });
      setAsking(true);
    } catch {
      showMessage("The files couldn't be saved there. Try another folder.");
    }
  };

  const answer = async (replace: boolean) => {
    if (!older || !asking) return;
    setAsking(false);
    if (!replace) return tell(older.saved, older.name);
    try {
      await Device.saveTexts(older.folder, JSON.stringify(older.files), true);
      tell(older.saved + older.files.length, older.name);
    } catch {
      showMessage("The files couldn't be replaced.");
    }
  };

  return {
    about:
      highlights === 0
        ? 'Nothing highlighted yet.'
        : `${count(highlights, 'highlight')} from ${count(books, 'book')}, as Markdown files.`,
    save,
    asking,
    /** What to ask before anything is written over. It stays while the question fades away. */
    question: older && {
      title: older.files.length === 1 ? 'Replace the older file?' : `Replace ${older.files.length} older files?`,
      text:
        older.files.length === 1
          ? `“${older.files[0].name}” is in ${
              older.name || 'the folder'
            } already. If you’ve changed it there, that would be lost.`
          : `They’re in ${older.name || 'the folder'} already. Whatever you’ve changed in them would be lost.`,
      keep: older.files.length === 1 ? 'Keep it' : 'Keep them',
    },
    answer,
  };
}
