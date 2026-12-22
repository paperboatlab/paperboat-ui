// The app's settings, kept in the user's settings file (shared by the apps
// and OM) through the app's ConfigStore: [ui] holds the app theme, [editor] the editor settings,
// [themes.<name>] the user's own editor themes. The file is read on mount and whenever the window regains focus, so a hand edit
// shows up on return; a change in the settings popover rewrites just the keys that changed.
// Without a store (no server) the settings live in localStorage, as they did before the file.
import { useCallback, useEffect, useRef, useState } from "react";
import { readStored, writeStored } from "../settings/storage.ts";
import { parseToml, patchToml, type TomlTable, type TomlValue } from "../settings/toml.ts";
import { DEFAULT_EDITOR_SETTINGS, type EditorSettings } from "./settings.ts";
import type { Theme } from "../theme/theme.tsx";
import { EDITOR_THEMES, type EditorPalette, type ThemeSpec } from "./themes/index.ts";

/** The config file as the app's server reaches it. `text` is null while there is no file yet. */
export type ConfigStore = {
  read(): Promise<{ path: string; text: string | null }>;
  write(text: string): Promise<void>;
};

/** Where the settings came from: the file's path (for the popover) and what went wrong reading or writing it. */
export type ConfigFile = { path: string; error?: string };

const KEYS: Record<string, keyof EditorSettings> = {
  theme: "theme",
  font: "font",
  font_size: "fontSize",
  line_height: "lineHeight",
  tab_size: "tabSize",
  wrap: "wrap",
  autocomplete: "autocomplete",
  brackets: "brackets",
  lint: "lint",
  keymap: "keymap",
  preview_tabs: "previewTabs",
};
/** The values a string setting may take; another falls back to the default. */
const CHOICES: Partial<Record<keyof EditorSettings, string[]>> = {
  font: ["mono", "system", "serif"],
  keymap: ["standard", "vim", "helix"],
};
// theme.tsx's THEMES, kept here so this file loads without JSX (the tests run it in Node)
const THEMES: readonly Theme[] = ["light", "dark", "system"];
const PALETTE_KEYS = Object.keys(EDITOR_THEMES[0].light!) as (keyof EditorPalette)[];
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** Settings as stored before the file, or by a file: unknown keys dropped, the old light/dark names mapped. */
function clean(raw: Record<string, unknown>, themes: unknown = raw.themes): EditorSettings {
  const out: EditorSettings = { ...DEFAULT_EDITOR_SETTINGS };
  for (const key of Object.values(KEYS)) {
    const v = raw[key];
    if (key === "themes" || typeof v !== typeof DEFAULT_EDITOR_SETTINGS[key]) continue;
    if (CHOICES[key] && !CHOICES[key].includes(v as string)) continue;
    (out as Record<string, unknown>)[key] = v;
  }
  // a retired built-in (ink, colour, paper, …) falls back to the default; a user theme of that name is kept
  if (!EDITOR_THEMES.some((t) => t.id === out.theme) && !(isObject(themes) && out.theme in themes))
    out.theme = DEFAULT_EDITOR_SETTINGS.theme;
  return out;
}

export type AppConfig = { editor: EditorSettings; theme?: Theme };

/** What a config file sets: the app theme, the editor settings and themes. Throws on a file outside the TOML subset. */
export function readConfig(text: string): AppConfig {
  const doc = parseToml(text);
  const editor = (typeof doc.editor === "object" ? doc.editor : {}) as TomlTable;
  const raw: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(editor)) if (KEYS[k]) raw[KEYS[k]] = v;
  const themes: Record<string, ThemeSpec> = {};
  for (const [name, t] of Object.entries(typeof doc.themes === "object" ? doc.themes : {})) {
    if (typeof t !== "object") continue;
    const spec: ThemeSpec = {};
    if (typeof t.base === "string") spec.base = t.base;
    if (typeof t.dark === "boolean") spec.dark = t.dark;
    for (const k of PALETTE_KEYS)
      if (k !== "dark" && typeof t[snake(k)] === "string") (spec as Record<string, unknown>)[k] = t[snake(k)];
    themes[name] = spec;
  }
  const settings = clean(raw, themes);
  if (Object.keys(themes).length) settings.themes = themes;
  const ui = (typeof doc.ui === "object" ? doc.ui : {}) as TomlTable;
  const theme = THEMES.find((t) => t === ui.theme);
  return { editor: settings, theme };
}

