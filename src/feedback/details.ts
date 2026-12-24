// All of what a command said, behind a toast's Details key (paperboat-ui#641): the toast has room for its first line. The
// window's Toasts opens it in a dialog, over the one that is open, and from the bell too, when the part of the page that
// told is long gone.
import type { NoteAction } from "./toastModel.ts";

export type Details = { title: string; text: string };

const opens: ((d: Details) => void)[] = [];

/** A toast's Details key: `text` whole, under `title`. None when it is one line, which the toast says already. */
export const detailsAction = (title: string, text: string): NoteAction[] =>
  text.trim().includes("\n") ? [{ label: "Details", run: () => opens.at(-1)?.({ title, text: text.trim() }) }] : [];

/** What a toast says of `text` beside its Details key: the first line, without the colon before the rest. */
export const firstLine = (text: string) => text.trim().split("\n")[0].trim().replace(/\s*:$/, "");

/** Takes what a Details key opens, in the last window's Toasts mounted; returns the stop. */
export function onDetails(open: (d: Details) => void) {
  opens.push(open);
  return () => {
    const i = opens.lastIndexOf(open);
    if (i >= 0) opens.splice(i, 1);
  };
}
