// Morph mode (paperboat-ui#116, mockup agent-docs/rebrand/apps/morph): opening a file another app owns turns
// this window into that app. The page navigates in place and the kit animates both halves around one shared
// geometry, the window less a margin: leaving, the app's focus panel grows to it; arriving, the next app's card
// starts there and shrinks into its own focus panel. Here the pure parts; Morph.tsx draws.
import type { MenuItem } from "../Menu.tsx";

/** What the morph setting says: switch this window ("morph") or open the app in a new one (today's way). */
export type OpenMode = "morph" | "window";
export const OPEN_MODES: readonly OpenMode[] = ["morph", "window"];
export const isOpenMode = (v: unknown): v is OpenMode => OPEN_MODES.includes(v as OpenMode);

/** How long (minutes) the app a window morphed away from keeps running, so switching back is quick; 0 stops it
 *  at once. `settings.json` `keepMinutes`, read here alone (the Launcher's main process too, without React). */
export const KEEP_MINUTES = 10;
/** At most a day: a timer of more than 2^31 ms (about 24.8 days) fires at once. */
export const KEEP_MINUTES_MAX = 24 * 60;
export const isKeepMinutes = (k: unknown): k is number => typeof k === "number" && Number.isFinite(k) && k >= 0;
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

/** An app as `paperboat app list` gives it: `opens`, the extensions it owns (its apps.toml entry). */
export type AppEntry = { name: string; label: string; opens?: readonly string[] };
/** The app that owns a file by its extension (the manifests say), unless it is `self` or none does. */
export function ownerOf<A extends AppEntry>(path: string, apps: readonly A[], self?: string): A | undefined {
  const m = /\.([^./\\]+)$/.exec(path),
    ext = m?.[1].toLowerCase();
  if (!ext) return undefined;
  const app = apps.find((a) => a.opens?.some((o) => o.toLowerCase() === ext));
  return app && app.name !== self ? app : undefined;
}

/** A file menu's Open in <app> (Malachite's file menu, any tree's): the app the manifests say owns the file, when it
 *  isn't this one; `run` opens it there (`openAnywhere`, `openInApp`). None when no other app owns it. One entry for
 *  every app, from `paperboat app list`'s `opens` (QA of Morph mode, B2: Malachite's was always greyed). */
export function openInItem<A extends AppEntry>(
  path: string,
  apps: readonly A[],
  self: string,
  run: (app: A) => void,
): MenuItem | null {
  const owner = ownerOf(path, apps, self);
  return owner ? { id: "in", label: `Open in ${owner.label}`, icon: "link-external", run: () => run(owner) } : null;
}
