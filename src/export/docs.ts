// What an app exports for its docs (docs/export.md): its help ids, keys, Ctrl K commands, settings and messages, as
// JSON made from the same command list, settings schema and message catalogue the app runs on, so the reference pages
// can't drift from the app. Pure: the app's `npm run docs:export` writes what `docsExport` returns.
import type { Command, Menu } from "../commands/commands.ts";
import { withKitWords } from "../commands/commandWords.ts";
import { macKeys } from "../commands/keys.ts";
import type { MessageSpec } from "../feedback/catalogue.ts";
import { HELP_ID, type HelpEntry } from "../help/helpModel.ts";

export type { HelpEntry };
import { screenshotCommands } from "../annotate/screenshotModel.ts";
import { SETTINGS, type SettingSpec } from "../settings/settingsSchema.ts";

/** Each file's head. */
type Head = { schema: string; app: string; version: string };
const head = (schema: string, app: string, version: string): Head => ({ schema, app, version });

export type KeyEntry = {
  keys: string;
  mac: string;
  command: string;
  label: string;
  does?: string;
  menu: string | null;
  where: string;
  from?: "kit";
};
export type CommandEntry = {
  id: string;
  label: string;
  menu: string[];
  keys: string[];
  when?: string;
  /** What it does, in one sentence; `alias`: the other words the search finds it by. */
  description?: string;
  alias?: readonly string[];
  /** What has to be picked for it, and the command that must run first. */
  on?: readonly string[];
  first?: string;
  from?: "kit";
};
export type SettingEntry = {
  key: string;
  type: "string" | "number" | "boolean" | "object";
  default: unknown;
  values?: readonly unknown[];
  labels?: readonly string[];
  range?: readonly [number, number];
  app: string;
  page: string;
  section: string;
  label: string;
  hint?: string;
  applies?: string;
};
export type MessageEntry = Omit<MessageSpec, "from"> & { from: "page" | "server" | "kit" };

/** A command's keys, one per key: "F5, Ctrl Shift Enter" is two; "Ctrl ," is one (its comma is the key). */
export const keysOf = (c: Pick<Command, "shortcut">): string[] =>
  (c.shortcut ?? "")
    .split(/,\s+/)
    .map((k) => k.trim())
    .filter(Boolean);

/** The same key on a Mac (`describe`'s): Ctrl is ⌘, Alt is Option ("Ctrl Shift Z" → "⌘ Shift Z"). */
export { macKeys };

const menuLabel = (menus: Menu[], id: string) => menus.find((m) => m.id === id)?.label ?? null;
const kit = (c: { from?: "kit" }) => (c.from === "kit" ? { from: "kit" as const } : {});

/** keys.json: the standard keymap (Vim and Helix are linked from the docs, not exported), one entry per key. */
export function keysExport(app: string, version: string, commands: Command[], menus: Menu[]) {
  const keys: KeyEntry[] = commands.flatMap((c) =>
    keysOf(c).map((k) => ({
      keys: k,
      mac: macKeys(k),
      command: c.id,
      label: c.label,
      ...(c.keyDoes ? { does: c.keyDoes } : {}),
      menu: menuLabel(menus, c.menu),
      where: c.where ?? "window",
      ...kit(c),
    })),
  );
  return { ...head("paperboat-keys/1", app, version), keys };
}

/** commands.json: what Ctrl K lists (not the quiet ones), with its menu path (the menu, then the heading over its group
 *  in the bar, `groupTitles`), its keys and when it can run. */
export function commandsExport(
  app: string,
  version: string,
  commands: Command[],
  menus: Menu[],
  groupTitles: Record<string, string> = {},
) {
  const list: CommandEntry[] = commands
    .filter((c) => !c.quiet)
    .map((command) => {
      const c = withKitWords(command); // a kit command an app lists by hand has the kit's words too
      const m = menuLabel(menus, c.menu);
      const heading = groupTitles[c.group];
      return {
        id: c.id,
        label: c.label,
        menu: m ? (heading ? [m, heading] : [m]) : [],
        keys: keysOf(c),
        ...(c.when ? { when: c.when } : {}),
        ...(c.description ? { description: c.description } : {}),
        ...(c.alias?.length ? { alias: c.alias } : {}),
        ...(c.on?.length ? { on: c.on } : {}),
        ...(c.first ? { first: c.first } : {}),
        ...kit(c),
      };
    });
  return { ...head("paperboat-commands/1", app, version), commands: list };
}

/** Settings' page names, by a SettingSpec's `page`: the app's own page is its label. */
const PAGES: Record<string, string> = { general: "General", editor: "Editor" };
/** settings.json: the settings the app's Settings shows: every app's ("general", and "editor" in an app with an
 *  editor) and its own pages, `pages` by their labels; `false` leaves a page out (`editor: false`: no code editor, as
 *  Simplicial and the Launcher). `app` is "all" for every app's. `preview`: the app shows another app's file in a
 *  preview, as `GeneralSettings` is told; without it the setting for that isn't listed. */
