// Settings (REBRAND "Settings"): one floating window in every app, File › Settings… and the rail's Settings
// (Ctrl ,). A rail of pages on the left, in this order: General and the app's own page in every app, Editor
// where the app has an editor pane, Hub where the app uses hubs, Shortcuts. Rows: name and hint left, the
// control right, applied as changed (no Save).
import { useState, type ReactNode } from "react";
import { describe, type Command } from "../commands/commands.ts";
import { Dialog } from "../dialogs/Dialog.tsx";
import { Icon } from "../icons/Icon.tsx";
import type { IconName } from "../icons/iconSet.ts";
import { Segmented, Switch } from "../controls/controls.tsx";
import { NumberField } from "../controls/NumberField.tsx";
import { SCALES, type Scale } from "../theme/scale.ts";
import { THEMES, ThemePreview, type Theme } from "../theme/theme.tsx";
import {
  isKeepMinutes,
  KEEP_MINUTES_MAX,
  type OpenMode,
  SETTINGS,
  type SettingSpec,
  type SharedSettings,
} from "./settingsSchema.ts";

export type SettingsPage = { id: string; label: string; icon: IconName; body: ReactNode };

export function Settings({
  app,
  pages,
  page: initial,
  onClose,
}: {
  /** The app's name, beside the title. */
  app: string;
  pages: SettingsPage[];
  /** The page it opens on (Help › Keyboard shortcuts: "shortcuts"); default the first. */
  page?: string;
  onClose: () => void;
}) {
  const [page, setPage] = useState(() => (pages.some((p) => p.id === initial) ? initial! : pages[0]?.id));
  const shown = pages.find((p) => p.id === page) ?? pages[0];
  return (
    <Dialog title="Settings" tags={[app]} className="settings" onClose={onClose}>
      <div className="settings-body">
        <nav className="settings-nav" aria-label="Settings pages">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-current={p.id === shown?.id ? "page" : undefined}
              onClick={() => setPage(p.id)}
            >
              <Icon name={p.icon} size={16} />
              {p.label}
            </button>
          ))}
        </nav>
        <div className="settings-page" role="region" aria-label={shown?.label}>
          {shown?.body}
        </div>
      </div>
    </Dialog>
  );
}

/** A group of rows under a heading. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

/** One setting: its name and a hint on the left, the control on the right. */
export function SettingRow({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="set-row">
      <div className="sl">
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      <div className="sctl">{children}</div>
    </div>
  );
}

const NAME: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };

/** General › Appearance: the theme, three miniature windows (one setting for every Paperboat app). */
export function ThemeSetting({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) {
  return (
    <SettingsSection title="Theme">
      <div className="theme-choices large" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={t === theme}
            onClick={() => t !== theme && onTheme(t)}
          >
            <ThemePreview theme={t} width={112} />
            {NAME[t]}
          </button>
        ))}
      </div>
      <p className="settings-note">Applies to every Paperboat app</p>
    </SettingsSection>
  );
}

const SIZE: Record<string, string> = { "0.75": "Compact", "1": "Default", "1.25": "Large" };

/** General › Size: the whole interface at 75, 100 or 125 % (one setting for every Paperboat app; useScale applies it). */
export function ScaleSetting({ scale, onScale }: { scale: Scale; onScale: (s: Scale) => void }) {
  return (
    <SettingsSection title="Size">
      <SettingRow label="Interface scale" hint="Applies to every Paperboat app">
        <Segmented
          label="Interface scale"
          value={String(scale)}
          onChange={(v) => onScale(Number(v) as Scale)}
          options={SCALES.map((s) => ({
            value: String(s),
            label: (
              <>
                {SIZE[String(s)]} <span className="muted">{s * 100} %</span>
              </>
            ),
          }))}
        />
      </SettingRow>
    </SettingsSection>
  );
}

/** General › Other apps: a file another app owns turns this window into that app (morph mode) or opens a new
 *  window, and how long the app left behind keeps running (one setting for every Paperboat app). */
