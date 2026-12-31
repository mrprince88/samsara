import { Device } from '../native';
import { parseEpub, type Book } from './epub';
import { getFile } from './library';
import { extensionOf, TEXT_EXTENSIONS } from './mappers';
import { parsePlainText, parseWebBook } from './textBook';
import type { BookFile } from './types';

/** `dir` is where the book's pictures are. */
export interface OpenBook {
  dir: string;
  book: Book;
}

const isTextBook = (name: string) => TEXT_EXTENSIONS.includes(extensionOf(name));

/** On the device a file can have any name, but not at its address, which may be that of another copy of the book. */
const nameOf = (fileId: string, uri: string) =>
  uri.startsWith('https://') ? decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1)) : fileId.split('/').pop()!;

/** `uri` is a file on the device, or an https address to read it from. */
export async function loadBook(fileId: string, uri: string): Promise<OpenBook> {
  if (isTextBook(nameOf(fileId, uri))) return textBook(fileId, uri, await Device.readText(uri, 0), true);
  const { dir, texts } = JSON.parse(await Device.unpackEpub(uri)) as { dir: string; texts: Record<string, string> };
  return { dir, book: parseEpub(texts) };
}

/** Enough for a dozen screens, and there in a few seconds from a server that takes a minute to send a novel. */
const BEGINNING = 96_000;
/** The last one asked for, so that it's there by the time Read is pressed. */
let beginning: { uri: string; text: Promise<string> } | null = null;

/** The first pages of a book that comes as text. Nothing for the other kinds, which can't be read before their end. */
export async function loadBeginning(fileId: string, uri: string): Promise<OpenBook | null> {
  if (!uri.startsWith('https://') || !isTextBook(nameOf(fileId, uri))) return null;
  if (beginning?.uri !== uri) {
    const text = Device.readText(uri, BEGINNING);
    beginning = { uri, text };
    text.catch(() => {
      if (beginning?.text === text) beginning = null;
    });
  }
  return textBook(fileId, uri, await beginning!.text, false);
}

export function fetchBeginning(file: BookFile) {
  loadBeginning(file.fileId, file.url).catch(() => {});
}

function textBook(fileId: string, uri: string, source: string, whole: boolean): OpenBook {
  const name = nameOf(fileId, uri);
  if (extensionOf(name) === 'txt') return { dir: '', book: parsePlainText(source, whole) };
  // A web page keeps its pictures beside it, and only it was downloaded.
  const home = uri.startsWith('https://') ? uri : getFile(fileId)?.url ?? uri;
  return { dir: home.slice(0, home.lastIndexOf('/')), book: parseWebBook(name, source, whole) };
}
