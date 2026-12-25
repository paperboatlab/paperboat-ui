// Help's pure half: the types every app's provider fills in, the F1 command and the matcher.
import { describe, type Chord, type Command } from "../commands/commands.ts";
import { withKitWords } from "../commands/commandWords.ts";
import type { DocsWindowStore } from "./docsWindowModel.ts";

export type HelpItem = { id: string; title: string; kind?: string; summary?: string };
/** A page: `text` is plain paragraphs ("## " headings, "- " lists, `code` in backticks); `html` is sanitized before it's shown. */
export type HelpPage = {
  title: string;
  kind?: string;
  text?: string;
  html?: string;
  link?: { label: string; href: string };
};
export type HelpProvider = {
  /** What matches the query (all of it is the app's: guides, symbols, classes, blocks). */
  items: (query: string) => HelpItem[] | Promise<HelpItem[]>;
  page: (id: string) => HelpPage | null | Promise<HelpPage | null>;
  /** A link in a page that stays in Help (`modelica://…`): the query it opens; null leaves it to the browser. */
  link?: (href: string) => string | null;
};

/** F1, in every app. */
export const HELP_CHORD: Chord = { key: "f1" };

/** The Help command, the same in every app's registry: F1, the View menu and the command search. */
export const helpCommand = (open: () => void): Command =>
  withKitWords({
    from: "kit",
    id: "help",
    label: "Help…",
    menu: "view",
    group: "help",
    shortcut: describe(HELP_CHORD),
    chord: HELP_CHORD,
    run: open,
    keyDoes: F1_DOES,
  });

/** What F1 does (helpAtFocus), for its entry in Settings › Shortcuts and keys.json. */
export const F1_DOES =
  "The app's docs at the page of the panel or dialog with the focus; elsewhere, shows or hides them";

export const SHORTCUTS = "help:shortcuts";
/** docsHelp's one entry when no guide loaded. */
export const DOCS_OFFLINE = "doc:offline";

/** The entry Help opens: the one open before while it is listed, else the one the query names, else the first. The entry
 *  that says the guides didn't load isn't opened while the app has topics of its own. */
export function openTopic(list: HelpItem[], query: string, before: string | null): string | null {
  const own = list.some((i) => i.id !== DOCS_OFFLINE && i.id !== SHORTCUTS);
  const from = own ? list.filter((i) => i.id !== DOCS_OFFLINE) : list;
  if (from.some((i) => i.id === before)) return before;
  const q = query.trim();
  const named = from.find((i) => i.title === q) ?? from.find((i) => i.title.toLowerCase() === q.toLowerCase());
  return (named ?? from[0])?.id ?? null;
}

/** The words of a query, lower-cased; an item matches when every word is in its title or summary. */
export function matches(item: HelpItem, query: string): boolean {
  const text = `${item.title} ${item.summary ?? ""} ${item.kind ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => text.includes(w));
}

/** Where a message's Learn more goes: each docs site has one small page per help id under `help/`, which leads
 *  to the section that documents it (docs/export.md). One place to change it. F1 opens the docs the app ships instead. */
export const HELP_DOCS = "https://paperboatlab.org/docs/";

/** A help id: `<app>.<kind>.<name>` (`julix.panel.figure`, `julix.msg.save-failed`, `simplicial.block.lag`). */
export const HELP_ID = /^[a-z][a-z0-9-]*\.(panel|dialog|page|block|msg)\.[a-z0-9]+(-[a-z0-9]+)*$/;
/** `block`: a block of a canvas (Simplicial's), documented by a note of the app's docs hub (Malachite reader). */
export type HelpKind = "panel" | "dialog" | "page" | "block" | "message";

/** One help id of the app's interface: `parent`, a panel inside a page or a tab in a dialog. In window order. */
export type HelpEntry = { id: string; kind: Exclude<HelpKind, "message">; title: string; parent?: string };

/** The docs' page for a help id: `version` is the app's release, or "next" for a build that isn't one. */
export function helpUrl(app: string, version: string, id: string, base = HELP_DOCS): string {
  return `${base}${encodeURIComponent(app)}/${encodeURIComponent(version || "next")}/help/${encodeURIComponent(id)}.html`;
}

/** The help id whose page on the docs site `url` is (helpUrl), or undefined for another address. */
export function helpIdOf(url: string): string | undefined {
  const id = url.startsWith(HELP_DOCS) ? /\/help\/([^/]+)\.html$/.exec(url)?.[1] : undefined;
  return id && HELP_ID.test(id) ? id : undefined;
}

/** The help id of what has the focus: the nearest panel, dialog or page around `el` that carries one
 *  (`data-help`), or null. */
export function helpIdAt(el: Element | null): string | null {
  return el?.closest?.("[data-help]")?.getAttribute("data-help") ?? null;
}

/** Where an app's docs are on the site: its name in the docs' URLs and the version they are at ("next" for a build
 *  that isn't a release). */
export type DocsAt = { app: string; version: string };

/** The F1 key, the same in every app: the docs window at the page and heading of the panel, dialog or page with the
 *  focus (helpIdAt), at the docs' start page for one no note documents; with no help id at the focus, the window shown
 *  or hidden. Where `keep` says F1 is the app's own (a script's text: the language's docs), `fallback`, the app's Help.
 *  For the key only: Help… from a menu or Ctrl K opens Help. Everything comes from the app's own export; it never goes
 *  to a website. */
export function helpAtFocus(
  docs: DocsWindowStore,
  fallback: () => void,
  keep?: (el: Element) => boolean,
): void | Promise<void> {
  const el = typeof document === "undefined" ? null : document.activeElement;
  if (el && keep?.(el)) return fallback();
  const id = helpIdAt(el);
  if (!id) return docs.toggle();
  return docs.open(id);
}
