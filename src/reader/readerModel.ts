// The reader's pure half (Malachite reader, malachite#276; paperboat-ui#300): a hub read as a book, its contents given
// by the app (Malachite builds them from the hub's toctree blocks), and what the frame works out from them without a
// browser: the reading order (depth first from the start note), previous and next, the crumbs, "page 9 of 17" or "not in
// the contents", which chapters are open on arrival, the lockup the bar shows (Malachite reader, or the hub's own title
// and icon), the heading On this page marks, and the widths the narrow fit works with. No app logic: the kit draws, the
// app says what there is.
import type { ReaderContentsFile } from "../help/docsPanelModel.ts";

/** A page of the contents: a note, named by its title (never its file name), with its pages if it is a chapter or a
 *  section (a folder's index note). `id` is the app's (a path without `.md`, as the site export names its pages). */
export interface ReaderEntry {
  id: string;
  title: string;
  /** The note's path in the hub, shown in the page's foot (`stations/wiring.md`). */
  path?: string;
  /** Its number in the contents ("2.3"), shown muted at the row's end when the app gives one. */
  number?: string;
  /** A chapter's or a section's pages, in reading order. */
  kids?: ReaderEntry[];
}

/** What the reader reads: the start note (its title is the guide's name, its pages the chapters) and the notes in no
 *  toctree, listed apart under Other pages (left out when the hub hides them: `other_pages = "hidden"`). */
export interface ReaderContents {
  root: ReaderEntry;
  other?: ReaderEntry[];
}

/** The pages in reading order: the start note, then depth first, as previous and next walk them. */
export function readingOrder(root: ReaderEntry): ReaderEntry[] {
  const out: ReaderEntry[] = [];
  const walk = (e: ReaderEntry) => {
    out.push(e);
    for (const k of e.kids ?? []) walk(k);
  };
  walk(root);
  return out;
}

/** The chapters and sections from the start note down to the page, the page last; empty when the page is in no
 *  toctree. */
export function trailTo(root: ReaderEntry, id: string): ReaderEntry[] {
  const path: ReaderEntry[] = [];
  const walk = (e: ReaderEntry): boolean => {
    path.push(e);
    if (e.id === id) return true;
    for (const k of e.kids ?? []) if (walk(k)) return true;
    path.pop();
    return false;
  };
  return walk(root) ? path : [];
}

/** A page by its id, in the contents or among the Other pages. */
export function findPage(contents: ReaderContents, id: string): ReaderEntry | undefined {
  return readingOrder(contents.root).find((e) => e.id === id) ?? contents.other?.find((e) => e.id === id);
}

/** Where a page stands: its place in the reading order (from 0; -1 for an Other page), the count, the pages before
 *  and after it (an Other page has neither), and its crumbs (the guide's name, the chapters, the page; an Other page
 *  is its own title alone). */
export function placeOf(contents: ReaderContents, id: string) {
  const order = readingOrder(contents.root);
  const at = order.findIndex((e) => e.id === id);
  const page = at >= 0 ? order[at] : contents.other?.find((e) => e.id === id);
  return {
    page,
    at,
    count: order.length,
    prev: at > 0 ? order[at - 1] : undefined,
    next: at >= 0 && at < order.length - 1 ? order[at + 1] : undefined,
    crumbs: at >= 0 ? trailTo(contents.root, id) : page ? [page] : [],
  };
}

/** The foot's words: "page 9 of 17", or "not in the contents" for an Other page. */
export const pageWords = (at: number, count: number) =>
  at >= 0 ? `page ${at + 1} of ${count}` : "not in the contents";

/** The contents head's count: "17 pages" (every page in the reading order, the start note too). */
export const countWords = (count: number) => `${count} ${count === 1 ? "page" : "pages"}`;

/** The chapters and sections open on arriving at a page: those it is in, and the page itself if it has pages. */
export function openFor(root: ReaderEntry, id: string): Set<string> {
  return new Set(
    trailTo(root, id)
      .filter((e) => e !== root && e.kids?.length)
      .map((e) => e.id),
  );
}

/** F1's docs panel's foot (DocsPanel): a page's note path and its place, from the export's `reader/contents.json`; the
 *  path alone until they are read, or when the page isn't in them. */
export function docsFoot(file: ReaderContentsFile | null, page: string): { path: string; place: string } {
  const p = file ? placeOf(file.contents as unknown as ReaderContents, page) : null;
  return { path: p?.page?.path ?? `${page}.md`, place: p?.page ? pageWords(p.at, p.count) : "" };
}

/** The bar's lockup. With no title (none set, or an empty one) it is the default: Malachite's mark, "Malachite reader",
 *  and the hub's name in a read-only well; with one, the hub's own: its icon (Malachite's mark when it has none) and
 *  its title in Funnel Display, and no well (it would only say the name again). */
export type ReaderLockup = { kind: "default"; hub: string } | { kind: "own"; title: string; icon?: string };

export function lockupOf({ hub, title, icon }: { hub: string; title?: string; icon?: string }): ReaderLockup {
  const t = title?.trim();
  return t ? { kind: "own", title: t, icon: icon || undefined } : { kind: "default", hub };
}

/** The heading On this page marks: the last one whose top has reached the page's top edge (`tops` in the page body's
 *  scroll space, in document order; `line` px of slack), the first while none has; -1 without headings. At the foot
 *  of the page (`end`), the last one, so a short last section can be marked. */
export function activeHeading(tops: readonly number[], scrollTop: number, { line = 24, end = false } = {}): number {
  if (!tops.length) return -1;
  if (end) return tops.length - 1;
  let at = 0;
  for (let i = 0; i < tops.length; i++) if (tops[i] <= scrollTop + line) at = i;
  return at;
}

/** The reader's widths (the approved mockup): the contents 272 px, On this page 208 px, and the note keeps Malachite's
 *  360 px (usePanelFit's `main`). */
export const READER_WIDTHS = { contents: 272, outline: 208, main: 360 } as const;

/** What the row takes besides the side panels and the note: the bay's edges and padding, and the gutter at the right
 *  (and at the left while there are no contents). */
export const READER_FIXED = 2 + 2 * 14 + 14;

/** On this page is drawn only while the window has room for it beside the open contents and the note; otherwise it
 *  goes (at 480 px only the contents' slim bar and the note are left, as the mockup draws it). */
export const outlineFits = (width: number) =>
  width - READER_FIXED >= READER_WIDTHS.contents + READER_WIDTHS.main + READER_WIDTHS.outline;
