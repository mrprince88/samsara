import type { AnyNode, Element } from 'domhandler';
import { DomUtils, parseDocument, Parser } from 'htmlparser2';
import { tidyCode } from './code';

/** Words of an article that lead somewhere: to a website, or as "#12" to a block further up or down. */
export interface Link {
  from: number;
  to: number;
  href: string;
}

export type Block =
  | { type: 'heading' | 'text'; text: string; links?: Link[] }
  /** Part of a program, on a website. Its lines are as long as they are, and set in as they were. */
  | { type: 'code'; text: string }
  /**
   * `alt` is what the book says the picture shows: empty for decoration, missing if it doesn't say. `path` is where it is
   * in the book, or its whole address for one on a website.
   */
  | { type: 'image'; path: string; alt?: string; caption?: string }
  | { type: 'rule' };

export interface Contents {
  title: string;
  /** Where in `blocks` it starts. */
  index: number;
}

export interface Book {
  blocks: Block[];
  contents: Contents[];
}

type Files = Record<string, string>;

/** Books are meant to be XHTML, but many are neither good XML nor good HTML. This reads both, and what's in between. */
const LENIENT = { recognizeSelfClosing: true, recognizeCDATA: true };

/* ---- Links ---- */

/** Leaves alone what only looks like an escaped letter, as in "100%.html". */
const decode = (text: string) =>
  text.replace(/(?:%[\da-f]{2})+/gi, escaped => {
    try {
      return decodeURIComponent(escaped);
    } catch {
      return escaped;
    }
  });

function splitLink(href: string): { file: string; fragment: string } {
  const link = href.trim();
  const hash = link.indexOf('#');
  return hash < 0 ? { file: link, fragment: '' } : { file: link.slice(0, hash), fragment: link.slice(hash) };
}

/** Resolves a link found in `from`, keeping any "#fragment". */
export function resolvePath(from: string, href: string): string {
  const { file, fragment } = splitLink(href);
  if (!file) return from + fragment;
  const parts = file.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of decode(file).split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/') + fragment;
}

/* ---- Pictures ---- */

/** One pair of brackets around all of it, which may have others inside. */
const BRACKETED = /^\[([^[\]]*(?:\[[^[\]]*\][^[\]]*)*)\]?$/;
const LABEL = /^(?:illustration|image|picture)\s*[:.—–]\s*/i;
const SAYS_NOTHING =
  /^(?:illustrations?|images?|pictures?|photos?|photographs?|graphics?|drawings?|img|illus|illo)(?:\s*\d+)?(?:\s+(?:unavailable|missing|not available))?\W*$/i;
const FILE_NAME = /\.(?:jpe?g|png|gif|svg|webp|bmp|tiff?)$|^\S*[^\s_]_[^\s_]\S*$|^[a-z]*-?\d+[a-z]?$/i;

/** "[Illustration: The Mad Hatter]" is "The Mad Hatter". A file's name, or "Illustration" alone, says nothing. */
export function describePicture(alt: string | undefined): string | undefined {
  if (alt === undefined) return undefined;
  const given = alt.replace(/\s+/g, ' ').trim();
  if (!given) return '';
  const words = given.replace(BRACKETED, '$1').replace(LABEL, '').trim();
  return !words || SAYS_NOTHING.test(words) || FILE_NAME.test(words) ? undefined : words;
}

/* ---- Pages ---- */

const names = (list: string) => new Set(list.split(' '));

/** Whatever starts on a line of its own. */
const OWN_LINE = names(
  'address article aside blockquote body caption center dd details dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup html legend li main menu nav ol p pre section summary table tbody td tfoot th thead tr ul',
);
const NOT_READ = names('head title script style noscript template iframe audio video');
/** None of these belongs in a heading, so one that comes after a heading's words means nobody closed it. */
const AFTER_HEADING = names('p h1 h2 h3 h4 h5 h6 blockquote ol ul pre table');
const HEADING = /^h[1-6]$/;

/** The page and line numbers of the printed edition. */
const PRINTED_NUMBER = /(?:^|\s)(?:page|line)[-_]?(?:num(?:ber)?|no)s?(?=\s|$)/i;
const STANZA = /(?:^|\s)stanza(?=\s|$)/i;
const SET_IN = /(?:^|\s)i(\d+)(?=\s|$)/;
const MOST_SET_IN = 16;

/** An element that has been opened and not closed yet. */
interface Open {
  name: string;
  skipped: boolean;
  ownLine: boolean;
  heading: boolean;
  /** A heading or a stanza is one block. What starts a block elsewhere only starts a line in it. */
  whole: boolean;
  keepsLines: boolean;
  /** What its lines begin with, in verse. */
  margin: string;
  /** Where its words lead. */
  href: string;
}

