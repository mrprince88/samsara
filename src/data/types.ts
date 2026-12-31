export type MediaType = 'texts' | 'audio';

export type LookupField = 'title' | 'author' | 'subject';
export const LOOKUP_FIELDS: readonly LookupField[] = ['title', 'author', 'subject'];

export interface Item {
  itemId: string;
  title: string;
  creator: string | null;
  mediaType: string | null;
  coverArt: string;
  /** How long a recording is, where the archive says. */
  seconds?: number | null;
  /** The year it came out and how many pages it has. Only search results say. */
  year?: string | null;
  pages?: number | null;
}

/** Books to read and recordings to listen to are kept apart everywhere. */
export type Side = 'read' | 'listen';
/** What a search can look through. */
export type SearchSide = Side | 'articles';

export interface ItemRecord extends Item {
  language: string | null;
  /** How often it was fetched, which is how the archive tells what's loved. */
  downloads: number;
  rating: number | null;
  adult: boolean;
}

export interface ItemDetail {
  itemId: string;
  title: string;
  description: string;
  creator: string | null;
  creators: string[];
  language: string | null;
  mediaType: string | null;
  coverArt: string;
  collection: string[];
  mainFile: string | null;
  subjects: string[];
  rating: number | null;
  lent: boolean;
  /** The name its scanned pages are filed under, if the archive has them. */
  scans?: string | null;
  /** Where the archive keeps it, and the server that has it as well. */
  home?: { server: string; dir: string; twin?: string } | null;
  /** The year it came out, who brought it out, and how much of it there is. */
  year?: string | null;
  publisher?: string | null;
  pages?: number;
  seconds?: number;
  parts?: number;
  /** Its number at Open Library, which describes many books the archive only catalogues. */
  work?: string | null;
}

export interface BookFile {
  fileId: string;
  itemId: string;
  itemTitle: string;
  name: string;
  title: string;
  extension: string;
  format: string;
  creator: string | null;
  size: number;
  seconds: number;
  url: string;
  coverArt: string;
  /** A picture for the system to show with it, for an episode of a show, whose cover the app draws. */
  art?: string;
}

export interface PastSearch {
  term: string;
  filters: LookupField[];
  kinds: MediaType[];
}

export type HomeSection =
  | { type: 'books'; key: string; items: Item[] }
  | { type: 'subjects'; key: string; subjects: string[] };

/** A section of the home pages as it's written in home.json, before items are attached. */
export interface SectionPlan {
  id: string;
  /** Books and recordings, or the names of subjects to browse. */
  type: 'books' | 'subjects';
  label: string;
  ids: string[];
  shuffle: boolean;
  /** Newest first, which it stays. Other lists begin further on every two days. */
  newest?: boolean;
}

export interface HomeList {
  sections: SectionPlan[];
  /** As archive.org lists them. */
  books: Record<string, unknown>[];
}
