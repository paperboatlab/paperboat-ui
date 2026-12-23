// The editor's tabs (REBRAND "Tab menu"): what a right click on a tab offers, what each close closes and
// which tab shows after. Pure rules; the host owns the tab list, the pins, saving and the files.
//
// - A close never loses work: the host saves a tab before it drops it (the apps save as you type).
// - Pinned tabs sit first and close only by their own Close; Others, To the right, Saved and All pass them.
// - Close saved leaves every tab with unsaved changes open.
// - When the shown tab closes, its right neighbour shows, else its left, else nothing.
// - An item that would do nothing stays, greyed, and says why.
//
// Preview tabs (the hub's "Preview tabs" note, VS Code's preview mode): a file opened only to look at it shows in
// the strip's one preview tab, its name in italic, and the next one opened that way takes its place. An edit, a
// double click, Pin, a run or Keep open keeps it, in place. A preview is never unsaved (its first edit keeps it)
// and never pinned, so replacing it loses nothing.
import type { Command } from "../commands/commands.ts";
import { withKitWords } from "../commands/commandWords.ts";
import type { MenuEntry } from "../menus/Menu.tsx";

export type TabClose = "this" | "others" | "right" | "saved" | "all";

export type TabSet = {
  /** The paths in strip order. */
  tabs: readonly string[];
  pinned?: ReadonlySet<string>;
  /** Not saved yet. */
  dirty?: (path: string) => boolean;
  /** The strip's preview tab, if any (Keep open is offered for it). */
  preview?: string | null;
};

/** What the host keeps for its strip: the tabs in order, the shown one and the preview (at most one). */
export type TabStrip = { tabs: readonly string[]; current: string | null; preview: string | null };

export type OpenHow = {
  /** A deliberate open (a double click, New, Open file…, Open to the side), or previews are off: a kept tab. */
  keep?: boolean;
  pinned?: ReadonlySet<string>;
  dirty?: (path: string) => boolean;
  /** At most this many kept tabs (the preview doesn't count); past it the leftmost that is not pinned, unsaved or
   *  shown closes. None that may close: the strip grows. */
  limit?: number;
};

/** The strip once `path` opens and shows. Already open, it just shows (a keep: true keeps it if it was the preview).
 *  A new preview takes the old one's place; with no preview, a new tab goes right of the shown one, after the pins.
 *  An unsaved or pinned preview is never replaced: it stays as a kept tab, so no work is lost.
 *  `closed`: the tabs it dropped (the replaced preview, the kept tabs past `limit`). */
export function openTab(
  strip: TabStrip,
  path: string,
  { keep = false, pinned, dirty, limit }: OpenHow = {},
): TabStrip & { tabs: string[]; current: string; closed: string[] } {
  const { tabs, current, preview } = strip;
  if (tabs.includes(path))
    return { tabs: [...tabs], current: path, preview: keep && preview === path ? null : preview, closed: [] };
  let next = [...tabs];
  const closed: string[] = [];
  // a preview is never unsaved or pinned (an edit or Pin keeps it first); if a host missed that, it stays, kept
  if (!keep && preview !== null && next.includes(preview) && !dirty?.(preview) && !pinned?.has(preview)) {
    next[next.indexOf(preview)] = path;
    return { tabs: next, current: path, preview: path, closed: [preview] };
  }
  const pins = next.filter((t) => pinned?.has(t)).length;
  const at = Math.max(current === null ? next.length : next.indexOf(current) + 1, pins);
  next.splice(at, 0, path);
  const nowPreview = keep ? preview : path;
  if (limit !== undefined) {
    let over = next.filter((t) => t !== nowPreview).length - limit;
    for (const t of [...next]) {
      if (over <= 0) break;
      if (t === path || t === nowPreview || t === current || pinned?.has(t) || dirty?.(t)) continue;
      closed.push(t);
      over--;
    }
    next = next.filter((t) => !closed.includes(t));
  }
  return { tabs: next, current: path, preview: nowPreview, closed };
}

/** The strip with `path` kept: the preview becomes a normal tab, where it is. Anything else is left as it is. */
export function keepTab<S extends TabStrip>(strip: S, path: string): S {
  return strip.preview === path ? { ...strip, preview: null } : strip;
}

/** Keep open for Ctrl K (`tab.keep`): keeps the shown preview. No key of its own: Ctrl K takes no chords, and on the
 *  strip Enter keeps the shown preview. Its menu, "tabs", is in no app's bar (as Open example), so only Ctrl K lists it. */
export function keepCommand(
  { current, preview }: { current: string | null; preview: string | null },
  keep: (path: string) => void,
  menu = "tabs",
  group = "tabs",
): Command {
  const on = preview !== null && preview === current;
  return withKitWords({
    from: "kit",
    id: "tab.keep",
    label: "Keep open",
    menu,
    group,
    enabled: on,
    why: "The shown tab isn't a preview",
    when: "the shown tab is a preview",
    run: () => {
      if (on) keep(preview);
    },
  });
}