export function OpenSetting({
  open,
  keepMinutes,
  onOpen,
  onKeep,
}: {
  open: OpenMode;
  keepMinutes: number;
  onOpen: (o: OpenMode) => void;
  onKeep: (minutes: number) => void;
}) {
  return (
    <SettingsSection title="Other apps">
      <SettingRow
        label="Open other apps' files"
        hint={
          <>
            Morph: this window turns into the other app. The dock or taskbar keeps the icon of the app the window was
            opened as; the title and the window's icon follow. Applies to every Paperboat app
          </>
        }
      >
        <Segmented
          label="Open other apps' files"
          value={open}
          onChange={(v) => onOpen(v as OpenMode)}
          options={[
            { value: "morph", label: "Morph in this window" },
            { value: "window", label: "New window" },
          ]}
        />
      </SettingRow>
      <SettingRow
        label="Keep the previous app running"
        hint={
          <>
            Minutes the app a window morphed away from keeps running, so switching back is quick. 0 stops it at once; a
            day at most
          </>
        }
      >
        <label className="well sm keep-minutes">
          <NumberField
            aria-label="Keep the previous app running, minutes"
            value={keepMinutes}
            valid={(m) => isKeepMinutes(m) && m <= KEEP_MINUTES_MAX}
            onChange={onKeep}
          />
          <em>min</em>
        </label>
      </SettingRow>
    </SettingsSection>
  );
}

type SetOne = (key: string, value: string | number | boolean | Record<string, unknown>) => void;

/** A page's settings as the schema declares them: under their headings, each with its control from what it takes. */
function SchemaSettings({ page, settings, set }: { page: string; settings: SharedSettings; set: SetOne }) {
  const rows = (SETTINGS as readonly SettingSpec[]).filter((s) => s.page === page);
  const sections = [...new Set(rows.map((s) => s.section))];
  return (
    <>
      {sections.map((title) => {
        const here = rows.filter((s) => s.section === title);
        if (here[0].view === "theme")
          return <ThemeSetting key={title} theme={settings.theme} onTheme={(t) => set(here[0].key, t)} />;
        return (
          <SettingsSection key={title} title={title}>
            {here.map((s) => (
              <SettingRow key={s.key} label={s.label} hint={s.hint}>
                {s.values ? (
                  <Segmented
                    label={s.label}
                    value={String(settings[s.key])}
                    onChange={(v) => set(s.key, s.values!.find((x) => String(x) === v)!)}
                    options={s.values.map((v, i) => ({ value: String(v), label: s.labels?.[i] ?? String(v) }))}
                  />
                ) : typeof s.default === "boolean" ? (
                  <Switch label={s.label} checked={settings[s.key] === true} onChange={(on) => set(s.key, on)} />
                ) : (
                  <label className="well sm keep-minutes">
                    <NumberField
                      aria-label={s.label}
                      value={Number(settings[s.key])}
                      valid={(n) => Number.isFinite(n) && (!s.range || (n >= s.range[0] && n <= s.range[1]))}
                      onChange={(n) => set(s.key, n)}
                    />
                  </label>
                )}
              </SettingRow>
            ))}
          </SettingsSection>
        );
      })}
    </>
  );
}

/** Settings › General, the same in every app and the Launcher: the schema's general page (theme, size, other apps). */
export const GeneralSettings = ({ settings, set }: { settings: SharedSettings; set: SetOne }) => (
  <SchemaSettings page="general" settings={settings} set={set} />
);

/** An app's own settings: the schema's page named for it (`<app>.*`), nothing when it declares none. */
export const AppSettings = ({ app, settings, set }: { app: string; settings: SharedSettings; set: SetOne }) => (
  <SchemaSettings page={app} settings={settings} set={set} />
);

/** The Shortcuts page: every key the app's commands know, by menu; changing them comes later. */
export function ShortcutList({ commands, menus }: { commands: Command[]; menus?: { id: string; label: string }[] }) {
  const keyed = commands.filter((c) => c.shortcut);
  const order = menus?.map((m) => m.id) ?? [...new Set(keyed.map((c) => c.menu))];
  const label = (id: string) => menus?.find((m) => m.id === id)?.label ?? id[0].toUpperCase() + id.slice(1);
  if (!keyed.length) return <p className="settings-note">No shortcuts.</p>;
  return (
    <>
      {order
        .filter((m) => keyed.some((c) => c.menu === m))
        .map((m) => (
          <SettingsSection key={m} title={label(m)}>
            {keyed
              .filter((c) => c.menu === m)
              .map((c) => (
                <div key={c.id} className="set-row key-row">
                  <span>
                    {c.label.replace(/…$/, "")}
                    {c.keyDoes && <small>{c.keyDoes}</small>}
                  </span>
                  <kbd>{describe(c.shortcut ?? "")}</kbd>
                </div>
              ))}
          </SettingsSection>
        ))}
    </>
  );
}
