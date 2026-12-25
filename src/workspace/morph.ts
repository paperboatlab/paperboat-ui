// Morph mode (paperboat-ui#116, mockup agent-docs/rebrand/apps/morph): opening a file another app owns turns
// this window into that app. The page navigates in place and the kit animates both halves around one shared
// geometry, the window less a margin: leaving, the app's focus panel grows to it; arriving, the next app's card
// starts there and shrinks into its own focus panel. Here the pure parts; MorphView.tsx draws.
import { showsAs } from "../preview/filePreviewModel.ts";
import type { MenuItem } from "../menus/Menu.tsx";
import { type ClickMode, isKeepMinutes, KEEP_MINUTES, KEEP_MINUTES_MAX } from "../settings/settingsSchema.ts";

export {
  CLICK_MODES,
  type ClickMode,
  isKeepMinutes,
  isOpenMode,
  KEEP_MINUTES,
  KEEP_MINUTES_MAX,
  OPEN_MODES,
  type OpenMode,
} from "../settings/settingsSchema.ts";

export const keepMinutesOf = (settings: unknown): number => {
  const k = (settings as { keepMinutes?: unknown } | null)?.keepMinutes;
  return isKeepMinutes(k) && k <= KEEP_MINUTES_MAX ? k : KEEP_MINUTES; // as the settings schema reads it
};

export type Rect = { x: number; y: number; w: number; h: number };

/** The card at its widest: the window less two gutters (28 px) on every side, so it still reads as framed. */
export const MARGIN = 28;
export const fullRect = (width: number, height: number, margin = MARGIN): Rect => ({
  x: margin,
  y: margin,
  w: Math.max(0, width - 2 * margin),
  h: Math.max(0, height - 2 * margin),
});

/** The card's place as WAAPI keyframe values. */
export const box = (r: Rect) => ({ left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });

export type Way = "left" | "right" | "up" | "down";
/** Where a panel steps aside to, from where it sits by the focus panel: above it up, below it down, else to its side. */
export function wayOut(panel: Rect, focus: Rect): Way {
  if (panel.y + panel.h <= focus.y + 1) return "up";
  if (panel.y >= focus.y + focus.h - 1) return "down";
  return panel.x + panel.w / 2 < focus.x + focus.w / 2 ? "left" : "right";
}
/** The step aside itself, a short slide (the mockup's). */
export const SHIFT: Record<Way, string> = {
  left: "translateX(-28px)",
  right: "translateX(28px)",
  up: "translateY(-18px)",
  down: "translateY(22px)",
};

/** The query that says a page was opened by a morph, and by which app's name (the Launcher's window follows it). */
export const MORPH_PARAM = "morph";
/** The query that says which page a morph left (`BackTo`, JSON): the page it arrives on keeps it in `history.state`,
 *  so Alt Left and the mouse's back button go back through the morph (paperboat-ui#129). */
export const BACK_PARAM = "back";
/** The page a morph left: its app (manifest name), label and address. */
export type BackTo = { app: string; label: string; url: string };
/** The next app's address with the morph said, `app` its manifest name: its own query (`?open=<file>`) and hash kept;
 *  `back`, the page it leaves. */
export function morphUrl(url: string, app: string, base = "http://127.0.0.1/", back?: BackTo): string {
  const u = new URL(url, base);
  u.searchParams.set(MORPH_PARAM, app);
  if (back) u.searchParams.set(BACK_PARAM, JSON.stringify(back));
  return u.href;
}
/** The page a morph left, as the arriving page's query says it: an app's name and a page on this page's host (a link
 *  can't make Back probe elsewhere), else null. */
export function backOf(search: string, here = "http://127.0.0.1/"): BackTo | null {
  try {
    const b = JSON.parse(new URLSearchParams(search).get(BACK_PARAM) ?? "null") as Partial<BackTo> | null;
    if (
      !b ||
      typeof b.app !== "string" ||
      !/^[a-z][a-z0-9-]*$/.test(b.app) ||
      typeof b.label !== "string" ||
      typeof b.url !== "string"
    )
      return null;
    const u = new URL(b.url),
      h = new URL(here);
    return /^https?:$/.test(u.protocol) && u.hostname === h.hostname
      ? { app: b.app, label: b.label, url: u.href }
      : null;
  } catch {
    return null;
  }
}
/** An app's mark as its own server serves it (every app's page has marks/<app>/ beside it): the card shows the next
 *  app's mark from there, as that app's page shows its own, so both halves draw the same picture. */
export const markAt = (url: string, app: string, base = "http://127.0.0.1/"): string | null =>
  /^[a-z][a-z0-9-]*$/.test(app) ? new URL(`/marks/${app}/rest.webp`, new URL(url, base)).href : null;

