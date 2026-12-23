// A command list: everything the user can do, once. The menu bar, the command
// search and the registry's own shortcuts all read the same list, so a label, a shortcut and
// whether it is enabled can't drift between them. Pure functions and types; the app draws them.

import { useEffect, useRef } from "react";
import { commandsHeld } from "../menus/holdKeys.ts";
import { dialogOpen, searchOpen } from "../dialogs/modal.ts";
import { usePanelShown } from "../layout/panelShown.ts";
import type { IconName } from "../icons/iconSet.ts";
import type { MenuEntry } from "../menus/Menu.tsx";
import { ctrlHeld, onMac, type Chord } from "./keys.ts";

/** A menu: an app names its own (`{ id: "file", label: "File" }`), in the order they appear. */
export type Menu = { id: string; label: string };

export {
  ariaShortcut,
  commandKey,
  ctrlHeld,
  describe,
  MAC_CONTROL_KEYS,
  macKeys,
  onMac,
  type Chord,
} from "./keys.ts";

export type Command = {
  id: string;
  label: string;
  /** The menu it sits in (an app's own `Menu.id`). */
  menu: string;
  /** Commands of one group sit together; the next group is set off by a rule. */
  group: string;
  /** Shown beside the label, written the registry's way ("Ctrl Shift O"); the kit shows it through `describe`, so a Mac
   *  reads "⌘ Shift O". Only a `chord` makes the registry handle the key; the rest are
   *  handled where the thing lives (undo, copy and paste on the canvas) and shown here. */
  shortcut?: string;
  chord?: Chord;
  /** A function is read when the menu opens, so it can look at what changed since the last render. */
  enabled?: boolean | (() => boolean);
  /** Why it is unavailable: the item says so (title) instead of hiding. */
  why?: string;
  /** Chosen (a page, a mode, a toggle). */
  checked?: boolean;
  /** Other words people search for it by ("preferences" for Settings…): 4 to 8, each up to 24 letters. */
  alias?: readonly string[];
  /** What it does, in one sentence of at most 80 letters. */
  description?: string;
  /** What has to be picked for it ("block", "face", "file.mo"). */
  on?: readonly string[];
  /** The id of the command that must run before this one can (`why` says why). */
  first?: string;
  /** Small text at the right, such as a count. */
  meta?: string;
  /** Left out of the command search (the command that opens it). */
  quiet?: boolean;
  /** Drawn before the label (only where the registry gives the meaning: Connect to a hub's glyph, Settings' gear). */
  icon?: IconName;
  /** A submenu (Open recent): the item opens it instead of running. One level at most. */
  sub?: MenuEntry[];
  /** "kit": the kit makes it the same in every app (fileMenu, Ctrl K, Focus mode); the docs export says so. */
  from?: "kit";
  /** Where its keys work (docs/export.md): anywhere in the window (the default), or only while the focus is there. */
  where?: KeyScope;
  /** When it can run, in plain words ("a .jl script is open"), for the docs. */
  when?: string;
  /** What its key does, in words, where the key does more than the command (F1: the page of the panel or dialog with
   *  the focus): Settings › Shortcuts shows it under the label and keys.json exports it as `does`. */
  keyDoes?: string;
  run: () => void;
};

/** Where a key works: the whole window, or only while the focus is in one place. */
export type KeyScope = "window" | "editor" | "files" | "console" | "canvas" | "debug" | "dialog";

/** One example, as `paperboat example list --app <app> --json` gives it (paperboat#72). A package's (paperboat#296)
 *  has its `package` and `version`; `source` is "package", "local" (added loose), "examples" (paperboat-examples) or
 *  "index": one of a package you don't have, from `example search --index --json`, with no path, its `index` and the
 *  `install` command. */
export type Example = {
  id: string;
  app: string;
  kind: string;
  name: string;
  description: string;
  path: string | null;
  root?: string | null;
  source?: string;
  package?: string | null;
  version?: string | null;
  index?: string;
  install?: string;
};

/** Ctrl+K's **Open example: <name>**, one per example of the app (paperboat#72). They sit in no menu of the bar,
 *  so only the command search lists them; `open` runs `paperboat example open <id>` (through the app's server).
 *  A package's has the package as its `meta` (the P8 mockup). One of a package you don't have (`example search
 *  --index`) is in the group "examples-to-install", after the rest, its `meta` what Enter installs; Enter runs `offer`
 *  (ExampleOffer), and without `offer` it is left out. One whose id is installed too is left out. */
