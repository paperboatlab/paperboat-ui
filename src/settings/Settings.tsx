// Settings (REBRAND "Settings"): one floating window in every app, File › Settings… and the rail's Settings
// (Ctrl ,). A rail of pages on the left, in this order: General and the app's own page in every app, Editor
// where the app has an editor pane, Hub where the app uses hubs, Shortcuts. Rows: name and hint left, the
// control right, applied as changed (no Save).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { describe, type Command } from "../commands/commands.ts";
import { Dialog } from "../dialogs/Dialog.tsx";
import { DialogList, DialogWork } from "../dialogs/windowSlots.tsx";
import { Panel } from "../layout/Panel.tsx";
import { Icon } from "../icons/Icon.tsx";
import type { IconName } from "../icons/iconSet.ts";
import { radioKeys, Segmented, Switch } from "../controls/controls.tsx";
import { NumberField } from "../controls/NumberField.tsx";
import { SCALES, type Scale } from "../theme/scale.ts";
import { THEMES, ThemePreview, type Theme } from "../theme/theme.tsx";
import { OpenArt } from "./OpenArt.tsx";
import { SETTINGS, type SettingSpec, type SharedSettings } from "./settingsSchema.ts";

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
  /** The page it opens on (Help › Keyboard shortcuts: "shortcuts"); default the first. `general#keepMinutes` opens it at
   *  that setting (Ctrl K's, `settingItems`), with the focus on its control. */
  page?: string;
  onClose: () => void;
}) {
  const [first, setting] = (initial ?? "").split("#");
  const [page, setPage] = useState(() => (pages.some((p) => p.id === first) ? first : pages[0]?.id));
  const shown = pages.find((p) => p.id === page) ?? pages[0];
  return (
    <Dialog
      type="finder"
      title="Settings"
      tags={[app]}
      className="settings"
      focus={setting && `[data-setting="${setting}"] :is(button, input):not([tabindex="-1"])`}
      onClose={onClose}
    >
      <DialogList name="Settings pages" showName={false}>
        <SettingsNav label="Settings pages" pages={pages} page={shown?.id} onPage={setPage} />
      </DialogList>
      <DialogWork>
        <Panel name={shown?.label ?? "Settings"} fill>
          <div className="settings-page" role="region" aria-label={shown?.label}>
            {shown?.body}
          </div>
        </Panel>
      </DialogWork>
    </Dialog>
  );
}

/** The list of pages at the left of a window of settings: Settings', or an app's own window of the kind. */
export function SettingsNav({
  label,
  pages,
  page,
  onPage,
}: {
  /** The list's name for a screen reader. */
  label: string;
  pages: readonly Omit<SettingsPage, "body">[];
  /** The id of the page on show. */
  page: string | undefined;
  onPage: (id: string) => void;
}) {
  return (
    <nav className="settings-nav" aria-label={label}>
      {pages.map((p) => (
        <button key={p.id} type="button" aria-current={p.id === page ? "page" : undefined} onClick={() => onPage(p.id)}>
          <Icon name={p.icon} />
          {p.label}
        </button>
      ))}
    </nav>
  );
}

/** A group of settings under a heading. Without a title where its name would say what its one row already says: the rows
 *  then have the whole width. */
export function SettingsSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className={title ? "settings-section" : "settings-section unnamed"}>
      {title && <h3>{title}</h3>}
      {children}
    </section>
  );
}

/** One setting: its name and a hint on the left, the control on the right. */
export function SettingRow({
  label,
  hint,
  setting,
  className,
  changed,
  title,
  off,
  children,
}: {
  label: string;
  hint?: ReactNode;
  /** It differs from the default, and this says from what ("The station's: 0.01 s"): a dot after the name. */
  changed?: string;
  /** The setting's key: Settings opens at it (`page#key`). */
  setting?: string;
  className?: string;
  /** The row's tooltip: when the setting applies, say. */
  title?: string;
  /** It doesn't apply as things are: the row is greyed (its control is the app's to disable). */
  off?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`set-row${className ? ` ${className}` : ""}${off ? " off" : ""}`}
      title={title}
      data-setting={setting}
    >
      <div className="sl">
        <b>
          {label}
          {changed && <i className="set-dot" role="img" aria-label={changed} title={changed} />}
        </b>
        {hint && <small>{hint}</small>}
      </div>
      <div className="sctl">{children}</div>
    </div>
  );
}