/** Whether this page arrives by a morph, and the file it opens (`?open=`, for the card). */
export function arrival(search: string): { file?: string } | null {
  const q = new URLSearchParams(search);
  if (!q.has(MORPH_PARAM)) return null;
  const open = q.get("open");
  return open ? { file: open.split(/[\\/]/).pop() } : {};
}
/** The query without the morph's word: what the page keeps (a reload is no morph). */
export function withoutMorph(search: string): string {
  const q = new URLSearchParams(search);
  q.delete(MORPH_PARAM);
  q.delete(BACK_PARAM);
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** An app as `paperboat app list` gives it: `opens`, the extensions it owns, `views`, those it opens but doesn't own
 *  (its apps.toml entry: every app views `pbr`), and `installed`, null when it isn't. */
export type AppEntry = {
  name: string;
  label: string;
  opens?: readonly string[];
  views?: readonly string[];
  installed?: unknown;
};
/** Whether an app is installed; a list its caller cut to the installed ones needn't say. */
export const isInstalled = (app: AppEntry) => app.installed === undefined || !!app.installed;
/** The app that owns a file by its extension (the manifests say), unless it is `self` or none does. */
export function ownerOf<A extends AppEntry>(path: string, apps: readonly A[], self?: string): A | undefined {
  const m = /\.([^./\\]+)$/.exec(path),
    ext = m?.[1].toLowerCase();
  if (!ext) return undefined;
  const app = apps.find((a) => a.opens?.some((o) => o.toLowerCase() === ext));
  return app && app.name !== self ? app : undefined;
}

/** Whether a path is a Paperboat container (`.pbr`): no app owns it, every app views it, and the app it opens in
 *  is the one that wrote it (`resultsOwner`). */
export const isPbr = (path: string) => /\.pbr$/i.test(path);

/** The app a results file opens in (Results format, stage 9): the one its manifest's `origin.app` names (`pbrHead`),
 *  else the app the user is in; undefined when that is `self` (it opens here), as `ownerOf`. */
export function resultsOwner<A extends AppEntry>(
  origin: string | undefined,
  apps: readonly A[],
  self?: string,
): A | undefined {
  const app = origin ? apps.find((a) => a.name === origin) : undefined;
  return app && app.name !== self ? app : undefined;
}

/** The app a file opens in, if not here: a `.pbr`'s by `origin` (`resultsOwner`, its manifest read), any other by the
 *  manifests' `opens` (`ownerOf`). */
export const ownerFor = <A extends AppEntry>(
  path: string,
  apps: readonly A[],
  self?: string,
  origin?: string,
): A | undefined => (isPbr(path) ? resultsOwner(origin, apps, self) : ownerOf(path, apps, self));

/** What stands in Open in's place for another app's file while that app isn't installed (`self`: the label of the app
 *  that shows the file; `text`: whether the file has text for it to show meanwhile). */
export const notInstalledWords = (app: AppEntry, self: string, text = true) =>
  `${app.label} draws this once it is installed (paperboat app install ${app.name})${text ? `; until then ${self} shows its text` : ""}.`;

/** What a click on a file does: `go` "app", its app opens it; "here", this app shows it. Here, `app` is the other app
 *  that owns it (Open in <app> goes above it), and `words` say why that app can't open it yet. */
export type FileClick<A extends AppEntry = AppEntry> = { go: "app"; app: A } | { go: "here"; app?: A; words?: string };

/** The one rule every app's click on a file follows. A file no other app owns shows here. Another app's: it goes to
 *  its app when the setting says so (`click`, settings.json `otherFiles`) or the user named the app (`explicit`: Open
 *  in …, Switch app…, a run card's Open), else it shows here; while its app isn't installed it shows here, saying so.
 *  Without `click` it goes to the app, as before there was a setting. */
export function fileClick<A extends AppEntry>(
  path: string,
  {
    apps,
    self,
    click = "app",
    explicit = false,
    origin,
  }: {
    apps: readonly A[];
    self: string;
    click?: ClickMode;
    explicit?: boolean;
    /** A `.pbr`'s `origin.app`, from its manifest. */
    origin?: string;
  },
): FileClick<A> {
  const app = ownerFor(path, apps, self, origin);
  if (!app) return { go: "here" };
  if (!isInstalled(app)) {
    const me = apps.find((a) => a.name === self)?.label ?? self.charAt(0).toUpperCase() + self.slice(1);
    return { go: "here", words: notInstalledWords(app, me, showsAs(path) === "text") };
  }
  return explicit || click === "app" ? { go: "app", app } : { go: "here", app };
}

/** A file menu's Open in <app> (Malachite's file menu, any tree's): the app the manifests say owns the file, when it
 *  isn't this one, or for a `.pbr` the app that wrote it (`origin`, its manifest's `origin.app`); `run` opens it there
 *  (`openInApp`, or `openAnywhere` with `explicit`). None when no other app owns it, or that app isn't installed. One entry for every app, from `paperboat app list`'s
 *  `opens` (QA of Morph mode, B2: Malachite's was always greyed). */
export function openInItem<A extends AppEntry>(
  path: string,
  apps: readonly A[],
  self: string,
  run: (app: A) => void,
  origin?: string,
): MenuItem | null {
  const owner = ownerFor(path, apps, self, origin);
  return owner && isInstalled(owner)
    ? { id: "in", label: `Open in ${owner.label}`, icon: "link-external", run: () => run(owner) }
    : null;
}