const PAGE: Open = {
  name: '',
  skipped: false,
  ownLine: true,
  heading: false,
  whole: false,
  keepsLines: false,
  margin: '',
  href: '',
};

/** Goes through a page once, adding what there is to read to `blocks`. */
class PageReader {
  /** Which block each id is in, or comes before. */
  private readonly anchors: [id: string, index: number][] = [];
  private readonly open: Open[] = [PAGE];
  private readonly rows: { start: number; cells: number[] }[] = [];
  private lines: string[] = [];
  private line = '';
  private margin = '';
  private afterBreak = false;
  /** Those in the block so far, each by its line and where it is in that. */
  private links: (Link & { line: number })[] = [];
  /** What there is so far of a program, and how many elements it's in. */
  private code: { text: string; within: number } | null = null;

  constructor(private readonly path: string, private readonly blocks: Block[], private readonly online = false) {}

  /** The first of two equal ids is the one that counts. */
  read(source: string): Map<string, number> {
    const parser = new Parser(
      {
        onopentag: (name, attribs, implied) => this.start(name, attribs, implied),
        onclosetag: name => this.end(name),
        ontext: text => this.addText(text),
      },
      LENIENT,
    );
    parser.end(source.includes('\r') ? source.replace(/\r\n?/g, '\n') : source);
    this.endBlock();
    return new Map(this.anchors.reverse());
  }

  private get inside(): Open {
    return this.open[this.open.length - 1];
  }

  private start(name: string, attribs: Record<string, string>, implied: boolean) {
    // Links may lead to a page number, so its place is kept though it isn't shown.
    const id = attribs.id || (name === 'a' && attribs.name);
    if (id) this.anchors.push([id, this.blocks.length]);

    const { class: classes = '' } = attribs;
    const around = this.inside;
    // Text under a head that was never closed is still text.
    const inSkipped = around.skipped && !(around.name === 'head' && OWN_LINE.has(name));
    const skipped = inSkipped || NOT_READ.has(name) || PRINTED_NUMBER.test(classes) || isUnseenList(name, attribs);
    const stanza = STANZA.test(classes);
    const setIn = around.whole && !around.heading ? SET_IN.exec(classes) : null;
    const ownLine = OWN_LINE.has(name) || stanza || setIn !== null;

    if (!skipped && this.code) {
      if (ownLine || name === 'br') this.endCodeLine(name === 'br');
    } else if (!skipped) {
      if (ownLine) this.startLine(name);
      this.startElement(name, attribs, implied);
      this.afterBreak = name === 'br';
      if (this.online && name === 'pre') this.code = { text: '', within: this.open.length };
    }
    // Asked for again, because a heading may just have ended.
    const { heading, whole, keepsLines, margin, href } = this.inside;
    this.open.push({
      name,
      skipped,
      ownLine,
      heading: heading || HEADING.test(name),
      whole: whole || stanza || HEADING.test(name),
      keepsLines: keepsLines || name === 'pre',
      margin: setIn ? '\u2002'.repeat(Math.min(Number(setIn[1]), MOST_SET_IN) / 2) : margin,
      href: this.online && name === 'a' ? leadsTo(attribs.href) : href,
    });
  }

  private startElement(name: string, attribs: Record<string, string>, implied: boolean) {
    switch (name) {
      case 'br':
        // "<br></br>" is one line break, though a browser makes it two.
        if (!implied || !this.afterBreak) this.endLine();
        break;
      case 'hr':
        this.endBlock();
        this.blocks.push({ type: 'rule' });
        break;
      case 'img':
        if (this.online) this.addOnlinePicture(attribs.src, attribs.alt, attribs['data-caption']);
        else this.addPicture(attribs.src, attribs.alt);
        break;
      case 'image':
        this.addPicture(attribs['xlink:href'] ?? attribs.href, attribs.alt);
        break;
      case 'tr':
        this.rows.push({ start: this.blocks.length, cells: [] });
        break;
      case 'td':
      case 'th':
        this.rows[this.rows.length - 1]?.cells.push(this.blocks.length);
    }
  }

