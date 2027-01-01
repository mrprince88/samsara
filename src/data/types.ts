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
  /** How many issues of a comic are in it. 0 if there are several and nobody has counted them. */
  issues?: number;
  /** What each of them is, if they aren't issues. */
  part?: 'volume' | 'chapter';
}

/** One issue of a comic that's at the archive together with the others. */
export interface Issue {
  /** The file that can be downloaded, or what its pages are filed under if there's none. */
  fileId: string;
  /** What its pages are filed under. */
  set: string;
  /** "2", or "4A". Null if its name doesn't say. */
  number: string | null;
  /** Empty if its number is all there is to say. */
  title: string;
  /** The archive has no list of its pages, only the file they're in. */
  bare?: boolean;
}

/** Books to read and recordings to listen to are kept apart everywhere. */
export type Side = 'read' | 'listen';
/** The home a search was started from. It leads back there, and what that home holds goes first. */
export type SearchSide = 'today' | Side | 'watch';

export interface ItemRecord extends Item {
  language: string | null;
  /** How often it was fetched, which is how the archive tells what's loved. */
  downloads: number;
  rating: number | null;
  adult: boolean;
  /** How many files it has, where that was asked for. */
  files?: number | null;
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
  bare?: boolean;
  comic?: boolean;
  /** What's in it, if it's a series of comics, and how many that is. */
  inside?: Issue[];
  issues?: number;
  part?: Item['part'];
  /** It's about this one of them only. */
  issue?: string;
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
  /** One of a show's. */
  episode?: boolean;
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
  /** Newest first, which it stays. Other lists begin further on every day. */
  newest?: boolean;
}

export interface HomeList {
  sections: SectionPlan[];
  /** As archive.org lists them. */
  books: Record<string, unknown>[];
}