export function exampleCommands(
  examples: Example[],
  open: (id: string) => void,
  offer?: (e: Example) => void,
): Command[] {
  const have = new Set(examples.filter((e) => !toInstall(e)).map((e) => e.id));
  const row = (e: Example, to: boolean): Command => ({
    from: "kit",
    id: `example:${e.id}`,
    label: `Open example: ${e.name}`,
    menu: "examples",
    group: to ? EXAMPLES_TO_INSTALL : "examples",
    meta: exampleDetail(e),
    ...(e.description ? { description: e.description } : {}),
    run: () => (to ? offer?.(e) : open(e.id)),
  });
  return [
    ...examples.filter((e) => !toInstall(e)).map((e) => row(e, false)),
    ...(offer ? examples.filter((e) => toInstall(e) && !have.has(e.id)).map((e) => row(e, true)) : []),
  ];
}

/** The group of the examples of packages you don't have; its heading is EXAMPLES_TO_INSTALL_LABEL. */
export const EXAMPLES_TO_INSTALL = "examples-to-install";
export const EXAMPLES_TO_INSTALL_LABEL = "Examples in packages to install";

/** Whether it is a package's you don't have: opening it installs that package first. */
export const toInstall = (e: Pick<Example, "source" | "package">) => e.source === "index" && !!e.package;

/** The words after its name: its package, "local", or what Enter installs ("installs optimization 0.2.0"). */
export function exampleDetail(e: Pick<Example, "source" | "package" | "version">): string | undefined {
  if (toInstall(e)) return `installs ${e.package}${e.version ? ` ${e.version}` : ""}`;
  if (e.package) return e.package;
  return e.source === "local" ? "local" : undefined;
}

/** The selected row's line over the keys (Search's `footer`): what Enter does with one you don't have. */
export const exampleLine = (e: Pick<Example, "source" | "package">) =>
  toInstall(e) ? `Installs the package ${e.package}, then opens the example` : undefined;

/** The banner's package words ("optimization 0.2.0"), none for an example that came with no package. */
export const examplePackage = (e: Pick<Example, "package" | "version">) =>
  e.package ? `${e.package}${e.version ? ` ${e.version}` : ""}` : undefined;

/** One thing a package adds, for ExampleOffer: its kind's words ("Simplicial toolkit", "Julia package", "Examples") and
 *  its name or a count ("optimization", "JulixOptim", "4"). */
export type OfferedAddon = { what: string; name: string };

const ADDS = new Set(["install", "adopt", "share", "pending"]);

/** What a package adds, from its install's dry run (`package install <name> --dry-run --json`): each add-on that would
 *  install, be adopted or shared, or wait for its kind, by its kind's label (the handler's, else the kind); examples
 *  counted in one line. */
export function offeredAddons(plan: unknown): OfferedAddon[] {
  const list = plan && typeof plan === "object" ? (plan as { addons?: unknown }).addons : undefined;
  if (!Array.isArray(list)) return [];
  const out: OfferedAddon[] = [];
  let examples = 0;
  for (const a of list) {
    if (!a || typeof a !== "object") continue;
    const { kind, name, state, handler } = a as {
      kind?: unknown;
      name?: unknown;
      state?: unknown;
      handler?: { label?: unknown };
    };
    if (typeof kind !== "string" || typeof name !== "string") continue;
    if (typeof state === "string" && !ADDS.has(state)) continue; // skipped or unsupported: it wouldn't come
    if (kind === "example") {
      examples++;
      continue;
    }
    out.push({ what: typeof handler?.label === "string" && handler.label ? handler.label : kind, name });
  }
  if (examples) out.push({ what: "Examples", name: String(examples) });
  return out;
}

/** The offer a failed `paperboat example open <id> --json` carries when the example is a package's you don't have
 *  (its `install`: package, version, command), or none. */
export function installOffer(extra: unknown): { package: string; version: string; command: string } | undefined {
  const i = extra && typeof extra === "object" ? (extra as { install?: unknown }).install : undefined;
  if (!i || typeof i !== "object") return undefined;
  const { package: pkg, version, command } = i as Record<string, unknown>;
  return typeof pkg === "string" && typeof command === "string"
    ? { package: pkg, version: typeof version === "string" ? version : "", command }
    : undefined;
}

export const isEnabled = (c: Command): boolean => (typeof c.enabled === "function" ? c.enabled() : (c.enabled ?? true));

/** The key the command search opens with. One place to change it. */
export const SEARCH_CHORD: Chord = { key: "k", ctrl: true };