/** One choice of a few, each a picture with its name under it: the Theme's, Other apps', and an app's own. A radio
 *  group: Tab reaches the chosen card, the arrows choose. A picture with the class `thumb` gets the chosen one's ring.
 *  `play` runs the chosen card's picture once (openArt.css). */
export function ChoiceCards<T>({
  label,
  setting,
  value,
  options,
  onChange,
  play,
}: {
  label: string;
  /** The setting's key, where no `SettingRow` around it has it. */
  setting?: string;
  value: T;
  options: readonly { value: T; label: string; picture: ReactNode }[];
  onChange: (v: T) => void;
  play?: boolean;
}) {
  return (
    <div
      className="theme-choices large"
      role="radiogroup"
      aria-label={label}
      data-setting={setting}
      onKeyDown={(e) => radioKeys(e, options, value, onChange)}
    >
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          data-play={(play && o.value === value) || undefined}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.picture}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const NAME: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };

/** General › Appearance: the theme, three miniature windows (one setting for every Paperboat app). */
export function ThemeSetting({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) {
  return (
    <SettingsSection title="Theme">
      <ChoiceCards
        label="Theme"
        setting="theme"
        value={theme}
        onChange={onTheme}
        options={THEMES.map((t) => ({ value: t, label: NAME[t], picture: <ThemePreview theme={t} width={112} /> }))}
      />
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

type SetOne = (key: string, value: string | number | boolean | Record<string, unknown>) => void;

/** When the chosen cards of a section run as it comes into view, one row after the other, and when all are done. */
const PLAY_AT = [400, 2600];
const PLAYED = 5400;

/** The rows of a section whose chosen card is running: each once, as `box` (its first row of cards) comes into view. */
function usePlayOnView(rows: number) {
  const box = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el || !rows || typeof IntersectionObserver === "undefined") return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        seen.disconnect();
        PLAY_AT.slice(0, rows).forEach((at, i) => timers.push(setTimeout(() => setPlaying(i + 1), at)));
        timers.push(setTimeout(() => setPlaying(0), PLAYED));
      },
      { threshold: 0.6 },
    );
    seen.observe(el);
    return () => {
      seen.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [rows]);
  return { box, playing };
}

/** One section's rows. A setting with `view: "cards"` is picture cards like the Theme's, sharing their code. */
function SchemaSection({
  title,
  rows,
  settings,
  set,
}: {
  title: string;
  rows: SettingSpec[];
  settings: SharedSettings;
  set: SetOne;
}) {
  const cards = rows.filter((s) => s.view === "cards");
  const { box, playing } = usePlayOnView(cards.length);
  return (
    <SettingsSection title={title}>
      {rows.map((s) => {
        const value = settings[s.key];
        const at = s.values?.findIndex((v) => v === value) ?? -1;
        const row = cards.indexOf(s);
        return (
          <SettingRow
            key={s.key}
            setting={s.key}
            label={s.label}
            hint={s.hints?.[at] ?? s.hint}
            className={row < 0 ? undefined : "pb-set-cards"}
          >
            {row >= 0 ? (
              <div ref={row === 0 ? box : undefined}>
                <ChoiceCards
                  label={s.label}
                  value={value}
                  onChange={(v) => set(s.key, v)}
                  play={row < playing}
                  options={s.values!.map((v, i) => ({
                    value: v,
                    label: s.labels?.[i] ?? String(v),
                    picture: <OpenArt kind={s.art![i]} />,
                  }))}
                />
              </div>
            ) : s.values ? (
              <Segmented
                label={s.label}
                value={String(value)}
                onChange={(v) => set(s.key, s.values!.find((x) => String(x) === v)!)}
                options={s.values.map((v, i) => ({ value: String(v), label: s.labels?.[i] ?? String(v) }))}
              />
            ) : typeof s.default === "boolean" ? (
              <Switch label={s.label} checked={value === true} onChange={(on) => set(s.key, on)} />
            ) : (
              <label className="well sm keep-minutes">
                <NumberField
                  aria-label={s.label}
                  value={Number(value)}
                  valid={(n) => Number.isFinite(n) && (!s.range || (n >= s.range[0] && n <= s.range[1]))}
                  onChange={(n) => set(s.key, n)}
                />
              </label>
            )}
          </SettingRow>
        );
      })}
    </SettingsSection>
  );
}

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
        return <SchemaSection key={title} title={title} rows={here} settings={settings} set={set} />;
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
