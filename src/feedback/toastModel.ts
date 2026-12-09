// The toast rules that are logic, not looks (Toasts.tsx draws them).

/** A duration token (`5s`, `5000ms`) in ms; `fallback` when it isn't set. */
export function ms(v: string, fallback: number) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? (/ms\s*$/.test(v) ? n : n * 1000) : fallback;
}

/** Whether a toast leaves on its own: working waits for its end; a failure, a warning or one that offers a key
 *  waits for the user. */
export const leaves = (state?: ToastState, actions?: readonly NoteAction[]) =>
  state !== "working" && state !== "failed" && state !== "warning" && !actions?.length;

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