/** View › Search… (Ctrl K) for the app's registry: quiet, as Ctrl K doesn't list itself. Its `shortcut`, as every
 *  command's, is written the registry's way and shown through `describe`. */
export const searchCommand = (toggle: () => void, menu = "view", group = "search"): Command => ({
  from: "kit",
  id: "view.search",
  label: "Search…",
  menu,
  group,
  shortcut: "Ctrl K",
  chord: SEARCH_CHORD,
  quiet: true,
  run: toggle,
});

type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"> & { code?: string };

/** The letter or digit a key is by its place (`KeyA` → "a", `Digit1` → "1"); null for any other key. */
export const keyAt = (code = ""): string | null =>
  /^(?:Key([A-Z])|Digit([0-9]))$/.exec(code)?.slice(1).find(Boolean)?.toLowerCase() ?? null;
/** The letter or digit a key types, lower-case: its own when it is one (QWERTY, AZERTY: the key labelled A), else, with
 *  Alt, the one at its place (a Mac's Option A types "å"; AZERTY's 1 key types "&"). */
export const keyOf = (e: { key: string; code?: string }, alt: boolean): string =>
  /^[a-z0-9]$/i.test(e.key) ? e.key.toLowerCase() : (alt && keyAt(e.code)) || e.key.toLowerCase();

/** Keys that are a place on the keyboard before they are a letter: `KeyboardEvent.code` of the key a chord names. A dead
 *  key (U.S. International's backtick, Linux's compose) reports its `key` as "Dead" or the accent, never "`". */
const KEY_PLACE: Readonly<Record<string, string>> = { "`": "Backquote" };
/** Whether the event is the key `key` by its character, or by its place when it has one (`KEY_PLACE`). */
const isKey = (e: { key: string; code?: string }, key: string, alt: boolean) =>
  keyOf(e, alt) === key || (!!e.code && KEY_PLACE[key] === e.code);

/** Whether a key is the chord: its `ctrl` is the command key (`commandKey`: ⌘ on a Mac, where Control is the text
 *  fields' own; Control for a key in MAC_CONTROL_KEYS, `ctrlHeld`), and a chord without it takes neither Ctrl nor ⌘. */
export function chordMatches(c: Chord, e: KeyLike, mac = onMac()): boolean {
  return (
    isKey(e, c.key, !!c.alt) &&
    (c.ctrl ? ctrlHeld(c.key, e, mac) : !e.ctrlKey && !e.metaKey) &&
    e.altKey === !!c.alt &&
    e.shiftKey === !!c.shift
  );
}

/** The command a single stroke runs (not the first of a sequence). */
const stroke = (commands: Command[], e: KeyLike) =>
  commands.find((c) => c.chord && !c.chord.then && chordMatches(c.chord, e));

/**
 * What a key does. `first` is the stroke still waiting for its second (Ctrl K of Ctrl K Ctrl O).
 * `run`: this key's command (a sequence's second stroke, or its own); `before`: the waiting stroke's own
 * command, run first when this key doesn't finish a sequence (Ctrl K then anything else: the search);
 * `wait`: this key starts a sequence, so it waits for the next one.
 */
export function keyAction(
  commands: Command[],
  e: KeyLike,
  first?: KeyLike,
): { run?: Command; before?: Command; wait: boolean } {
  let before: Command | undefined;
  if (first) {
    const seq = commands.find((c) => c.chord?.then && chordMatches(c.chord, first) && chordMatches(c.chord.then, e));
    if (seq) return { run: seq, wait: false };
    before = stroke(commands, first);
  }
  if (commands.some((c) => c.chord?.then && chordMatches(c.chord, e))) return { before, wait: true };
  return { run: stroke(commands, e), before, wait: false };
}

/** How long a sequence's first stroke waits for its second before it runs its own command. */
export const SEQUENCE_MS = 1000;

/** The commands by menu, in the menus' order, with their titles. A menu with no commands is left out. */
export function byMenu(commands: Command[], menus: Menu[]): (Menu & { items: Command[] })[] {
  return menus.map((m) => ({ ...m, items: commands.filter((c) => c.menu === m.id) })).filter((m) => m.items.length > 0);
}

/**
 * The commands that match what was typed: every word appears in the label or the menu's name,
 * best first (a label that starts with the word, then one with a word that does, then the rest),
 * in menu order within a rank. Nothing typed: all of them.
 */
