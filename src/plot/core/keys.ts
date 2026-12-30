// The keys every plot shares, while it has the focus: Z the box zoom tool (again: back to pan), C the two cursors,
// G the grid, A or Home back to all the data, Escape out of the zoom tool or a pinned point. The Scope's are the
// same letters, with F to freeze a live run (and follow it again) and T for its trigger.
import { commandKey } from "../../commands/keys.ts";

/** What a key does in a plot. */
export type PlotKey = "zoom" | "cursors" | "grid" | "home" | "escape" | "freeze" | "trigger";

/** The plot's action for a key press, or null when the key is not a plot's (or a field has it). */
export function plotKey(e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}): PlotKey | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  // a key typed in a field or in an editor's text is the text's; a plot an editor holds beside its text
  // (contenteditable="false", a note's cell output) keeps its keys
  const el = e.target as HTMLElement | null;
  if (el?.isContentEditable || el?.closest?.("input, textarea, select")) return null;
  if (e.key === "Home") return "home";
  if (e.key === "Escape") return "escape";
  const k = e.key.toLowerCase();
  const keys: Record<string, PlotKey> = { z: "zoom", c: "cursors", g: "grid", a: "home", f: "freeze", t: "trigger" };
  return keys[k] ?? null;
}

/** Copy picture (Ctrl Shift C, shortcuts.toml): the plot's picture to the clipboard. */
export const isCopyPicture = (e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}) => commandKey(e) && !!e.shiftKey && !e.altKey && e.key.toLowerCase() === "c";
