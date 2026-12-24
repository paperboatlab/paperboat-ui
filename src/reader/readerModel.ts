// The reader's pure half (Malachite reader, malachite#276; paperboat-ui#300): a hub read as a book, its contents given
// by the app (Malachite builds them from the hub's toctree blocks), and what the frame works out from them without a
// browser: the reading order (depth first from the start note), previous and next, the crumbs, "page 9 of 17" or "not in
// the contents", which chapters are open on arrival, the lockup the bar shows (Malachite reader, or the hub's own title
// and icon), the heading On this page marks, the widths the narrow fit works with, and the margin presets (the note
// column's measure and the gutter beside it). No app logic: the kit draws, the app says what there is.
import type { SearchItem } from "../commands/Search.tsx";
import type { MenuEntry } from "../menus/Menu.tsx";
import type { ReaderContentsFile } from "../help/docsPanelModel.ts";
import { ICONS, type IconName } from "../icons/iconSet.ts";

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
  /** The caption of the group this entry starts (the heading above its toctree block, paperboat-ui#417): drawn over its
   *  row in the contents, as the label of Other pages is; the entries after it, up to the next one with a `group`, are
   *  in it. Entries with none look as they did. */
  group?: string;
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

// ── the margins (paperboat-ui#348; the approved mockup malachite-m6-m7) ──
// The note column's measure and the gutter beside it, as three simple presets the user picks: Zen (a narrow, calm
// column), Normal (today's column) and Fill (the column takes the pane). The same presets are a setting
// (`malachite.margin`) and a reader's prop, so the two places cannot drift apart.

/** A margin preset: which column the reader draws. */
export type ReaderMargin = "zen" | "normal" | "fill";

/** The presets, in the order they are offered: the column's width (`max`) and the gutter beside it (`padX`, the
 *  desktop web docs' smaller one). */
export const READER_MARGINS: readonly {
  value: ReaderMargin;
  label: string;
  max: string;
  padX: string;
}[] = [
  { value: "zen", label: "Zen", max: "580px", padX: "24px" },
  { value: "normal", label: "Normal", max: "760px", padX: "24px" },
  { value: "fill", label: "Fill", max: "100%", padX: "24px" },
];

/** The margin a value stands for: the preset it names, or the default (`normal`) for anything else. */
export function normalizeReaderMargin(value: unknown): ReaderMargin {
  return READER_MARGINS.some((m) => m.value === value) ? (value as ReaderMargin) : "normal";
}

/** The style a margin gives the reader's root: the column's width and the gutter beside it, as CSS custom
 *  properties (the stylesheet reads them, with the same defaults). */
export function readerMarginStyle(margin: ReaderMargin): Record<string, string> {
  const m = READER_MARGINS.find((x) => x.value === margin) ?? READER_MARGINS[1];
  return { "--reader-doc-max": m.max, "--reader-doc-pad-x": m.padX };
}

// ── the docs site (stage 11.8, paperboat-ui#330; the approved mockup malachite-reader-docs-3fa5, option B) ──
// The reader's own bar holds the guides and the version, each a PickKey; a next build says Unreleased under the bar;
// search goes over every guide, this guide's results first, then the others' grouped by guide.

/** A guide on the docs site: an app's (its mark), the platform's, the developers'. `version` is the one this build
 *  links to (its newest release, or next from a next build), the side note in the guides' menu. */
export interface ReaderGuide {
  id: string;
  name: string;
  /** The app whose mark it shows (AppMark: Paperboat's for one the kit has no mark for); `id` when left out. */
  app?: string;
  /** Its own mark (a URL), for a guide the kit has no mark for. */
  icon?: string;
  version?: string;
}

/** A version of this guide's docs: next (the app's main branch, `unreleased`), the releases newest first, and older
 *  ones whose site is still a Sphinx build. `note` is its side note ("newest", "older site"; "unreleased" when an
 *  unreleased one has none). */
export interface ReaderVersion {
  id: string;
  label?: string;
  note?: string;
  unreleased?: boolean;
}

/** What the docs site adds to the reader: the guides and the one shown, the versions and the one shown, and where
 *  each goes (the app moves there: another guide's or version's page). `more` ends the guides' menu (paperboatlab.org).
 *  Either half may be left out: a release's own docs (F1, offline) show their version with no guides. */