export function rank(query: string, commands: Command[], menus: Menu[] = []): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const menuName = new Map(menus.map((m) => [m.id, m.label.toLowerCase()]));
  const order = new Map(commands.map((c, i) => [c.id, i]));
  const scored: { c: Command; score: number }[] = [];
  for (const c of commands) {
    const label = c.label.toLowerCase();
    const text = `${label} ${menuName.get(c.menu) ?? c.menu}`;
    if (!words.every((w) => text.includes(w))) continue;
    let score = 0;
    for (const w of words) {
      if (label.startsWith(w)) score += 0;
      else if (label.split(/[\s…]+/).some((p) => p.startsWith(w))) score += 1;
      else if (label.includes(w)) score += 2;
      else score += 3; // only the menu's name matched
    }
    scored.push({ c, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || (order.get(a.c.id) ?? 0) - (order.get(b.c.id) ?? 0))
    .map((s) => s.c);
}

/** True while the key is for a field (typing), which keeps its own keys: a kit Select's well too, as a native select. */
export function typing(target: EventTarget | null): boolean {
  const t = target as HTMLElement | null;
  return (
    !!t &&
    (t.tagName === "INPUT" ||
      t.tagName === "TEXTAREA" ||
      t.tagName === "SELECT" ||
      t.isContentEditable ||
      !!t.closest?.(".select-wrap"))
  );
}

/** True inside the menus and the command search, which use the keys for themselves (arrows, Enter, Space). */
export function ownKeys(target: EventTarget | null): boolean {
  return !!(target as HTMLElement | null)?.closest?.("[data-own-keys]");
}

/** An Alt key (no Ctrl) a code editor already took for itself: Helix's selection keys (and CodeMirror's own, Alt
 *  Delete) stay the editor's while the focus is in it (shortcuts.toml), and a command with the same key is in Ctrl K. */
export const editorTook = (e: Pick<KeyboardEvent, "defaultPrevented" | "altKey" | "ctrlKey" | "metaKey" | "target">) =>
  e.defaultPrevented && e.altKey && !e.ctrlKey && !e.metaKey && !!(e.target as Element | null)?.closest?.(".cm-editor");

/**
 * The registry's own shortcuts: every command with a `chord` that is enabled. They work even
 * while typing in a field (a chord with Ctrl or Alt isn't text) and are then not a key for the page.
 * A sequence (Ctrl K Ctrl O) waits up to SEQUENCE_MS for its second stroke; when another key comes, or
 * none, the first stroke's own command runs (Ctrl K alone still opens the search, a moment later).
 * Ctrl N and Ctrl W never reach a browser tab's page; they work in a Paperboat window.
 */
export function useShortcuts(commands: Command[]) {
  const latest = useRef(commands);
  latest.current = commands;
  const shown = useRef(true); // false in a panel's content that is off: its keys are not the window's
  shown.current = usePanelShown();
  useEffect(() => {
    let first: KeyLike | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (c?: Command) => c && !commandsHeld() && isEnabled(c) && c.run(); // none while the window is held (ServerGone)
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || ["Control", "Meta", "Shift", "Alt"].includes(e.key)) return;
      if (!shown.current || editorTook(e)) return;
      if (dialogOpen()) {
        // a dialog is modal: the app's shortcuts wait (paperboat-ui#387). The search's own Ctrl K still closes it
        if (!searchOpen() || !chordMatches(SEARCH_CHORD, e)) return;
        const search = stroke(latest.current, e);
        if (!search) return;
        e.preventDefault();
        go(search);
        return;
      }
      clearTimeout(timer);
      const a = keyAction(latest.current, e, first);
      first = undefined;
      go(a.before);
      if (!a.run && !a.wait) return;
      e.preventDefault(); // not a key for the page, and not the browser's (Ctrl+K)
      if (a.wait) {
        const held = {
          key: e.key,
          code: e.code,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          altKey: e.altKey,
          shiftKey: e.shiftKey,
        };
        first = held;
        timer = setTimeout(() => {
          first = undefined;
          go(stroke(latest.current, held));
        }, SEQUENCE_MS);
      } else go(a.run);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}

/** What `paperboat example open` put in the page's URL: `?example=<id>&name=<name>[&to=<folder>]`. */
export type OpenedExample = { id: string; name: string; to?: string };

/** The example this page opened, or null when it opened no example. */
export function exampleFromUrl(search: string): OpenedExample | null {
  const q = new URLSearchParams(search),
    id = q.get("example");
  if (!id) return null;
  const to = q.get("to");
  return { id, name: q.get("name") || id, ...(to ? { to } : {}) };
}
