// The hub's files and its other apps, from any app (paperboat-ui#129, mockup morph-back "Decided"): the well's name and
// Show files (Ctrl Shift E), and Switch app… (Alt A): this workspace's running apps (the Launcher's
// sessions, `paperboat session list --json`) and its recent files (the store every app shares). Pure: the app draws
// them with WorkspaceWell's `onFiles`, HubFiles and AppSwitcher.
import type { Chord, Command } from "../commands/commands.ts";
import { withKitWords } from "../commands/commandWords.ts";
import type { RecentEntry } from "./workspaceModel.ts";

/** One running app as `paperboat session list --json` gives it: `project`, the folder or hub it works in. */
export type AppSession = { id: string; app: string; url: string; project?: string; started?: number };

/** What Switch app… lists: a running app of this workspace (and the file it had open last), or a recent file of it
 *  (`path` in the workspace; `app`, the one that opened it). */
export type SwitchItem =
  | { kind: "app"; app: string; url: string; file?: string }
  | { kind: "file"; path: string; app?: string };

/** Show files: the well's name, the hub tree. Ctrl Shift E is free in every app (agent-docs shortcuts.toml). */
export const FILES_CHORD: Chord = { key: "e", ctrl: true, shift: true };
/** Switch app…: Ctrl Tab is the browser's and the editors', so Alt A (agent-docs shortcuts.toml). */
export const SWITCH_CHORD: Chord = { key: "a", alt: true };

/** Show files and Switch app… for the app's registry (the menu bar, Ctrl K, Settings › Shortcuts), in `menu`. */
export const hubCommands = ({
  menu = "view",
  group = "hub",
  onFiles,
  onSwitch,
}: {
  menu?: string;
  group?: string;
  onFiles: () => void;
  onSwitch: () => void;
}): Command[] =>
  [
    {
      from: "kit" as const,
      id: "hub.files",
      label: "Show files",
      menu,
      group,
      shortcut: "Ctrl Shift E",
      chord: FILES_CHORD,
      run: onFiles,
    },
    {
      from: "kit" as const,
      id: "hub.switch",
      label: "Switch app…",
      menu,
      group,
      shortcut: "Alt A",
      chord: SWITCH_CHORD,
      run: onSwitch,
    },
  ].map(withKitWords);

const trim = (p: string) => p.replace(/[\\/]+$/, "");
/** `abs` as a path in the folder `root` ("a/b.md"), or null when it lies outside. */
export function inRoot(abs: string, root: string): string | null {
  const r = trim(root),
    a = abs.replace(/\\/g, "/"),
    rr = r.replace(/\\/g, "/");
  return rr && a.startsWith(`${rr}/`) ? a.slice(rr.length + 1) : null;
}

/**
 * Switch app…'s list: the other apps running on this workspace (`root`), newest first, one per app, each with the
 * file it opened last here; then the workspace's recent files, newest first (`max`), whoever opened them. `self` is
 * this app: it isn't a place to switch to.
 */
export function switchItems(
  sessions: readonly AppSession[],
  recent: readonly RecentEntry[],
  root: string,
  self: string,
  max = 8,
): SwitchItem[] {
  const files = recent.filter((e) => e.kind === "file" && inRoot(e.path, root) !== null).sort((a, b) => b.at - a.at);
  const seen = new Set<string>();
  const apps: SwitchItem[] = [...sessions]
    .filter((s) => s.app !== self && s.project && trim(s.project) === trim(root))
    .sort((a, b) => (b.started ?? 0) - (a.started ?? 0))
    .flatMap((s) => {
      if (seen.has(s.app)) return [];
      seen.add(s.app);
      const last = files.find((e) => e.app === s.app);
      return [
        { kind: "app" as const, app: s.app, url: s.url, ...(last ? { file: last.path.split(/[\\/]/).pop() } : {}) },
      ];
    });
  const paths = new Set<string>();
  const recentFiles: SwitchItem[] = files
    .flatMap((e) => {
      const path = inRoot(e.path, root)!;
      if (paths.has(path)) return [];
      paths.add(path);
      return [{ kind: "file" as const, path, ...(e.app ? { app: e.app } : {}) }];
    })
    .slice(0, max);
  return [...apps, ...recentFiles];
}
