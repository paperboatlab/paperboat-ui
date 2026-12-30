// The toast rules that are logic, not looks (Toasts.tsx draws them).
import { withDetails } from "./details.ts";

/** A duration token (`5s`, `5000ms`, `150ms cubic-bezier(…)` as --motion computes) in ms; `fallback` when it isn't
 *  set. Only its first word counts: an easing after it is no part of the time. */
export function ms(v: string, fallback: number) {
  const m = /^\s*(-?[\d.]+)\s*(ms|s)?/.exec(v);
  const n = m ? parseFloat(m[1]) : Number.NaN;
  return Number.isFinite(n) ? (m?.[2] === "ms" ? n : n * 1000) : fallback;
}

/** Whether a toast leaves on its own: every one does but working, which waits for its end (the same id shown again
 *  as done or failed). A failure, a warning or one that offers a key stays longer (`stayFor`), never for good: the
 *  bell keeps them (paperboat-ui user issues, 2026-12-13: a toast that stays hides what is under it). */
export const leaves = (state?: ToastState) => state !== "working";

/** The longest any toast stays on screen of its own time, its fade included, whatever the tokens say: 10 s. Time
 *  stops while the pointer or focus is on it, and goes on from where it stopped when they leave. */
export const STAY_MAX = 10_000;
/** The shortest a done toast (or news) stays, however many are on screen or waiting: time to see it came. */
export const STAY_MIN = 2_000;
/** The shortest a failed or warning toast stays: five seconds to read what went wrong, queue or no queue. */
export const STAY_MIN_READ = 5_000;
/** The most toasts on screen at once: the ones past it wait their turn (`onScreen`), never dropped unseen. */
export const SHOWN_MAX = 4;

/** How long a toast stays on screen (ms), from when it shows until it has faded out, or null for one that doesn't
 *  leave on its own (working). `stay` is --toast-stay (done, and news with no state); `long` is --toast-stay-long, for
 *  one the user has to read or act on (a failure, a warning, one with a key). Both are capped at STAY_MAX. With more
 *  than two on screen or waiting (`shown`) each stays shorter, two in `shown`'s share of its time, never under
 *  STAY_MIN (2 s), and a failed or warning toast never under STAY_MIN_READ (5 s). */
export function stayFor(
  state: ToastState | undefined,
  actions: readonly NoteAction[] | undefined,
  shown: number,
  stay = 5_000,
  long = STAY_MAX,
): number | null {
  if (!leaves(state)) return null;
  const read = state === "failed" || state === "warning" || Boolean(actions?.length);
  const base = Math.min(STAY_MAX, read ? long : stay);
  const floor = state === "failed" || state === "warning" ? STAY_MIN_READ : STAY_MIN;
  return Math.round(Math.max(Math.min(base, floor), base * Math.min(1, 2 / Math.max(1, shown))));
}

/** Whether a toast is one to read: a failure or a warning goes ahead of the others in the queue. */
const urgent = (state?: ToastState) => state === "failed" || state === "warning";

/** Which toasts are on screen. `on` are the ones that are now: they keep their place until their own time ends or
 *  they are dismissed, whatever news comes on an older id, and the free places (`max`, less `held` by toasts still
 *  fading out) are filled from the queue, a waiting failure or warning before the waiting others, each in their own
 *  order. The rest wait, unseen and unannounced, and come in as places free. Nothing is sent away early, so a
 *  failure, a warning or a working toast's end is always shown (news on a waiting toast's id changes it where it
 *  waits). Working toasts never leave on their own, so while any toast that does is on screen or waiting they take at
 *  most `max - 1` places: the newest working one on screen steps aside (`aside`: it fades and glides out, the bell
 *  keeps its spinner) and comes back as places free, and the queue never waits on them for good. `shown` is in the
 *  toasts' order, `entering` the new ones among them in the order they come in. */