/** The tabs a close removes, in strip order. */
export function tabsToClose(close: TabClose, path: string, { tabs, pinned, dirty }: TabSet): string[] {
  if (close === "this") return tabs.includes(path) ? [path] : [];
  const at = tabs.indexOf(path);
  return tabs.filter(
    (t, i) =>
      !pinned?.has(t) &&
      (close === "others" ? t !== path : close === "right" ? i > at : close === "saved" ? !dirty?.(t) : true),
  );
}

/** The strip and the shown tab once `closing` is gone. */
export function afterClose(
  tabs: readonly string[],
  current: string | null,
  closing: readonly string[],
): { tabs: string[]; current: string | null } {
  const gone = new Set(closing);
  const rest = tabs.filter((t) => !gone.has(t));
  if (current === null || !gone.has(current)) return { tabs: rest, current };
  const at = tabs.indexOf(current);
  const next =
    tabs.slice(at + 1).find((t) => !gone.has(t)) ??
    tabs
      .slice(0, Math.max(at, 0))
      .reverse()
      .find((t) => !gone.has(t));
  return { tabs: rest, current: next ?? null };
}

/** Pinned tabs first, each group in its own order. */
export function orderTabs(tabs: readonly string[], pinned: ReadonlySet<string>): string[] {
  return [...tabs.filter((t) => pinned.has(t)), ...tabs.filter((t) => !pinned.has(t))];
}

/** How far a strip spanning [left, right] scrolls (+ right) to show a tab spanning [left, right] wholly:
 *  nothing when it is in view, else the least move; a tab wider than the strip shows its start. */
export function revealDelta(strip: { left: number; right: number }, tab: { left: number; right: number }): number {
  if (tab.left < strip.left) return tab.left - strip.left;
  if (tab.right > strip.right) return Math.min(tab.right - strip.right, tab.left - strip.left);
  return 0;
}

export type TabActions = {
  /** Save what is unsaved among `paths`, then drop them (afterClose gives the new strip). */
  close: (paths: string[]) => void;
  /** Keep the preview (keepTab): with it, the preview's menu starts with Keep open, and Pin keeps it too. */
  keep?: (path: string) => void;
  pin?: (path: string, on: boolean) => void;
  /** Reveal in Files: show the Files panel through the app's panel fit (`fit.set(id, false)`, so a folded panel opens
   *  too, not only a hidden one) and pass the tree a new `reveal` ({ path }): FileTree opens the folders down to the
   *  file, chooses it, scrolls to it and focuses it. */
  reveal?: (path: string) => void;
  /** The app's file menu for this file (REBRAND "File menu", as the tree shows it), without its Open group:
   *  the owning app's group, Rename · Duplicate · Move, Copy link · Copy path, …, Move to trash last. */
  file?: MenuEntry[];
};

/** The menu a right click on the tab of `path` opens: the tab's own group (Keep open for the preview, the closes,
 *  Pin, Reveal in Files), then the file's menu, the same one the tree shows. */
export function tabMenu(path: string, set: TabSet, actions: TabActions): MenuEntry[] {
  const pinned = !!set.pinned?.has(path);
  const preview = !!actions.keep && set.preview === path;
  const closeItem = (id: TabClose, label: string, why: string): MenuEntry => {
    const paths = tabsToClose(id, path, set);
    return { id: `tab-${id}`, label, disabled: !paths.length, why, run: () => actions.close(paths) };
  };
  const out: MenuEntry[] = [
    ...(preview
      ? [{ id: "tab-keep", label: "Keep open", shortcut: "Enter", run: () => actions.keep!(path) }, "-" as const]
      : []),
    closeItem("this", "Close", ""),
    closeItem("others", "Close others", set.pinned?.size ? "No other unpinned tabs" : "No other tabs"),
    closeItem("right", "Close to the right", "Nothing to the right"),
    closeItem("saved", "Close saved", "Every tab has unsaved changes"),
    closeItem("all", "Close all", "Every tab is pinned"),
  ];
  const tab: MenuEntry[] = [];
  if (actions.pin)
    tab.push({
      id: "tab-pin",
      label: pinned ? "Unpin" : "Pin",
      icon: "pin",
      run: () => {
        if (preview) actions.keep!(path); // a pinned tab is never a preview
        actions.pin!(path, !pinned);
      },
    });
  if (actions.reveal) tab.push({ id: "tab-reveal", label: "Reveal in Files", run: () => actions.reveal!(path) });
  if (tab.length) out.push("-", ...tab);
  if (actions.file?.length) out.push("-", ...actions.file);
  return out;
}
