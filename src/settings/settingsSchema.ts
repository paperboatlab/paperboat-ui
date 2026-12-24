// Every Paperboat setting, declared once (paperboat-ui#124): $PAPERBOAT_HOME/settings.json holds them for every app
// and the Launcher, keyed as here ("theme", "malachite.noteSize"), and the Settings pane draws its rows from this
// list. A new setting is one entry below; no app changes. Plain data, so the base (Settings.tsx, the docs export) and
// the areas (the editor's pane, workspace/settings.ts, which reads and writes the file) all take it from here.
import { FONTS, FONT_SIZES, KEYMAP_CHOICES, LINE_HEIGHTS, TAB_SIZES, px } from "./editorChoices.ts";
import { SCALES, type Scale } from "../theme/scale.ts";
import { describe } from "../commands/keys.ts";
import type { Theme } from "../theme/theme.tsx";
import type { OpenArtKind } from "./OpenArt.tsx";
import { READER_MARGINS } from "../reader/readerModel.ts";

/** What the morph setting says: switch this window ("morph") or open the app in a new one (today's way). */
export type OpenMode = "morph" | "window";
export const OPEN_MODES: readonly OpenMode[] = ["morph", "window"];
export const isOpenMode = (v: unknown): v is OpenMode => OPEN_MODES.includes(v as OpenMode);

/** What a click on another app's file does: show it here first, or go straight to its app. `settings.json`
 *  `otherFiles`; `open` says where that app opens. */
export type ClickMode = "preview" | "app";
export const CLICK_MODES: readonly ClickMode[] = ["preview", "app"];

/** How long (minutes) the app a window morphed away from keeps running, so switching back is quick; 0 stops it
 *  at once. `settings.json` `keepMinutes`, read here alone (the Launcher's main process too, without React). */
export const KEEP_MINUTES = 10;
/** At most a day: a timer of more than 2^31 ms (about 24.8 days) fires at once. */
export const KEEP_MINUTES_MAX = 24 * 60;
export const isKeepMinutes = (k: unknown): k is number => typeof k === "number" && Number.isFinite(k) && k >= 0;

export type Value = string | number | boolean | Record<string, unknown>;
export type SettingSpec = {
  key: string;
  default: Value;
  /** It takes one of these… */
  values?: readonly Value[];
  /** …or a number in this range (a boolean default takes true or false). */
  range?: readonly [number, number];
  /** Settings' page it shows on: "general" (every app and the Launcher) or an app's own (its manifest name). */
  page: string;
  label: string;
  hint?: string;
  /** Words for `values` (Segmented), in their order. */
  labels?: readonly string[];
  /** The heading it sits under on its page; rows with the same one share it. */
  section: string;
  /** "theme": the theme's miniature windows, not a row. */
  view?: "theme" | "cards";
  /** `view: "cards"`: each value's picture (OpenArt.tsx), and what the row says while it is the chosen one. */
  art?: readonly OpenArtKind[];
  hints?: readonly string[];
  /** When a change takes effect, for the docs: at once (every app follows the file live), the next run, or after a
   *  restart. Left out: not said. */
  applies?: "now" | "next run" | "restart";
  /** Where this setting was kept before (this page's localStorage keys): moved into the file once. */
  legacy?: readonly string[];
  /** How Ctrl K finds it (settingItems.ts): one sentence of at most 80 letters, 4 to 8 other words, and its name there
   *  when `label` says little away from its page ("Keys"). Left out: no row, as it has no control of its own. */
  search?: { label?: string; description: string; alias: readonly string[] };
};