export function onScreen<T extends { id: number; state?: ToastState }>(
  toasts: readonly T[],
  on: ReadonlySet<number> = new Set(),
  max = SHOWN_MAX,
  held = 0,
): { shown: T[]; entering: T[]; aside: T[]; waiting: number } {
  const working = max - (toasts.some((t) => leaves(t.state)) ? 1 : 0);
  const kept = toasts.filter((t) => on.has(t.id)).slice(0, max);
  const aside: T[] = [];
  let busy = kept.filter((t) => !leaves(t.state)).length;
  for (let i = kept.length - 1; i >= 0 && busy > working; i--)
    if (!leaves(kept[i].state)) busy--, aside.push(...kept.splice(i, 1));
  const queue = toasts.filter((t) => !kept.includes(t));
  const entering: T[] = [];
  for (const t of [...queue.filter((t) => urgent(t.state)), ...queue.filter((t) => !urgent(t.state))]) {
    if (kept.length + entering.length + held >= max) break;
    if (leaves(t.state)) entering.push(t);
    else if (busy < working) busy++, entering.push(t);
  }
  const shown = toasts.filter((t) => kept.includes(t) || entering.includes(t));
  return { shown, entering, aside, waiting: toasts.length - shown.length };
}

/** What is left of a toast's time (ms) before it starts to fade, so that it has faded out at `stay`: `spent` is the
 *  time it already showed before it was last held, `since` when it was last shown or let go. */
export const timeLeft = (stay: number, fade: number, spent: number, since: number, now: number) =>
  Math.max(0, stay - fade - spent - (now - since));

/** An easing token (`cubic-bezier(.65, 0, .25, 1)`, as --ease is) as a function of 0..1, for a slide drawn frame by
 *  frame; linear for anything else. */
export function easing(v: string): (x: number) => number {
  const m = /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(v);
  if (!m) return (x) => Math.min(1, Math.max(0, x));
  const [x1, y1, x2, y2] = m.slice(1).map(Number);
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0,
      hi = 1,
      t = x;
    for (let i = 0; i < 30; i++) {
      t = (lo + hi) / 2;
      if (at(x1, x2, t) < x) lo = t;
      else hi = t;
    }
    return at(y1, y2, t);
  };
}

/** warning: something to look at that didn't stop the work (the warning mark in ink, never red). */
export type ToastState = "working" | "done" | "warning" | "failed";
/** A key on a toast, under its words (Save, Review): a follow-up, never a question. One may be primary. */
export type NoteAction = { label: string; run: () => void; primary?: boolean };
/** One entry of the notifications history: a toast and when it last changed. */
/** `help`: the docs' page for it (a catalogue message's, helpModel.ts helpUrl): the toast and its entry offer Learn more.
 *  `msg`: its catalogue message's id; under a DocsScope, a toast without `help` links to that id's page. */
export type Note = {
  id: number;
  title: string;
  detail?: string;
  state?: ToastState;
  actions?: NoteAction[];
  help?: string;
  msg?: string;
  at: number;
};
export const LOG_MAX = 50;

/** The history with this toast added, or its entry (same id) moved up with the latest news; newest first. */
export function record(log: Note[], note: Note): Note[] {
  return [note, ...log.filter((n) => n.id !== note.id)].slice(0, LOG_MAX);
}

/** How long ago, in words: "now", "3 min ago", "2 h ago", then the day. */
export function ago(at: number, now: number) {
  const s = (now - at) / 1000;
  if (s < 45) return "now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

let ids = 0;
/** A new toast's id: a count, so no two in a window are the same (paperboat-ui#482). */
export const nextToastId = () => ++ids;

/** A toast as `show` takes it, without its id. */
export type ToastNews = {
  title: string;
  detail?: string;
  state?: ToastState;
  actions?: NoteAction[];
  help?: string;
  msg?: string;
  /** Called when the user closes it with ✕: a job that tells its progress on it stops telling. */
  closed?: () => void;
};

/** Something the user asked for failed: `title` ("Couldn't do that"), and the error's own words under it, the first
 *  line of several with Details for all. With the kit's title it is the kit's message `kit.msg.failed` (catalogue.ts),
 *  whose Learn more a DocsScope gives. */
export function failedToast(e: unknown, title = FAILED): ToastNews {
  const why = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
  // an error that names its docs page (a catalogue message from the app's server) keeps it: Learn more
  const help =
    e && typeof e === "object" && "help" in e && typeof (e as { help: unknown }).help === "string"
      ? (e as { help: string }).help
      : undefined;
  return withDetails(why, (detail) => ({
    title,
    detail,
    state: "failed",
    ...(help ? { help } : title === FAILED ? { msg: "kit.msg.failed" } : {}),
  }));
}
const FAILED = "Couldn't do that";

/** A text the clipboard took: "Path copied", the text under it, cut at 80 characters. */
export const copiedToast = (text: string, what: string): ToastNews => ({
  title: `${what} copied`,
  detail: text.length > 80 ? `${text.slice(0, 80)}…` : text,
  state: "done",
  msg: "kit.msg.copied",
});