  private end(name: string) {
    const { name: opened, skipped, ownLine } = this.inside;
    // Where a page is cut off in the middle of a tag, the end of it comes without a start.
    if (name !== opened) return;
    if (!skipped && ownLine && this.code) {
      if (this.open.length - 1 === this.code.within) this.endCode();
      else this.endCodeLine();
    } else if (!skipped && ownLine) {
      if (this.open[this.open.length - 2].whole) this.endLine();
      else this.endBlock();
    }
    this.open.pop();
    if (!skipped && name === 'tr' && !this.code) this.endRow();
  }

  private startLine(name: string) {
    const { heading, whole } = this.inside;
    if (!whole) return this.endBlock();
    if (!heading || !AFTER_HEADING.has(name)) return this.endLine();
    if (!this.line.trim() && this.lines.length === 0) return;
    this.endBlock();
    for (const element of this.open) {
      if (element.heading) element.heading = element.whole = false;
    }
  }

  private addText(text: string) {
    const { skipped, keepsLines } = this.inside;
    if (skipped) return;
    if (this.code) {
      this.code.text += text;
      return;
    }
    if (!keepsLines) return this.addWords(text);
    text.split('\n').forEach((line, i) => {
      if (i > 0) this.endLine();
      this.addWords(line);
    });
  }

  /** White space of any length is one space, and none at the start of a line. */
  private addWords(text: string) {
    let added = text.replace(/[ \t\n\r\f]+/g, ' ');
    if (added.startsWith(' ') && (!this.line || this.line.endsWith(' '))) added = added.slice(1);
    if (!added) return;
    const { margin, href } = this.inside;
    if (!this.line) this.margin = margin;
    if (href) this.addLink(href, added.length);
    this.line += added;
    this.afterBreak = false;
  }

  /** The next letters lead somewhere. Part of them may be in an element of its own. */
  private addLink(href: string, letters: number) {
    const line = this.lines.length;
    const from = this.line.length;
    const last = this.links[this.links.length - 1];
    if (last?.line === line && last.to === from && last.href === href) last.to += letters;
    else this.links.push({ line, from, to: from + letters, href });
  }

  private endLine() {
    const { whole } = this.inside;
    const line = whole ? this.line.trim() : this.line.trimEnd();
    if (line || !whole) this.lines.push(whole ? this.margin + line : line);
    this.line = '';
  }

  /** Where the links are in the whole text, of which the first `cut` letters are gone. */
  private endLinks(text: string, cut: number): { links: Link[] } | null {
    const { links, lines } = this;
    if (links.length === 0) return null;
    this.links = [];
    const starts: number[] = [];
    let start = -cut;
    for (const line of lines) {
      starts.push(start);
      start += line.length + 1;
    }
    const placed = links.flatMap(({ line, from, to, href }) => {
      if (line >= lines.length) return [];
      const first = Math.max(0, starts[line] + from);
      const words = text.slice(first, Math.max(first, starts[line] + to));
      const begins = first + words.length - words.trimStart().length;
      const ends = begins + words.trim().length;
      if (begins === ends) return [];
      // The brackets around a footnote's number go with it: alone it's hard to hit.
      const bracketed = href.startsWith('#') && text[begins - 1] === '[' && text[ends] === ']';
      return [bracketed ? { from: begins - 1, to: ends + 1, href } : { from: begins, to: ends, href }];
    });
    return placed.length > 0 ? { links: placed } : null;
  }

  /** What's in an element of its own is on a line of its own, and there's no empty one before it. */
  private endCodeLine(always = false) {
    const code = this.code!;
    if (always || (code.text && !code.text.endsWith('\n'))) code.text += '\n';
  }

  private endCode() {
    const text = tidyCode(this.code!.text);
    this.code = null;
    if (text) this.blocks.push({ type: 'code', text });
  }

  private endBlock() {
    if (!this.line && this.lines.length === 0) return;
    const { heading, whole } = this.inside;
    this.endLine();
    const text = this.lines.join('\n');
    // A stanza has no empty lines, and its first may be set in.
    const tidy = whole ? text : text.trim();
    const links = this.endLinks(tidy, whole ? 0 : text.length - text.trimStart().length);
    if (tidy) this.blocks.push({ type: heading ? 'heading' : 'text', text: tidy, ...links });
    this.lines = [];
  }

