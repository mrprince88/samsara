import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  notificationsEnabled(): boolean;
  openNotificationSettings(): void;
  copyText(text: string): void;
  /** Resolves to a folder someone chose, as JSON: { uri, name }, or to an empty string if they closed the picker. */
  chooseFolder(): Promise<string>;
  /**
   * Saves texts in a folder: { name, text }[] as JSON. Resolves to the names, as JSON, of those that are there already and
   * say something else. Unless told to `replace` them, it leaves those alone.
   */
  saveTexts(folder: string, files: string, replace: boolean): Promise<string>;
  /** A time of day the way the phone writes it: "19:30", or "7:30 PM". */
  clockAt(at: number): string;
  /** Resolves to what was said, or an empty string if nothing was. Rejects without a recogniser. */
  listen(): Promise<string>;
  /**
   * The main colours of a cover and how many dots have each, as "#rrggbb:120 #rrggbb:45". "plain" if there is
   * nothing on it to see, and an empty string if it can't be loaded.
   */
  coverColors(url: string): Promise<string>;
  /**
   * The plain light frame a poster has around it: how much of the picture it takes on the left, at the top, on the right
   * and at the foot, from 0 to 1. Empty if it has none, or can't be loaded.
   */
  pictureFrame(url: string): Promise<number[]>;
  /** True for a drawing in ink on white paper that's mostly left white. */
  isDrawing(url: string): Promise<boolean>;
  /** Unpacks a book on the device or at an https address, and resolves to JSON: { dir, texts: { path: contents } }. */
  unpackEpub(uri: string): Promise<string>;
  /**
   * The text of a file on the device or at an https address, in whatever encoding it was saved in. `most` is how many
   * bytes of its beginning to read, or 0 for all of it. One that's packed (.gz) is unpacked. Of the archive's layout of a
   * scan (.xml) only the words are left: \\f before each page, \\u2029 before each paragraph, and lines.
   */
  readText(uri: string, most: number): Promise<string>;
  /** A text that comes with the app, by where it is among its assets. */
  readAsset(path: string): string;
  /**
   * What's under a finger at a place in the window, somewhere in this view: the number that's the `nativeID` of the view
   * around the text, and which letter. Empty where there's no text.
   */
  letterAt(view: number, x: number, y: number): Promise<number[]>;
  /** Where some words stand on a page of a PDF, as JSON: [left, top, right, bottom][], from 0 to 1. Needs Android 15. */
  findInPdf(uri: string, page: number, words: string): Promise<string>;
  /** Fetches a scanned page before it's asked for, whole or in few dots. `width` is that of the scan. */
  readAhead(url: string, width: number, small: boolean): void;
  /**
   * Opens a website over the app, in the browser chosen on the phone and with that browser's own settings. `color` is
   * for its bar. False if there's no browser.
   */
  openInBrowser(url: string, color: string, dark: boolean): boolean;
  /**
   * Keeps the page in a web view from asking these hosts for anything, or from none if the list is empty, and from
   * downloading files. Resolves to false where the phone can't do that, before Android 8.
   */
  quietPage(view: number, hosts: ReadonlyArray<string>): Promise<boolean>;
  /**
   * What a page of a PDF says, as JSON: { pages, text }. Pages count from 1, and 0 is all of them: { pages, texts }.
   * Both are null before Android 15.
   */
  pdfText(uri: string, page: number): Promise<string>;
  /** How many bytes of a book have come from its address, a few times a second. `total` is 0 if the server doesn't say. */
  readonly onArriving: CodegenTypes.EventEmitter<{ uri: string; done: number; total: number }>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('SamsaraDevice');