const tomlOf = (s: EditorSettings): Record<string, TomlValue> =>
  Object.fromEntries(Object.entries(KEYS).map(([k, key]) => [k, s[key] as TomlValue]));

/** The file a first run writes: the current settings, every key commented, and a sample theme. */
export function configTemplate(s: EditorSettings, theme: Theme = "system"): string {
  const t = tomlOf(s);
  return `# Paperboat settings, read by every Paperboat app.
# Edit freely: the apps read this file again when their window regains focus, and the
# editor's settings popover writes its changes back here, keeping your comments.

[ui]
theme = ${JSON.stringify(theme)}  # auto (follows the system), light or dark

[editor]
theme = ${JSON.stringify(t.theme)}  # "fleet" (the default) and "paperboat" follow the app. Built in: ${EDITOR_THEMES.map((t) => t.id).join(", ")}; or one of [themes] below
font = ${JSON.stringify(t.font)}  # mono, system or serif
font_size = ${t.font_size}
line_height = ${t.line_height}
tab_size = ${t.tab_size}
wrap = ${t.wrap}
autocomplete = ${t.autocomplete}
brackets = ${t.brackets}
lint = ${t.lint}
keymap = ${JSON.stringify(t.keymap)}  # standard, vim or helix
preview_tabs = ${t.preview_tabs}  # a file opened to look at it shows in one italic tab, the next one takes its place

# Your own theme: start from a built-in (base) and change any colour; then set theme = "mine".
# Colours: ${PALETTE_KEYS.filter((k) => k !== "dark")
    .map(snake)
    .join(", ")}.
# [themes.mine]
# base = "fleet"
# keyword = "#ff9e64"
# string = "#b5e08c"
`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * The app's settings in `store`'s file: the app theme and the editor settings. `legacy` names
 * the app's old localStorage keys, the fallback without a server and the seed of a first file.
 * Pass a stable store (module constant or memoised). The app applies `theme` (useTheme).
 */
export function useAppConfig(store: ConfigStore | undefined, legacy: { editor: string; theme: string }) {
  const [editor, setEditorState] = useState<EditorSettings>(() => clean(readStored(legacy.editor, isObject) ?? {}));
  const [theme, setThemeState] = useState<Theme>(() => storedTheme(legacy.theme) ?? "system");
  const [file, setFile] = useState<ConfigFile>();
  const current = useRef({ editor, theme });
  current.current = { editor, theme };

  useEffect(() => {
    if (!store) return;
    let live = true;
    const load = async () => {
      let got: { path: string; text: string | null };
      try {
        got = await store.read();
      } catch {
        return;
      } // no server: localStorage only
      if (!live) return;
      try {
        if (got.text == null) await store.write(configTemplate(current.current.editor, current.current.theme));
        else {
          const read = readConfig(got.text);
          setEditorState(read.editor);
          if (read.theme) setThemeState(read.theme);
        }
        setFile({ path: got.path });
      } catch (e) {
        if (live) setFile({ path: got.path, error: message(e) });
      }
    };
    void load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [store]);

  /** Rewrite just `values` in `[table]`, reading the file first so a hand edit since is kept. */
  const save = useCallback(
    (table: string, values: Record<string, TomlValue>) => {
      if (!store || !Object.keys(values).length) return;
      void (async () => {
        try {
          const { path, text } = await store.read();
          const out = patchToml(text ?? configTemplate(current.current.editor, current.current.theme), table, values);
          await store.write(out);
          try {
            readConfig(out);
            setFile({ path });
          } catch (e) {
            setFile({ path, error: message(e) });
          }
        } catch (e) {
          setFile((f) => (f ? { ...f, error: `not saved: ${message(e)}` } : f));
        }
      })();
    },
    [store],
  );

  const setEditor = useCallback(
    (next: EditorSettings) => {
      const before = tomlOf(current.current.editor);
      setEditorState(next);
      const { themes: _, ...own } = next;
      writeStored(legacy.editor, own);
      save("editor", Object.fromEntries(Object.entries(tomlOf(next)).filter(([k, v]) => before[k] !== v)));
    },
    [save, legacy.editor],
  );

  const setTheme = useCallback(
    (next: Theme) => {
      setThemeState(next);
      try {
        localStorage.setItem(legacy.theme, next);
      } catch {
        /* storage blocked: this session only */
      }
      save("ui", { theme: next });
    },
    [save, legacy.theme],
  );

  return { editor, setEditor, theme, setTheme, file };
}

/** The theme kept under `key` as a bare string, as useThemeChoice keeps it. */
function storedTheme(key: string): Theme | undefined {
  try {
    const v = localStorage.getItem(key);
    return THEMES.includes(v as Theme) ? (v as Theme) : undefined;
  } catch {
    return undefined;
  }
}

/** The editor settings alone (useAppConfig without the theme), for an app that keeps its theme elsewhere. */
export function useEditorSettings(
  store: ConfigStore | undefined,
  legacyKey: string,
): [EditorSettings, (next: EditorSettings) => void, ConfigFile | undefined] {
  const c = useAppConfig(store, { editor: legacyKey, theme: `${legacyKey}.theme` });
  return [c.editor, c.setEditor, c.file];
}

// ── the editor settings in settings.json (paperboat-ui#124): `editor.<key>` and `editor.themes`, the kit's schema ──

const EDITOR_KEYS = [...Object.values(KEYS), "themes"] as const;

/** The editor settings as settings.json holds them, checked as a file's are (a retired theme falls back). */
export function editorOf(s: Record<string, unknown>): EditorSettings {
  const raw: Record<string, unknown> = {};
  for (const key of Object.values(KEYS)) raw[key] = s[`editor.${key}`];
  const themes = s["editor.themes"];
  const out = clean(raw, themes);
  if (isObject(themes) && Object.keys(themes).length) out.themes = themes as Record<string, ThemeSpec>;
  return out;
}

/** The settings.json keys a change of the editor settings makes: those that differ from `before` (all, without it). */
export function editorPatch(
  next: EditorSettings,
  before?: EditorSettings,
): Record<string, string | number | boolean | Record<string, unknown>> {
  const out: Record<string, string | number | boolean | Record<string, unknown>> = {};
  for (const key of EDITOR_KEYS) {
    const v = next[key] ?? (key === "themes" ? {} : undefined);
    if (
      v !== undefined &&
      (!before || JSON.stringify(v) !== JSON.stringify(before[key] ?? (key === "themes" ? {} : undefined)))
    )
      out[`editor.${key}`] = v as never;
  }
  return out;
}

/** An app's old TOML as settings.json keys, for its one-time move (SettingsIO.legacy): only what the user set there
 *  (a key its [editor] names, with a value the editor takes) and their own [themes.*]; never a default, so one app's
 *  move doesn't stand in the way of the next one's. Nothing from no file; a file outside the TOML subset throws, so
 *  it is neither moved nor marked moved (the user's Vim isn't lost: the next start tries again). */
export function editorFromToml(
  text: string | null,
): Record<string, string | number | boolean | Record<string, unknown>> {
  if (!text) return {};
  try {
    const doc = parseToml(text),
      set = (typeof doc.editor === "object" ? doc.editor : {}) as TomlTable;
    const read = readConfig(text).editor,
      out: Record<string, string | number | boolean | Record<string, unknown>> = {};
    for (const [k, key] of Object.entries(KEYS))
      if (k in set && set[k] === read[key]) out[`editor.${key}`] = read[key] as string | number | boolean; // a value it falls back from isn't the user's
    if (read.themes && Object.keys(read.themes).length) out["editor.themes"] = read.themes;
    return out;
  } catch (e) {
    throw new Error(`can't read it: ${e instanceof Error ? e.message : e}`);
  }
}
