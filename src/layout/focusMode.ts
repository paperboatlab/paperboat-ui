// Focus mode (paperboat-ui#67; agent-docs shortcuts.toml and "Focus mode", the owner's choices 2026-12-07): one key,
// Ctrl Shift F (Cmd Shift F on a Mac; the owner's choice 2026-12-07, after Ctrl Shift Enter clashed with Malachite's
// Run all cells), collapses every collapsible panel of the app (its side and bottom
// panels: in Julix the Files, Figure, Workspace and Console), leaving the main panel; the rail and the bar stay as they
// are. The same key opens them again exactly as they were.
//
// It works on the panels' own collapse, the state their hide keys, Ctrl B, Ctrl Alt B and Ctrl J change: the app hands
// it which panels are collapsed (`hidden`) and how to set them (`onHidden`). Entering keeps the layout it found and
// collapses the rest; leaving puts that layout back. A collapse never touches a panel's size (the app keeps it while
// the panel is its slim bar), so the sizes come back with it. Esc never leaves it: Esc belongs to the editors and the
// dialogs.
import { useCallback, useEffect, useRef, useState } from "react";
import { chordMatches, type Chord, type Command } from "../commands/commands.ts";
import { withKitWords } from "../commands/commandWords.ts";
import { dialogOpen } from "../dialogs/modal.ts";
import { readStored, writeStored } from "../settings/storage.ts";

/** Ctrl Shift F (⌘ Shift F on a Mac). */
export const FOCUS_CHORD: Chord = { key: "f", ctrl: true, shift: true };
/** The key written the registry's way; menus and Settings › Shortcuts show it through `describe` (⌘ on a Mac). */
export const FOCUS_KEYS = "Ctrl Shift F";

/** The app's collapsible panels by id, true while collapsed (its slim bar, a bottom panel's head). */
export type PanelsHidden = Record<string, boolean>;

/** Whether a key is focus mode's: Ctrl (or ⌘) Shift F, not held down, not mid-composition (an IME's). */
export const isFocusKey = (
  e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & {
    repeat?: boolean;
    isComposing?: boolean;
  },
) => !e.repeat && !e.isComposing && chordMatches(FOCUS_CHORD, e);

/** Every panel collapsed. */
export const focusCollapse = (now: PanelsHidden): PanelsHidden =>
  Object.fromEntries(Object.keys(now).map((k) => [k, true]));

/** Whether focus mode still holds: a panel it collapsed (open in `before`) is still collapsed. Once each is opened
 *  again by hand, it is over. */
export const focusHeld = (before: PanelsHidden | null | undefined, now: PanelsHidden): boolean =>
  !!before && Object.keys(before).some((k) => before[k] === false && now[k] === true);

/** The layout back as it was before focus mode: each panel as it was then (a panel the app has gained since stays as it is). */
export const focusRestore = (before: PanelsHidden, now: PanelsHidden): PanelsHidden =>
  Object.fromEntries(Object.keys(now).map((k) => [k, typeof before[k] === "boolean" ? before[k] : now[k]]));

const isPanels = (v: unknown): v is PanelsHidden =>
  !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "boolean");

/**
 * Focus mode over the app's own panel state, and its key. The key is heard on the window ahead of everything (the
 * capture phase) and goes no further: an editor (CodeMirror, its Vim and Helix modes, Malachite's blocks, a canvas)
 * never sees it, so it can't swallow it or take it for its own. `remember` keeps the layout to come back to under that
 * key in localStorage (the app keeps its panels there too), so a reload in focus mode can still leave it, and so can
 * a morph away and back (Back reloads the page): every app gives one (QA of Morph mode, B5: Malachite gave none).
 */
export function useFocusMode({
  hidden,
  onHidden,
  remember,
}: {
  /** The collapsible panels, true while collapsed. */
  hidden: PanelsHidden;
  /** Collapse or open them all at once (the same state the panels' hide keys set). */
  onHidden: (next: PanelsHidden) => void;
  /** A localStorage key for the layout to come back to ("julix.focus"). */
  remember: string;
}) {
  const [before, setBefore] = useState<PanelsHidden | null>(() => readStored(remember, isPanels) ?? null);
  const on = focusHeld(before, hidden);
  // every panel it collapsed opened again by hand (or the app's layout came back otherwise): it is over
  useEffect(() => {
    if (before && !on) setBefore(null);
  }, [before, on]);
  useEffect(() => {
    writeStored(remember, before);
  }, [remember, before]);
  const latest = useRef({ hidden, onHidden, before, on });
  latest.current = { hidden, onHidden, before, on };
  const toggle = useCallback(() => {
    const l = latest.current;
    if (l.on && l.before) {
      setBefore(null);
      l.onHidden(focusRestore(l.before, l.hidden));
      return;
    }
    if (!Object.values(l.hidden).some((h) => !h)) return; // nothing open to collapse
    setBefore(l.hidden);
    l.onHidden(focusCollapse(l.hidden));
  }, []);
  const leave = useCallback(() => {
    if (latest.current.on) toggle();
  }, [toggle]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isFocusKey(e) || dialogOpen()) return; // the window behind a dialog stays as it is
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [toggle]);
  return { on, toggle, leave };
}

/**
 * View › Focus mode for the app's registry (the menu bar, Ctrl K, Settings › Shortcuts): checked while on. It shows the
 * key but has no `chord`: useFocusMode hears the key itself, ahead of the editors, so the registry must not run it twice.
 */
export const focusCommand = ({
  on,
  onToggle,
  menu = "view",
  group = "focus-mode",
}: {
  on: boolean;
  onToggle: () => void;
  menu?: string;
  group?: string;
}): Command =>
  withKitWords({
    from: "kit",
    id: "view.focus",
    label: "Focus mode",
    menu,
    group,
    shortcut: FOCUS_KEYS,
    checked: on,
    run: onToggle,
  });