export interface ReaderDocs {
  guides?: readonly ReaderGuide[];
  guide?: string;
  onGuide?: (id: string) => void;
  versions?: readonly ReaderVersion[];
  version?: string;
  onVersion?: (id: string) => void;
  /** Entries ending the guides' menu, after a rule (paperboatlab.org). */
  more?: MenuEntry[];
}

/** The guide shown's name; `fallback` (the hub's title or name) without guides. */
export const guideName = (docs: ReaderDocs | undefined, fallback: string) =>
  docs?.guides?.find((g) => g.id === docs.guide)?.name ?? fallback;

/** The version shown, by id (undefined when there are no versions). */
export const versionOf = (docs: ReaderDocs | undefined) => docs?.versions?.find((v) => v.id === docs.version);

/** The version's words: its label, else its id. */
export const versionWords = (v: ReaderVersion) => v.label ?? v.id;

/** The Unreleased banner, when the version shown is unreleased: the guide's name and the newest release to go to
 *  (the first version that isn't unreleased), if there is one. Null for a release. */
export function unreleasedOf(docs: ReaderDocs | undefined, fallback: string) {
  const v = versionOf(docs);
  if (!v?.unreleased) return null;
  return { name: guideName(docs, fallback), released: docs?.versions?.find((r) => !r.unreleased) };
}

/** A result from another guide (the site's merged search): its page's title, where it is, and going there. */
export interface GuideHit {
  guide: string;
  id: string;
  label: string;
  detail?: string;
  run: () => void;
}

/** The scopes of search across guides: the first shows every guide's results, the second only this guide's. */
export const GUIDE_SCOPES = ["All guides", "This guide"] as const;

/** Search across guides, as one list: this guide's results first, in their groups ("Simplicial · Pages", "· Headings",
 *  "· In the text"), then each other guide's, grouped by guide in the guides' order (one not listed last), each group's
 *  head with the guide's version (`groupMeta`) and the guide (`guide`, for its mark). This guide's are in the scope
 *  "This guide"; the others' in none, so "This guide" leaves them out. */
export function guideSearch(
  own: readonly SearchItem[],
  others: readonly GuideHit[],
  {
    guides = [],
    guide,
    name,
    version,
  }: { guides?: readonly ReaderGuide[]; guide?: string; name: string; version?: string },
): (SearchItem & { guide?: string })[] {
  const mine = own.map((it) => ({
    ...it,
    group: `${name} · ${it.group}`,
    groupMeta: version,
    scope: GUIDE_SCOPES[1],
    guide,
  }));
  const rank = (g: string) => {
    const i = guides.findIndex((x) => x.id === g);
    return i < 0 ? guides.length : i;
  };
  const theirs = others
    .filter((h) => h.guide !== guide)
    .map((h, order) => ({ h, order, at: rank(h.guide) }))
    .sort((a, b) => a.at - b.at || a.order - b.order)
    .map(({ h }) => {
      const g = guides.find((x) => x.id === h.guide);
      return {
        id: `${h.guide}:${h.id}`,
        label: h.label,
        detail: h.detail,
        icon: "file" as const,
        group: g?.name ?? h.guide,
        groupMeta: g?.version,
        guide: h.guide,
        run: h.run,
      };
    });
  return [...mine, ...theirs];
}

/** The accents a hub can ask for by name (reader.toml's `accent`): the kit's five, each tuned for light and dark
 *  (tokens.css `data-accent`), so no other colour. */
export const READER_ACCENTS = [
  { value: "vermilion", label: "Vermilion" },
  { value: "blue", label: "Blue" },
  { value: "purple", label: "Purple" },
  { value: "green", label: "Green" },
  { value: "slate", label: "Slate" },
] as const;
export type ReaderAccent = (typeof READER_ACCENTS)[number]["value"];

/** A key at the right end of the bar that goes somewhere else (reader.toml's `[[links]]`): its icon alone, `title` its
 *  hint and its name for a screen reader. */
export interface ReaderLink {
  title: string;
  icon: IconName;
  /** http, https or mailto. */
  url: string;
}
/** The links that can be drawn: they come from a file, so an icon the kit doesn't have or another kind of address
 *  (`javascript:`) is left out. */
export const readerLinks = (links: readonly ReaderLink[] = []) =>
  links.filter((l) => Object.hasOwn(ICONS, l.icon) && /^(https?:\/\/|mailto:)/i.test(l.url));
