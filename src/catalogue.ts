// A message catalogue: every toast, notice and error an app shows, once, with what it means and what to do. The app
// shows its words from here (so the text lives in one place) and the docs' Messages page is made from it
// (docs/export.md, `messages.json`). Pure data and functions: an app's server can use the same shape.
import { helpUrl } from "./help.ts";
import type { ToastNews, ToastState } from "./toast.ts";

export type CatalogueLevel = "error" | "warning" | "info" | "done";

/** One message. `title` and `detail` are the words as shown, `{name}` where a value goes (`params` says what). */
export type MessageSpec = {
  /** Its help id: `<app>.msg.<name>`. */
  id: string;
  level: CatalogueLevel;
  /** `page`: the page shows it (a toast, a notice); `server`: the app's server sends it. */
  from: "page" | "server";
  title: string;
  detail?: string;
  params?: Record<string, string>;
  /** What it means, and what to do: plain sentences for the docs. */
  meaning: string;
  fix: string;
};

/** The words with each `{name}` filled in; a value not given is left as `{name}`, so a miss shows. */
export function fillMessage(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => (k in params ? String(params[k]) : all));
}

const STATE: Record<CatalogueLevel, ToastState | undefined> = { error: "failed", warning: "warning", info: undefined, done: "done" };

/** A catalogue message as a toast: its words filled in, its state by its level, and Learn more on its page in the
 *  app's docs (`docs`: the app and the version its docs are at, "next" for a build that isn't a release). */
export function messageToast(m: MessageSpec, params: Record<string, string | number> = {}, docs?: { app: string; version: string }): ToastNews {
  const state = STATE[m.level];
  return {
    title: fillMessage(m.title, params),
    ...(m.detail !== undefined ? { detail: fillMessage(m.detail, params) } : {}),
    ...(state ? { state } : {}),
    ...(docs ? { help: helpUrl(docs.app, docs.version, m.id) } : {}),
  };
}

/** The kit's own messages, shown the same in every app (failedToast, copiedToast). */
export const KIT_MESSAGES: MessageSpec[] = [
  { id: "kit.msg.failed", level: "error", from: "page", title: "Couldn't do that", detail: "{error}", params: { error: "why, in the words of what failed" },
    meaning: "Something you asked for didn't happen; the words under the title say why.",
    fix: "Read the reason: it usually names what to change (a name that is taken, a folder that is gone). Then try again." },
  { id: "kit.msg.copied", level: "done", from: "page", title: "{what} copied", detail: "{text}", params: { what: "what was copied (Path)", text: "the text, cut at 80 characters" },
    meaning: "The text is on the clipboard.", fix: "Nothing to do: paste it where you need it." },
];
