// Every Paperboat setting, declared once (paperboat-ui#124): $PAPERBOAT_HOME/settings.json holds them for every app
// and the Launcher, keyed as here ("theme", "malachite.noteSize"). The file is read through this schema (a value it
// doesn't take falls back to its default), written as a patch of the keys that changed (last writer wins per key),
// and the Settings pane draws its rows from it. A new setting is one entry below; no app changes.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Theme } from "../theme.tsx";
import { SCALES, type Scale } from "../scale.ts";
import { KEEP_MINUTES, KEEP_MINUTES_MAX, OPEN_MODES, type OpenMode } from "./morph.ts";

type Value = string | number | boolean;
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
  /** Where this setting was kept before (this page's localStorage keys): moved into the file once. */
  legacy?: readonly string[];
};

export const SETTINGS = [
  { key: "theme", default: "system", values: ["light", "dark", "system"] satisfies readonly Theme[], page: "general", label: "Theme", legacy: ["paperboat.theme", "articula.theme"] },
  { key: "scale", default: 1, values: SCALES, page: "general", label: "Interface scale", legacy: ["paperboat.scale", "articula.scale"] },
  { key: "open", default: "morph", values: OPEN_MODES, page: "general", label: "Open other apps' files" },
  { key: "keepMinutes", default: KEEP_MINUTES, range: [0, KEEP_MINUTES_MAX], page: "general", label: "Keep the previous app running" },
  { key: "malachite.noteSize", default: 1, values: [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6], page: "malachite", label: "Note text size",
    hint: "Ctrl = and Ctrl - in a note, or the size in its foot", labels: ["80 %", "90 %", "100 %", "110 %", "125 %", "140 %", "160 %"], legacy: ["malachite.noteSize"] },
  { key: "simplicial.minimap", default: true, page: "simplicial", label: "Minimap", hint: "The small map of the whole flow, at the Flow's corner",
    legacy: ["simplicial.minimap"] },
  { key: "launcher.updates", default: "off", values: ["off", "ask"], page: "launcher", label: "Automatic updates",
    hint: "Check and ask: on start, a newer version asks before it installs; it never installs on its own", labels: ["Off", "Check and ask"],
    legacy: ["paperboat.launcher.updates"] },
] as const satisfies readonly SettingSpec[];

/** `settings.json` as read: every setting in SETTINGS, its default where the file has none (or one it doesn't take). */
export type SharedSettings = { version: 1; theme: Theme; scale: Scale; open: OpenMode; keepMinutes: number } & Record<string, Value>;

const spec = (key: string): SettingSpec | undefined => (SETTINGS as readonly SettingSpec[]).find((s) => s.key === key);
/** Whether `s` takes `v`. */
export function takes(s: SettingSpec, v: unknown): v is Value {
  if (s.values) return s.values.includes(v as Value);
  if (s.range) return typeof v === "number" && Number.isFinite(v) && v >= s.range[0] && v <= s.range[1];
  return typeof v === typeof s.default;
}

export function parseSettings(v: unknown): SharedSettings {
  const raw = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const out: Record<string, Value> = {};
  for (const s of SETTINGS as readonly SettingSpec[]) out[s.key] = takes(s, raw[s.key]) ? (raw[s.key] as Value) : s.default;
  return { ...out, version: 1 } as SharedSettings;
}

/** The patch a change makes: only its key, or nothing when the schema doesn't take it. */
export function settingPatch(key: string, value: unknown): Record<string, Value> {
  const s = spec(key);
  return s && takes(s, value) ? { [key]: value } : {};
}

/** The one-time move from where a page kept a setting before (`read`: this page's localStorage): each setting the
 *  file doesn't hold yet, from its first old key that has a value the schema takes. `found`: the old keys to drop. */
export function legacyPatch(raw: unknown, read: (key: string) => unknown): { patch: Record<string, Value>; found: string[] } {
  const file = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const patch: Record<string, Value> = {}, found: string[] = [];
  for (const s of SETTINGS as readonly SettingSpec[]) {
    for (const k of (s as SettingSpec).legacy ?? []) {
      const v = read(k);
      if (v === undefined) continue;
      found.push(k);
      if (!(s.key in file) && !(s.key in patch) && takes(s, v)) patch[s.key] = v;
    }
  }
  return { patch, found };
}

const localValue = (k: string): unknown => {
  try {
    const t = localStorage.getItem(k);
    if (t === null) return undefined;
    try { return JSON.parse(t); } catch { return t; }
  } catch { return undefined; }
};

/** Where an app's page reads and writes settings.json: its server's GET and PUT /api/settings, and (`watch`) the
 *  file as it is each time it changes (the server watches it and pushes it to the page). */
export type SettingsIO = {
  get: () => Promise<unknown>;
  put: (patch: Record<string, Value>) => Promise<unknown>;
  watch?: (on: (raw: unknown) => void) => () => void;
};

/** The settings before the first render (the first frame has the theme), with the one-time move of the old copies. */
export async function loadSettings(io: SettingsIO): Promise<SharedSettings> {
  const raw = await io.get().catch(() => null);
  const { patch, found } = legacyPatch(raw, localValue);
  if (Object.keys(patch).length) await io.put(patch).catch(() => {});
  for (const k of found) try { localStorage.removeItem(k); } catch { /* storage blocked */ }
  return parseSettings({ ...(raw as object), ...patch });
}

/** The settings, live: a change here is a patch to the file; a change anywhere else (another app, the Launcher,
 *  another window) comes back through `io.watch`. Start from loadSettings' answer. */
export function useSettings(io: SettingsIO, first: SharedSettings): [SharedSettings, (key: string, value: Value) => void] {
  const [settings, setSettings] = useState(first);
  const ioRef = useRef(io);
  ioRef.current = io;
  useEffect(() => ioRef.current.watch?.((raw) => setSettings(parseSettings(raw))), []);
  const set = useCallback((key: string, value: Value) => {
    const patch = settingPatch(key, value);
    if (!Object.keys(patch).length) return;
    setSettings((s) => ({ ...s, ...patch }));
    void ioRef.current.put(patch).catch(() => {});
  }, []);
  return [settings, set];
}
