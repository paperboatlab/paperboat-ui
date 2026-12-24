// Ctrl K's rows from an app's commands, and what goes with them: the rows it starts with, and what Enter does with an
// example of a package you don't have. The app says only what is its own: its words before a label, a heading, an icon.
// Pure.

import {
  EXAMPLES_TO_INSTALL,
  EXAMPLES_TO_INSTALL_LABEL,
  exampleLine,
  isEnabled,
  type Command,
  type Example,
  type Menu,
} from "./commands.ts";
import type { IconName } from "../icons/iconSet.ts";
import type { MenuItem } from "../menus/Menu.tsx";
import type { SearchItem } from "./Search.tsx";

export type CommandItemsOptions = {
  /** The row's name where the command's own says little away from its menu ("Dark"): "Theme: Dark". `of` is the command
   *  whose submenu the entry is in; without a name of the app's it is both labels ("Export as FMU"). */
  label?: (command: Pick<Command, "id" | "label"> & Partial<Command>, of?: Command) => string | undefined;
  /** The heading of what the app adds ("Insert"), where it isn't Help or Commands. */
  group?: (command: Command) => string | undefined;
  /** An icon, where it isn't the command's own. */
  icon?: (command: Command) => IconName | undefined;
};

/** The rows of `commands`, in their order: every one but the quiet ones, and in place of one with a submenu each of its
 *  entries. `menus` name the menu a command is in. */
export function commandItems(
  commands: readonly Command[],
  menus: readonly Menu[],
  { label, group, icon }: CommandItemsOptions = {},
): SearchItem[] {
  const named = new Map(menus.map((m) => [m.id, m.label]));
  return commands
    .filter((c) => !c.quiet)
    .flatMap((c): SearchItem[] => {
      const row: SearchItem = {
        id: c.id,
        label: label?.(c) ?? c.label,
        alias: c.alias,
        description: c.description,
        group:
          c.group === EXAMPLES_TO_INSTALL
            ? EXAMPLES_TO_INSTALL_LABEL
            : (group?.(c) ?? (c.menu === "help" ? "Help" : "Commands")),
        icon: icon?.(c) ?? c.icon ?? "command",
        menu: named.get(c.menu),
        detail: c.meta,
        shortcut: c.shortcut,
        disabled: !isEnabled(c),
        why: c.why,
        first: c.first,
        on: c.on,
        run: c.run,
      };
      if (!c.sub) return [row];
      return c.sub
        .filter((e): e is MenuItem => typeof e === "object" && "run" in e)
        .map((e) => ({
          ...row,
          id: e.id,
          label: label?.(e, c) ?? `${c.label} ${e.label}`,
          alias: e.alias,
          description: e.description,
          disabled: row.disabled || !!e.disabled,
          why: row.disabled ? c.why : e.why,
          run: e.run,
        }));
    });
}

/** What Ctrl K starts with: of `ids`, the app's ways to begin in their order, those that can run now. */
export const firstSteps = (ids: readonly string[], items: readonly SearchItem[]): string[] =>
  ids.filter((id) => items.some((it) => it.id === id && !it.disabled));

/** The line of help for the row `selected` (Search's `footer`) when it is an example of a package you don't have: what
 *  Enter does. Nothing for any other row. */
export function exampleFooter(examples: readonly Example[], selected: SearchItem | undefined): string | undefined {
  if (selected?.group !== EXAMPLES_TO_INSTALL_LABEL) return undefined;
  const e = examples.find((x) => `example:${x.id}` === selected.id && x.source === "index");
  return e && exampleLine(e);
}