export function settingsExport(
  app: string,
  version: string,
  pages: Record<string, string | false> = {},
  settings: readonly SettingSpec[] = SETTINGS,
  preview = false,
) {
  const label = Object.fromEntries(
    Object.entries({ ...PAGES, ...pages }).filter((e): e is [string, string] => e[1] !== false),
  );
  const list: SettingEntry[] = settings
    .filter((s) => s.page in label && (preview || s.needs !== "preview"))
    .map((s) => ({
      key: s.key,
      type: typeof s.default as SettingEntry["type"],
      default: s.default,
      ...(s.values ? { values: s.values } : {}),
      ...(s.labels ? { labels: s.labels } : {}),
      ...(s.range ? { range: s.range } : {}),
      app: s.page === "general" || s.page === "editor" ? "all" : s.page,
      page: label[s.page],
      section: s.section,
      label: s.label,
      ...(s.hint ? { hint: s.hint } : {}),
      ...(s.applies ? { applies: s.applies } : {}),
    }));
  return { ...head("paperboat-settings/1", app, version), settings: list };
}

/** messages.json: the app's catalogue, then the kit's messages it shows (`from: "kit"`). */
export function messagesExport(
  app: string,
  version: string,
  messages: readonly MessageSpec[],
  kitMessages: readonly MessageSpec[] = [],
) {
  const list: MessageEntry[] = [...messages, ...kitMessages.map((m) => ({ ...m, from: "kit" as const }))];
  return { ...head("paperboat-messages/1", app, version), messages: list };
}

/** help-ids.json: the interface's ids in window order, then every message's. */
export function helpIdsExport(app: string, version: string, ids: HelpEntry[], messages: readonly MessageSpec[]) {
  return {
    ...head("paperboat-help-ids/1", app, version),
    ids: [...ids, ...messages.map((m) => ({ id: m.id, kind: "message" as const, title: m.title }))],
  };
}

/** What is wrong with an export's ids: one not of the form, one twice, one not the app's (the kit's `kit.`
 *  aside), a parent that isn't listed before it. Empty when all is well. */
export function helpIdProblems(app: string, ids: { id: string; parent?: string }[]): string[] {
  const seen = new Set<string>(),
    out: string[] = [];
  for (const e of ids) {
    if (!HELP_ID.test(e.id)) out.push(`${e.id}: not <app>.<panel|dialog|page|block|msg>.<kebab-name>`);
    else if (!e.id.startsWith(`${app}.`) && !e.id.startsWith("kit.")) out.push(`${e.id}: not ${app}'s`);
    if (seen.has(e.id)) out.push(`${e.id}: twice`);
    if (e.parent && !seen.has(e.parent)) out.push(`${e.id}: its parent ${e.parent} isn't listed before it`);
    seen.add(e.id);
  }
  return out;
}

/** Where the kit's own commands sit in an app's menus (Screenshot and annotate's: View by default; the Launcher's is
 *  `launcher`), or `false` for an export with no window (the platform's CLI messages). */
export type KitCommandsAt = { menu?: string; group?: string } | false;

const none = () => {};
/** The commands the kit adds to every app's window, as the app's page gets them, for its docs: Screenshot and
 *  annotate's three (paperboat-ui#281). One the app already lists (by id) isn't added twice. */
export function kitCommands(at: KitCommandsAt = {}, listed: readonly Command[] = []): Command[] {
  if (at === false) return [];
  const has = new Set(listed.map((c) => c.id));
  return screenshotCommands({ ...at, onAnnotate: none, onCopy: none, onRetake: none }).filter((c) => !has.has(c.id));
}

/** Everything an app exports, by file name: `docs/export/<name>` in the app's repository. Throws on a bad id. The
 *  kit's own commands (`kitCommands`) follow the app's, so an app lists only its own. */
export function docsExport(o: {
  app: string;
  version: string;
  commands: Command[];
  menus: Menu[];
  /** The headings over groups of a menu's items, as the app gives its `MenuBar`. */
  groupTitles?: Record<string, string>;
  ids: HelpEntry[];
  messages: readonly MessageSpec[];
  kitMessages?: readonly MessageSpec[];
  kitCommands?: KitCommandsAt;
  pages?: Record<string, string | false>;
  settings?: readonly SettingSpec[];
  /** The app shows another app's file in a preview (`GeneralSettings`'s `preview`). */
  preview?: boolean;
}): Record<string, string> {
  const all = [...o.ids, ...o.messages, ...(o.kitMessages ?? [])];
  const problems = helpIdProblems(o.app, all);
  if (problems.length) throw new Error(`help ids:\n${problems.join("\n")}`);
  const commands = [...o.commands, ...kitCommands(o.kitCommands, o.commands)];
  const files = {
    "help-ids.json": helpIdsExport(o.app, o.version, o.ids, [...o.messages, ...(o.kitMessages ?? [])]),
    "keys.json": keysExport(o.app, o.version, commands, o.menus),
    "commands.json": commandsExport(o.app, o.version, commands, o.menus, o.groupTitles),
    "settings.json": settingsExport(o.app, o.version, o.pages, o.settings, o.preview),
    "messages.json": messagesExport(o.app, o.version, o.messages, o.kitMessages),
  };
  return Object.fromEntries(Object.entries(files).map(([k, v]) => [k, `${JSON.stringify(v, null, 2)}\n`]));
}