  /** A website's pictures stay where they are. */
  private addOnlinePicture(src: string | undefined, alt: string | undefined, caption: string | undefined) {
    if (!src || !/^https:\/\//i.test(src)) return;
    this.endBlock();
    const shows = describePicture(alt);
    this.blocks.push({
      type: 'image',
      path: src,
      ...(shows === undefined ? null : { alt: shows }),
      ...(caption ? { caption } : null),
    });
  }

  private addPicture(src: string | undefined, alt: string | undefined) {
    // Only what came with the book can be shown.
    if (!src || /^\s*(?:[a-z][a-z\d+.-]+:|\/\/)/i.test(src)) return;
    this.endBlock();
    const path = resolvePath(this.path, splitLink(src).file);
    const shows = describePicture(alt);
    this.blocks.push(shows === undefined ? { type: 'image', path } : { type: 'image', path, alt: shows });
  }

  /**
   * Puts the cells of a row on one line. Old web pages also use tables to lay out whole chapters, so a row with a cell
   * that holds more than one paragraph stays as it is.
   */
  private endRow() {
    const { blocks, anchors } = this;
    const { start, cells } = this.rows.pop()!;
    const count = blocks.length - start;
    if (count < 2 || count > cells.length) return;
    if (cells.some((from, i) => (cells[i + 1] ?? blocks.length) - from > 1)) return;
    const row = blocks.slice(start).flatMap(block => (block.type === 'text' ? [block] : []));
    if (row.length < count) return;
    const onOneLine = (text: string) => text.replace(/\s*\n\s*/g, ' ');
    let text = '';
    const links: Link[] = [];
    for (const cell of row) {
      if (text) text += '  ';
      const before = text.length;
      const place = (letter: number) => before + onOneLine(cell.text.slice(0, letter)).length;
      for (const { from, to, href } of cell.links ?? []) links.push({ from: place(from), to: place(to), href });
      text += onOneLine(cell.text);
    }
    blocks.splice(start, count, { type: 'text', text, ...(links.length > 0 ? { links } : null) });
    for (let i = anchors.length - 1; i >= 0 && anchors[i][1] > start; i--) anchors[i][1] = start;
  }
}

/** Lists of printed pages and of landmarks are for reading systems, and so is a navigation page that is hidden. */
const isUnseenList = (name: string, attribs: Record<string, string>) =>
  name === 'nav' && ('hidden' in attribs || /\b(?:page-list|landmarks)\b/.test(attribs['epub:type'] ?? ''));

/** Websites, and places on the same page. Anything else would do something nobody expects. */
function leadsTo(href = ''): string {
  const link = href.trim();
  return /^(?:https?:\/\/|#)./i.test(link) ? link : '';
}

/** Gives the links within an article another place to lead to. One without any is only words. */
export const placeLinks = (blocks: readonly Block[], placeOf: (place: string) => number | undefined): Block[] =>
  blocks.map(block => {
    if (!('links' in block) || !block.links) return block;
    const { links: old, ...rest } = block;
    const links = old.flatMap(link => {
      if (!link.href.startsWith('#')) return [link];
      const place = placeOf(link.href.slice(1));
      return place === undefined ? [] : [{ ...link, href: `#${place}` }];
    });
    return links.length > 0 ? { ...rest, links } : rest;
  });

/** The number or sign of a footnote, or the arrow back from it. */
export const isNoteMark = (words: string, { href }: Pick<Link, 'href'>): boolean =>
  href.startsWith('#') && /^[[(]?(?:\d{1,3}|[*†‡§]+|[↩↑^][\uFE0E\uFE0F]?)[\])]?$/u.test(words);

/** The text of an article, with its links and the pictures its website has for it. */
export function readArticle(source: string): Block[] {
  const blocks: Block[] = [];
  const anchors = new PageReader('', blocks, true).read(source);
  return placeLinks(blocks, id => {
    const index = anchors.get(id) ?? anchors.get(decode(id));
    return index === undefined || index >= blocks.length ? undefined : index;
  });
}

/** A book that is one web page. */
export function readWebPage(name: string, source: string): Block[] {
  const blocks: Block[] = [];
  new PageReader(name, blocks).read(source);
  return blocks;
}

/* ---- The package ---- */

const parse = (source: string) => parseDocument(source, LENIENT);

/** Elements by name, whatever prefix the book gives them. */
const elements = (name: string, within: AnyNode | AnyNode[], deep = true): Element[] =>
  DomUtils.getElementsByTagName(tag => tag.slice(tag.indexOf(':') + 1) === name, within, deep);

interface Item {
  path: string;
  type: string;
  properties: string;
}

interface Package {
  items: Item[];
  spine: Item[];
}

function readPackage(files: Files): Package {
  const roots = elements('rootfile', parse(files['META-INF/container.xml'] ?? ''));
  const path = roots.map(root => resolvePath('', root.attribs['full-path'] ?? '')).find(root => files[root]);
  if (!path) throw new Error("This book has no table of files, so it can't be opened.");
  const document = parse(files[path]);
  const items = new Map<string, Item>();
  for (const { attribs } of elements('item', document)) {
    const { id, href, properties = '', 'media-type': type = '' } = attribs;
    if (id && href) items.set(id, { path: resolvePath(path, href), type, properties });
  }
  const spine = elements('itemref', document).flatMap(({ attribs }) => items.get(attribs.idref) ?? []);
  return { items: [...items.values()], spine };
}

const isPicture = ({ path, type }: Item) => type.startsWith('image/') || /\.(?:jpe?g|png|gif|webp|svg)$/i.test(path);

/** Where a page of the book starts and ends in `blocks`, and where its ids are. */
interface Page {
  start: number;
  end: number;
  places: Map<string, number>;
}

/**
 * The whole book in reading order. Following the spine rather than the table of contents
 * means text that no entry points to is still there; the contents only say where to jump.
 */
export function parseEpub(files: Files): Book {
  const { items, spine } = readPackage(files);
  const blocks: Block[] = [];
  const pages = new Map<string, Page>();
  for (const item of spine) {
    const { path } = item;
    if (pages.has(path)) continue;
    const start = blocks.length;
    let places = new Map<string, number>();
    if (isPicture(item)) blocks.push({ type: 'image', path });
    else if (files[path]) places = new PageReader(path, blocks).read(files[path]);
    else continue;
    pages.set(path, { start, end: blocks.length, places });
  }
  return { blocks, contents: findContents(files, items, pages, blocks) };
}

/* ---- Contents ---- */

interface Entry {
  title: string;
  path: string;
  id: string;
}

function findContents(files: Files, items: Item[], pages: Map<string, Page>, blocks: Block[]): Contents[] {
  if (blocks.length === 0) return [];
  const ncx = items.find(({ path, type }) => type === 'application/x-dtbncx+xml' || /\.ncx$/i.test(path));
  const nav = items.find(({ properties }) => /(?:^|\s)nav(?:\s|$)/.test(properties));
  const last = blocks.length - 1;
  return (
    placeEntries(readNcx(files, ncx), pages, last) ??
    placeEntries(readNavigation(files, nav), pages, last) ??
    firstHeadings(pages, blocks)
  );
}

/** Null if there are no entries, or so many lead nowhere that the rest can't be trusted. */
function placeEntries(entries: Entry[], pages: Map<string, Page>, last: number): Contents[] | null {
  const placed = entries.flatMap(({ title, path, id }) => {
    const page = pages.get(path);
    return page ? { title, index: Math.min(page.places.get(id) ?? page.start, last) } : [];
  });
  const lost = entries.length - placed.length;
  if (entries.length === 0 || lost >= entries.length / 4) return null;
  // The chapter someone is in is looked up by place, and a few books list their contents in another order.
  return placed.sort((a, b) => a.index - b.index);
}

function firstHeadings(pages: Map<string, Page>, blocks: Block[]): Contents[] {
  const contents: Contents[] = [];
  for (const { start, end } of pages.values()) {
    for (let index = start; index < end; index++) {
      const block = blocks[index];
      if (block.type !== 'heading') continue;
      contents.push({ title: block.text.replace(/\s+/g, ' '), index });
      break;
    }
  }
  return contents;
}

function readNcx(files: Files, ncx: Item | undefined): Entry[] {
  if (!ncx || !files[ncx.path]) return [];
  return elements('navpoint', parse(files[ncx.path])).flatMap(({ children }) => {
    const [label] = elements('navlabel', children, false);
    const [content] = elements('content', children, false);
    return entry(ncx.path, label, content?.attribs.src);
  });
}

function readNavigation(files: Files, nav: Item | undefined): Entry[] {
  if (!nav || !files[nav.path]) return [];
  const lists = elements('nav', parse(files[nav.path]));
  const toc = lists.find(({ attribs }) =>
    /(?:^|\s)(?:doc-)?toc(?:\s|$)/.test(attribs['epub:type'] ?? attribs.role ?? ''),
  );
  return toc ? elements('a', toc).flatMap(link => entry(nav.path, link, link.attribs.href)) : [];
}

/** Nothing for an entry without a name or a link, as nobody could press it. */
function entry(from: string, label: Element | undefined, href: string | undefined): Entry[] {
  // Unlike `textContent`, this makes white space of a line break.
  const title = label ? DomUtils.getText(label).replace(/\s+/g, ' ').trim() : '';
  if (!title || !href) return [];
  const { file, fragment } = splitLink(href);
  return [{ title, path: resolvePath(from, file), id: decode(fragment.slice(1)) }];
}
