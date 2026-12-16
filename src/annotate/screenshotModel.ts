// Screenshot and annotate's pure half (Screenshot.tsx draws it): the kit's commands and their key (Alt S), what the
// capture dialog asks, the files Save writes into the open folder, and the scene file it writes beside them, in Shots'
// format (scene.ts) so `shots run` retakes the same screenshot headless (design hub: "Annotating inside the apps").
import type { Chord, Command } from "../commands/commands.ts";
import { describe as describeKeys } from "../commands/keys.ts";
import type { Anchor } from "./anchor.ts";
import { SHOTS_DIR } from "./shotRule.js";
import { parseScene, sceneToml, type App, type Mark, type Open, type Scene, type Step, type Theme } from "./scene.ts";

/** Alt S (Option S on a Mac: the kit reads Alt keys by their place), free in every app; in the editor with Helix
 *  keys, Helix keeps it (its own Alt S) and the command is in Ctrl K. */
export const SCREENSHOT_CHORD: Chord = { key: "s", alt: true };

/** The kit's three screenshot commands, in `menu` (View): Screenshot and annotate… (Alt S), the window straight to the
 *  clipboard, and Retake, greyed with its reason until there is a screenshot to retake. */
export function screenshotCommands({
  menu = "view",
  group = "screenshot",
  onAnnotate,
  onCopy,
  onRetake,
  canRetake = false,
}: {
  menu?: string;
  group?: string;
  onAnnotate: () => void;
  onCopy: () => void;
  onRetake: () => void;
  canRetake?: boolean;
}): Command[] {
  return [
    {
      from: "kit",
      id: "screenshot.annotate",
      label: "Screenshot and annotate…",
      menu,
      group,
      shortcut: "Alt S",
      chord: SCREENSHOT_CHORD,
      icon: "crop",
      run: onAnnotate,
    },
    {
      from: "kit",
      id: "screenshot.copy",
      label: "Screenshot the window to the clipboard",
      menu,
      group,
      icon: "copy",
      run: onCopy,
    },
    {
      from: "kit",
      id: "screenshot.retake",
      label: "Retake the last screenshot",
      menu,
      group,
      enabled: canRetake,
      why: `Take a screenshot first (${describeKeys("Alt S")})`,
      run: onRetake,
    },
  ];
}

/** What to capture: the whole window, one part of it (picked on the frozen capture), or a region dragged on it. */
export type ShotWhat = "window" | "panel" | "region";
/** The theme: light, dark or both. A theme the window isn't showing is taken by flipping it for a frame, then back. */
export type ShotThemes = "light" | "dark" | "both";
/** The size: the window's own, or the docs' 1440 × 900 (the window is resized for the capture, then back). */
export type ShotSize = "window" | "docs";

export type ShotOptions = { what: ShotWhat; themes: ShotThemes; size: ShotSize; leaveOut: boolean };
/** The first choices: the window as it is (its theme is the one showing, `showing`). */
export const shotDefaults = (showing: Theme): ShotOptions => ({
  what: "window",
  themes: showing,
  size: "window",
  leaveOut: true,
});

/** The docs' screenshot size, Shots' default: a scene with this size doesn't write it. */
export const DOCS_SIZE: [number, number] = [1440, 900];

/** The themes a capture takes, the one showing first (so the window flips once at most, and back). */
export const shotThemes = (o: Pick<ShotOptions, "themes">, showing: Theme): Theme[] =>
  o.themes === "both" ? [showing, showing === "light" ? "dark" : "light"] : [o.themes];

/** The image format Save writes. */
export type ShotFormat = "webp" | "png";

/** A screenshot's name, for its files: letters, digits, - _ . (Shots' rule for a scene's name). */
export const validName = (name: string) => /^[\w.-]+$/.test(name);

/** A name to start from: the app and the time, `julix-2026-12-09-1405`; `seconds` where the folder's files aren't
 *  known (`-140507`). */
export function defaultName(app: string, at = new Date(), seconds = false): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${app}-${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}${seconds ? p(at.getSeconds()) : ""}`;
}

// A name is taken when a file Save could write for it is there. `there` holds paths in lower case: a Mac's disk (and
// Windows') takes Shot and shot for one file.

/** `base`, or the first of `base-2`, `base-3`… that no screenshot in `there` has. */
export function freeName(base: string, there: ReadonlySet<string>): string {
  const taken = (name: string) =>
    (["webp", "png"] as const).some((format) =>
      shotFiles(name, ["light", "dark"], format).some((f) => there.has(f.toLowerCase())),
    );
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base}-${n}`;
  return name;
}

/** The files of `write` that would replace one in `there` this screenshot didn't write itself (`own`). */
export const replaced = (write: readonly string[], there: ReadonlySet<string>, own: ReadonlySet<string> = new Set()) =>
  write.filter((f) => there.has(f.toLowerCase()) && !own.has(f.toLowerCase()));

// Where Save writes, in the open folder (SHOTS_DIR), and what a server accepts from it: the rule as data, in plain
// JavaScript so a Node server shares it (`writeShots`, @paperboatlab/ui/app-server; paperboat-ui#277).
export { SHOT_MAX, SHOTS_DIR, isShotPath, shotKind, shotPathKind, type ShotKind } from "./shotRule.js";

/** The files Save writes, relative to the open folder: one image per theme, then the scene file when `scene`. */
export function shotFiles(name: string, themes: readonly Theme[], format: ShotFormat = "webp", scene = true): string[] {
  return [
    ...themes.map((t) => `${SHOTS_DIR}/${name}-${t}.${format}`),
    ...(scene ? [`${SHOTS_DIR}/${name}.scene.toml`] : []),
  ];
}

/** What the app knows to put in a scene: how Shots opens it, and the steps that set the window up (open the file). */
export type SceneSetup = { open?: Partial<Open>; steps?: Step[]; about?: string };

/**
 * The scene Save writes beside the images, checked as Shots checks it. It opens the app (`launch` = the app) on the
 * open folder (`..`: the scene sits in its screenshots/), does the app's steps, and has the marks. The size is left
 * out when it is the docs' 1440 × 900; the themes when both were taken.
 */
export function shotScene({
  app,
  name,
  size,
  themes,
  marks,
  setup = {},
}: {
  app: App;
  name: string;
  size: [number, number];
  themes: Theme[];
  marks: Mark[];
  setup?: SceneSetup;
}): Scene {
  const open: Open = { launch: app, folder: "..", ...setup.open };
  if (open.url) delete open.launch;
  return parseScene({
    version: 1,
    app,
    name,
    ...(setup.about && { about: setup.about }),
    size,
    themes: [...themes].sort((a, b) => (a === "light" ? -1 : b === "light" ? 1 : 0)),
    open,
    step: setup.steps ?? [],
    mark: marks,
  });
}

/** The scene file's text (Shots' writer: fixed key order, anchors inline). */
export const shotSceneToml = (s: Scene) =>
  `# Saved by Screenshot and annotate (Alt S). Shots reads it as it is.\n${sceneToml(s)}`;

/** An anchor's short name for the part under the pointer: the help id, the label, else the text. */
export const partName = (a: Anchor): string =>
  a.help ?? a.label ?? a.text ?? a.attr ?? a.css ?? (a.lines !== undefined ? `lines ${a.lines}` : "");
