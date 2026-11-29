// The sliders key and its popover: theme, font, size, line height, tab, wrap, autocomplete,
// brackets and lint. The popover sits under the key's positioned container (`.editor-settings`).
import { useRef, useState } from "react";
import { useDismiss, useFocusReturn } from "../dismiss.tsx";
import { Select } from "../Select.tsx";
import type { EditorSettings } from "./Editor.tsx";
import { EDITOR_THEMES } from "./themes/index.ts";
import type { ConfigFile } from "./useEditorSettings.ts";

export function EditorSettingsKey({ settings, onSettings, lintNote, file }: {
  settings: EditorSettings;
  onSettings: (next: EditorSettings) => void;
  /** What the app's linter checks, shown beside the lint switch ("% comments"). */
  lintNote?: string;
  /** The config file the settings live in, shown at the foot so a user knows where to edit them. */
  file?: ConfigFile;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);
  // The same dismissal rule as the menus: a press outside or Escape closes; focus goes back.
  useDismiss(panel, () => setOpen(false), { enabled: open, triggerRef: gear });
  useFocusReturn(open ? panel : undefined);
  const set = <K extends keyof EditorSettings>(key: K, value: EditorSettings[K]) => onSettings({ ...settings, [key]: value });

  return (
    <>
      <button ref={gear} type="button" className={`key sm settings-key ${open ? "on" : ""}`} onClick={() => setOpen((v) => !v)} title="Editor settings" aria-label="Editor settings" aria-expanded={open}>
        <svg className="pb-icon line" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M2.5 5.25h2.1M6.8 5.25h6.7M2.5 10.75h4M9.8 10.75h3.7" />
          <circle cx="5.6" cy="5.25" r="1.5" />
          <circle cx="8.1" cy="10.75" r="1.5" />
        </svg>
      </button>
      {open && (
        <div ref={panel} className="editor-settings" role="dialog" aria-label="Editor settings" data-own-keys>
          <div className="es-head"><b>editor</b><span className="sp" /><button type="button" className="plain tag" onClick={() => setOpen(false)}>close</button></div>
          <div className="es-row"><span>theme</span>
            <Select label="Theme" size="sm" value={settings.theme} onChange={(v) => set("theme", v)} options={[
              { value: "ui", label: "follow ui" },
              ...EDITOR_THEMES.map((t) => ({ value: t.id, label: t.label })),
              ...Object.keys(settings.themes ?? {}).filter((t) => !EDITOR_THEMES.some((b) => b.id === t)).map((t) => ({ value: t, label: t })),
            ]} />
          </div>
          <div className="es-row"><span>font</span>
            <Select label="Font" size="sm" value={settings.font} onChange={(v) => set("font", v)}
              options={[{ value: "geist", label: "Geist Mono" }, { value: "system", label: "System mono" }, { value: "serif", label: "Serif" }]} />
          </div>
          <div className="es-row"><span>size</span>
            <Select label="Size" size="sm" value={settings.fontSize} onChange={(v) => set("fontSize", v)} options={[11, 12, 12.5, 13, 14, 15, 16].map((n) => ({ value: n, label: `${n} px` }))} />
          </div>
          <div className="es-row"><span>line height</span>
            <Select label="Line height" size="sm" value={settings.lineHeight} onChange={(v) => set("lineHeight", v)} options={[20, 22, 24, 26, 28].map((n) => ({ value: n, label: `${n} px` }))} />
          </div>
          <div className="es-row"><span>tab</span>
            <Select label="Tab size" size="sm" value={settings.tabSize} onChange={(v) => set("tabSize", v)} options={[2, 4, 8].map((n) => ({ value: n, label: String(n) }))} />
          </div>
          <label className="es-check"><input type="checkbox" checked={settings.wrap} onChange={(e) => set("wrap", e.target.checked)} /> wrap lines</label>
          <label className="es-check"><input type="checkbox" checked={settings.autocomplete} onChange={(e) => set("autocomplete", e.target.checked)} /> autocomplete</label>
          <label className="es-check"><input type="checkbox" checked={settings.brackets} onChange={(e) => set("brackets", e.target.checked)} /> close brackets</label>
          <label className="es-check"><input type="checkbox" checked={settings.lint} onChange={(e) => set("lint", e.target.checked)} /> lint{lintNote ? <> <span className="tag">{lintNote}</span></> : null}</label>
          {file && <div className="es-file" title="Edit this file for your own themes; the app reads it again when its window regains focus">
            <code>{file.path}</code>{file.error && <span className="es-error">{file.error}</span>}
          </div>}
        </div>
      )}
    </>
  );
}
