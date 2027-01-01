import type { Item } from '../data/types';
import { openOver } from '../nav/actions';
import type { Pressed } from '../state/flight';
import { growNamed } from './NamedPage';

/** The pages that belong to a book's page. Each says here what it's called, for what it grows out of. */
export const filesKey = (itemId: string) => `files/${itemId}`;
export const aboutKey = (itemId: string) => `about/${itemId}`;
export const summaryKey = (itemId: string) => `summary/${itemId}`;
export const SUMMARY = 'Summary';

type Book = Pick<Item, 'itemId' | 'title' | 'coverArt'>;
const lightOf = ({ itemId, coverArt }: Book) => ({ key: itemId, picture: coverArt });

export const growFiles = (book: Book, card: Pressed) =>
  growNamed(filesKey(book.itemId), book.title, card, () => openOver('Files', { itemId: book.itemId }), lightOf(book));

export const growSummary = (book: Book, card: Pressed) =>
  growNamed(summaryKey(book.itemId), SUMMARY, card, () => openOver('Summary', { itemId: book.itemId }), lightOf(book));

export const growAbout = (book: Item, card: Pressed) =>
  growNamed(
    aboutKey(book.itemId),
    book.title,
    card,
    () => openOver('Description', { itemId: book.itemId, known: book }),
    lightOf(book),
  );