export const SETTINGS = [
  {
    key: "theme",
    applies: "now",
    default: "system",
    values: ["light", "dark", "system"] satisfies readonly Theme[],
    page: "general",
    section: "Theme",
    view: "theme",
    label: "Theme",
    hint: "Applies to every Paperboat app",
    legacy: ["paperboat.theme", "articula.theme"],
    search: {
      description: "Light, dark, or as the computer is set. For every Paperboat app.",
      alias: ["dark mode", "light mode", "night mode", "colors", "appearance"],
    },
  },
  {
    key: "scale",
    applies: "now",
    default: 1,
    values: SCALES,
    page: "general",
    section: "Size",
    label: "Interface scale",
    hint: "Applies to every Paperboat app",
    labels: ["Compact 75 %", "Default 100 %", "Large 125 %"],
    legacy: ["paperboat.scale", "articula.scale"],
    search: {
      description: "Makes the whole window smaller or larger, in every Paperboat app.",
      alias: ["zoom", "text size", "font size", "larger text", "magnify"],
    },
  },
  // the three rows in the order things happen: the click, where the other app opens, how long the first one stays
  {
    key: "otherFiles",
    applies: "now",
    default: "preview",
    values: CLICK_MODES,
    page: "general",
    section: "Other apps",
    view: "cards",
    label: "When you click another app's file",
    labels: ["Preview first", "Straight to the app"],
    art: ["preview", "straight"],
    hints: [
      "The file shows in the app you are in first, with Open in its app above it. Some apps allow edits in text previews; others show read-only previews.",
      "The app the file belongs to opens at once",
    ],
    hint: "Preview first: the file shows in the app you are in, with Open in its app above it. Some apps allow edits in text previews; others show read-only previews. Straight to the app: a click opens it there.",
    search: {
      description: "Shows another app's file here first, or opens its app at once.",
      alias: ["preview", "open files", "click a file", "double click", "other app"],
    },
  },
  {
    key: "open",
    applies: "now",
    default: "morph",
    values: OPEN_MODES,
    page: "general",
    section: "Other apps",
    view: "cards",
    label: "Where the other app opens",
    labels: ["In this window", "In a new window"],
    art: ["morph", "window"],
    hints: [
      "This window turns into the other app. The dock or taskbar keeps the icon of the app it was opened as",
      "The other app gets its own window; this one stays as it is",
    ],
    hint: "In this window: it turns into the other app. The dock or taskbar keeps the icon of the app the window was opened as; the title and the window's icon follow. Applies to every Paperboat app",
    search: {
      description: "Another app opens in this window, or in a window of its own.",
      alias: ["new window", "same window", "morph", "switch app", "open in"],
    },
  },
  {
    key: "keepMinutes",
    applies: "now",
    default: KEEP_MINUTES,
    range: [0, KEEP_MINUTES_MAX],
    page: "general",
    section: "Other apps",
    label: "Keep the previous app running",
    hint: "Minutes the app a window showed before keeps running, so switching back is quick. 0 stops it at once; a day at most",
    search: {
      description: "How many minutes an app you left keeps running, to switch back fast.",
      alias: ["close apps", "background apps", "memory", "stop apps", "timeout"],
    },
  },
  // the editor's (every app with an editor): drawn by the kit's EditorSettingsPane, read by editorOf
  {
    key: "editor.theme",
    applies: "now",
    default: "fleet",
    page: "editor",
    section: "Look",
    label: "Theme",
    search: {
      label: "Editor theme",
      description: "The colors of code in the editor.",
      alias: ["code colors", "syntax colors", "highlighting", "color scheme"],
    },
  },
  {
    key: "editor.font",
    applies: "now",
    default: "mono",
    values: FONTS.map((f) => f.value),
    labels: FONTS.map((f) => f.label),
    page: "editor",
    section: "Look",
    label: "Font",
    search: {
      label: "Editor font",
      description: "The letters that code is written in.",
      alias: ["typeface", "code font", "monospace", "letters"],
    },
  },
  // the sizes Settings offers are the ones the file takes (editorChoices.ts)
  {
    key: "editor.fontSize",
    applies: "now",
    default: 12.5,
    values: FONT_SIZES,
    labels: FONT_SIZES.map(px),
    page: "editor",
    section: "Look",
    label: "Size",
    search: {
      label: "Editor text size",
      description: "How large the code is.",
      alias: ["font size", "larger text", "letters", "zoom code"],
    },
  },
  {
    key: "editor.lineHeight",
    applies: "now",
    default: 20,
    values: LINE_HEIGHTS,
    labels: LINE_HEIGHTS.map(px),
    page: "editor",
    section: "Look",
    label: "Line height",
    search: {
      label: "Editor line height",
      description: "The room between two lines of code.",
      alias: ["line spacing", "row height", "denser", "looser"],
    },
  },
  {
    key: "editor.keymap",
    applies: "now",
    default: "standard",
    values: KEYMAP_CHOICES.map((k) => k.value),
    labels: KEYMAP_CHOICES.map((k) => k.label),
    page: "editor",
    section: "Typing",
    label: "Keys",
    hint: "Vim and Helix show their mode and the : line under the code; :w saves",
    search: {
      label: "Editor keys",
      description: "The usual keys, or those of Vim or Helix.",
      alias: ["vim", "helix", "vi", "keybindings", "modal editing", "keymap"],
    },
  },
  {
    key: "editor.tabSize",
    applies: "now",
    default: 4,
    values: TAB_SIZES,
    page: "editor",
    section: "Typing",
    label: "Tab size",
    search: {
      label: "Editor tab size",
      description: "How many spaces a tab is wide.",
      alias: ["indentation", "indent", "spaces", "tab width"],
    },
  },
  {
    key: "editor.wrap",
    applies: "now",
    default: false,
    page: "editor",
    section: "Typing",
    label: "Wrap lines",
    search: {
      description: "A long line goes on in the next one, not past the edge.",
      alias: ["word wrap", "line break", "long lines", "soft wrap"],
    },
  },
  {
    key: "editor.autocomplete",
    applies: "now",
    default: true,
    page: "editor",
    section: "Typing",
    label: "Autocomplete",
    search: {
      description: "The editor offers names while you type.",
      alias: ["completion", "suggestions", "intellisense", "complete words"],
    },
  },
  {
    key: "editor.brackets",
    applies: "now",
    default: true,
    page: "editor",
    section: "Typing",
    label: "Close brackets",
    search: {
      description: "The editor writes the closing bracket or quote for you.",
      alias: ["auto close", "parentheses", "quotes", "braces"],
    },
  },
  {
    key: "editor.lint",
    applies: "now",
    default: true,
    page: "editor",
    section: "Typing",
    label: "Lint",
    search: {
      description: "Marks mistakes in the code while you type.",
      alias: ["errors", "warnings", "check code", "underline"],
    },
  },
  {
    key: "editor.previewTabs",
    applies: "now",
    default: true,
    page: "editor",
    section: "Tabs",
    label: "Preview tabs",
    hint: "A file you open to look at shows in one italic tab, and the next one takes its place; an edit or a double click keeps it",
    search: {
      description: "A file you only look at takes the tab of the one before.",
      alias: ["italic tab", "single click", "tabs", "keep tab"],
    },
  },
  // the user's own editor themes, by name: a base and the colours it changes (ThemeSpec)
  { key: "editor.themes", applies: "now", default: {}, page: "editor", section: "Look", label: "Your themes" },
  {
    key: "malachite.noteSize",
    applies: "now",
    default: 1,
    values: [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6],
    page: "malachite",
    section: "Note text",
    label: "Note text size",
    hint: `${describe("Ctrl =")} and ${describe("Ctrl -")} in a note, or the size in its foot`,
    labels: ["80 %", "90 %", "100 %", "110 %", "125 %", "140 %", "160 %"],
    legacy: ["malachite.noteSize"],
    search: { description: "How large the text of a note is.", alias: ["font size", "larger text", "letters", "zoom"] },
  },
  {
    key: "malachite.files",
    applies: "now",
    default: "important",
    values: ["important", "all"],
    page: "malachite",
    section: "Files",
    label: "Files shows",
    hint: "Important: the hub's notes and what they use; All: every file, the hub's own .paperboat included (All files in the Files head's ⋯)",
    labels: ["Important", "All"],
    legacy: ["malachite.files"],
    search: {
      description: "The hub's notes and what they use, or every file.",
      alias: ["all files", "hidden files", "show hidden", "important files"],
    },
  },
  {
    key: "malachite.files.order",
    applies: "now",
    default: "contents",
    values: ["contents", "name"],
    page: "malachite",
    section: "Files",
    label: "Files order",
    hint: "Contents: as index.md's toctree lists the notes (by name in a hub without one); By name: folders, then files",
    labels: ["Contents order", "By name"],
    search: {
      description: "Files as the contents list the notes, or by name.",
      alias: ["sort files", "alphabetical", "by name", "table of contents"],
    },
  },
  // the note column's margin (paperboat-ui#348): the same presets the reader draws (READER_MARGINS), so the two
  // places show the same Segmented control and the same words
  {
    key: "malachite.margin",
    applies: "now",
    default: "normal",
    values: READER_MARGINS.map((m) => m.value),
    labels: READER_MARGINS.map((m) => m.label),
    page: "malachite",
    section: "Note text",
    label: "Margin",
    hint: "Zen: a narrow, calm column; Normal: today's column; Fill: the column takes the pane",
    search: {
      label: "Note margin",
      description: "How wide a note's text runs.",
      alias: ["note width", "column width", "zen", "fill", "narrow"],
    },
  },
  {
    key: "simplicial.minimap",
    applies: "now",
    default: true,
    page: "simplicial",
    section: "Canvas",
    label: "Minimap",
    hint: "The small map of the whole flow, at the Flow's corner",
    legacy: ["simplicial.minimap"],
    search: {
      description: "A small map of the whole flow in its corner.",
      alias: ["overview", "small map", "navigator", "bird's eye"],
    },
  },
  {
    key: "launcher.updates",
    default: "off",
    values: ["off", "ask"],
    page: "launcher",
    section: "Updates",
    label: "Automatic updates",
    hint: "Check and ask: looks for a newer release at start and every six hours, and asks before it installs. Nothing installs on its own. Off: still looks for a newer version, only to show it on the version button, and downloads nothing",
    labels: ["Off", "Check and ask"],
    legacy: ["paperboat.launcher.updates"],
    search: {
      description: "Looks for a newer Paperboat, and asks before it installs it.",
      alias: ["update", "upgrade", "new version", "check for updates"],
    },
  },
] as const satisfies readonly SettingSpec[];

/** `settings.json` as read: every setting in SETTINGS, its default where the file has none (or one it doesn't take). */
/** `rev`: the file's change count (`paperboat settings set` adds one), so of two copies the newer is known. */
export type SharedSettings = {
  version: 1;
  rev: number;
  theme: Theme;
  scale: Scale;
  open: OpenMode;
  otherFiles: ClickMode;
  keepMinutes: number;
} & Record<string, Value>;
