// The toast rules that are logic, not looks (Toasts.tsx draws them).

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

/** The longest any toast stays on screen, whatever the tokens say: 10 s. */
export const STAY_MAX = 10_000;
/** The shortest a toast stays, however many are on screen: time to see it came. */
export const STAY_MIN = 2_000;
/** The most toasts on screen at once: a new one past it sends the oldest away (`overflow`). */
export const SHOWN_MAX = 4;

/** How long a toast stays on screen (ms), or null for one that doesn't leave on its own (working). `stay` is
 *  --toast-stay (done, and news with no state); `long` is --toast-stay-long, for one the user has to read or act on (a
 *  failure, a warning, one with a key). Both are capped at STAY_MAX. With more than two on screen (`shown`) each
 *  stays shorter, two in `shown`'s share of its time, never under STAY_MIN. */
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
  return Math.round(Math.max(Math.min(base, STAY_MIN), base * Math.min(1, 2 / Math.max(1, shown))));
}

/** The toasts to send away so that at most `max` show: the oldest first, the ones that leave on their own before
 *  any that is working (whose end would otherwise come with no toast still showing its start). */
export function overflow(toasts: readonly { id: number; state?: ToastState }[], max = SHOWN_MAX): number[] {
  const extra = toasts.length - max;
  if (extra <= 0) return [];
  return [...toasts.filter((t) => leaves(t.state)), ...toasts.filter((t) => !leaves(t.state))]
    .slice(0, extra)
    .map((t) => t.id);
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

/** A toast as `show` takes it, without its id. */
export type ToastNews = {
  title: string;
  detail?: string;
  state?: ToastState;
  actions?: NoteAction[];
  help?: string;
  msg?: string;
};

/** Something the user asked for failed: `title` ("Couldn't do that"), and the error's own words under it. With the
 *  kit's title it is the kit's message `kit.msg.failed` (catalogue.ts), whose Learn more a DocsScope gives. */
export function failedToast(e: unknown, title = FAILED): ToastNews {
  const why = e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e);
  // an error that names its docs page (a catalogue message from the app's server) keeps it: Learn more
  const help =
    e && typeof e === "object" && "help" in e && typeof (e as { help: unknown }).help === "string"
      ? (e as { help: string }).help
      : undefined;
  return {
    title,
    detail: why,
    state: "failed",
    ...(help ? { help } : title === FAILED ? { msg: "kit.msg.failed" } : {}),
  };
}
const FAILED = "Couldn't do that";

/** A text the clipboard took: "Path copied", the text under it, cut at 80 characters. */
export const copiedToast = (text: string, what: string): ToastNews => ({
  title: `${what} copied`,
  detail: text.length > 80 ? `${text.slice(0, 80)}…` : text,
  state: "done",
  msg: "kit.msg.copied",
});
