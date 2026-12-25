// Settings › Editor: what the sliders key held (theme, font, size, line height, tab, wrap, autocomplete,
// brackets, lint, preview tabs) and the keys, as rows of the Settings window. The same EditorSettings, the same config file.
import { SettingRow, SettingsSection } from "../settings/Settings.tsx";
import { Switch } from "../controls/controls.tsx";
import { Select } from "../controls/Select.tsx";
import type { EditorSettings } from "./Editor.tsx";
import { KEYMAPS } from "./settings.ts";
import { SETTINGS } from "../settings/settingsSchema.ts";
import { FONTS, FONT_SIZES, LINE_HEIGHTS, TAB_SIZES, px } from "../settings/editorChoices.ts";
import { EDITOR_THEMES } from "./themes/index.ts";
import type { ConfigFile } from "./useEditorSettings.ts";

export function EditorSettingsPane({
  settings,
  onSettings,
  lintNote,
  without = [],
  file,
}: {
  settings: EditorSettings;
  onSettings: (next: EditorSettings) => void;
  /** What the app's linter checks ("% comments"). */
  lintNote?: string;
  /** The rows of what the app's editor doesn't do: left out. */
  without?: readonly ("autocomplete" | "lint")[];
  /** The config file the settings live in, shown at the foot so a user knows where to edit them. */
  file?: ConfigFile;
}) {
  const set = <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]) =>
    onSettings({ ...settings, [key]: value });
  // the choices settings.json takes (editorChoices.ts), the same list the docs' export shows
  const choose = <K extends "fontSize" | "lineHeight" | "tabSize">(
    key: K,
    label: string,
    values: readonly number[],
    name: (n: number) => string = String,
  ) => (
    <Select
      label={label}
      value={settings[key]}
      onChange={(v) => set(key, v)}
      options={values.map((n) => ({ value: n, label: name(n) }))}
    />
  );
  const own = Object.keys(settings.themes ?? {}).filter((t) => !EDITOR_THEMES.some((b) => b.id === t));
  return (
    <>
      <SettingsSection title="Look">
        <SettingRow
          setting="editor.theme"
          label="Theme"
          hint="The code's colours; Follow the app takes the app's light or dark"
        >
          <Select
            label="Editor theme"
            value={settings.theme}
            onChange={(v) => set("theme", v)}
            options={[
              { value: "ui", label: "Follow the app" },
              ...EDITOR_THEMES.map((t) => ({ value: t.id, label: t.label })),
              ...own.map((t) => ({ value: t, label: t, meta: "yours" })),
            ]}
          />
        </SettingRow>
        <SettingRow setting="editor.font" label="Font">
          <Select label="Font" value={settings.font} onChange={(v) => set("font", v)} options={FONTS} />
        </SettingRow>
        <SettingRow setting="editor.fontSize" label="Size">
          {choose("fontSize", "Size", FONT_SIZES, px)}
        </SettingRow>
        <SettingRow setting="editor.lineHeight" label="Line height">
          {choose("lineHeight", "Line height", LINE_HEIGHTS, px)}
        </SettingRow>
      </SettingsSection>
      <SettingsSection title="Typing">
        <SettingRow setting="editor.keymap" label="Keys" hint={SETTINGS.find((s) => s.key === "editor.keymap")?.hint}>
          <Select label="Keys" value={settings.keymap} onChange={(v) => set("keymap", v)} options={KEYMAPS} />
        </SettingRow>
        <SettingRow setting="editor.tabSize" label="Tab size">
          {choose("tabSize", "Tab size", TAB_SIZES)}
        </SettingRow>
        <SettingRow setting="editor.wrap" label="Wrap lines">
          <Switch label="Wrap lines" checked={settings.wrap} onChange={(v) => set("wrap", v)} />
        </SettingRow>
        {!without.includes("autocomplete") && (
          <SettingRow setting="editor.autocomplete" label="Autocomplete">
            <Switch label="Autocomplete" checked={settings.autocomplete} onChange={(v) => set("autocomplete", v)} />
          </SettingRow>
        )}
        <SettingRow setting="editor.brackets" label="Close brackets">
          <Switch label="Close brackets" checked={settings.brackets} onChange={(v) => set("brackets", v)} />
        </SettingRow>
        {!without.includes("lint") && (
          <SettingRow setting="editor.lint" label="Lint" hint={lintNote}>
            <Switch label="Lint" checked={settings.lint} onChange={(v) => set("lint", v)} />
          </SettingRow>
        )}
      </SettingsSection>
      <SettingsSection title="Tabs">
        <SettingRow
          setting="editor.previewTabs"
          label="Preview tabs"
          hint="A file you open to look at shows in one italic tab, and the next one takes its place; an edit or a double click keeps it"
        >
          <Switch label="Preview tabs" checked={settings.previewTabs} onChange={(v) => set("previewTabs", v)} />
        </SettingRow>
      </SettingsSection>
      {file && (
        <p
          className="settings-note"
          title="Edit this file for your own themes; the app reads it again when its window regains focus"
        >
          Kept in <code>{file.path}</code>
          {file.error && <span className="es-error"> {file.error}</span>}
        </p>
      )}
    </>
  );
}
