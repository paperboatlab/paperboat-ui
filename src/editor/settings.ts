// The editor's settings (kept in the config file by useEditorSettings) and the keys' modes: Standard,
// Vim (@replit/codemirror-vim) or Helix (codemirror-helix), each with its status line under the code.
import { Facet, type Extension } from "@codemirror/state";
import type { Command, EditorView } from "@codemirror/view";
import { vim, Vim } from "@replit/codemirror-vim";
import { helix, commands as helixCommands } from "codemirror-helix";
import type { Command as AppCommand } from "../commands/commands.ts";
import { withKitWords } from "../commands/commandWords.ts";
import type { ThemeSpec } from "./themes/index.ts";
import { KEYMAP_CHOICES } from "../settings/editorChoices.ts";

export type EditorSettings = {
  /** A theme of the collection (fleet, paperboat) or one of the user's `themes`. */
  theme: string;
  fontSize: number;
  font: "mono" | "system" | "serif"; // "mono": the kit's code face; a value an older kit stored falls back to it
  lineHeight: number;
  tabSize: number;
  wrap: boolean;
  autocomplete: boolean;
  brackets: boolean;
  lint: boolean;
  /** The keys: Standard, or Vim's or Helix's modes. */
  keymap: "standard" | "vim" | "helix";
  /** A file opened only to look at it shows in the strip's one preview tab (openTab); off: every open is kept. */
  previewTabs: boolean;
  /** The user's own themes: a base and the colours it changes. */
  themes?: Record<string, ThemeSpec>;
};

export const DEFAULT_EDITOR_SETTINGS: EditorSettings = {
  theme: "fleet",
  fontSize: 12.5,
  font: "mono",
  lineHeight: 20,
  tabSize: 4,
  wrap: false,
  autocomplete: true,
  brackets: true,
  lint: true,
  keymap: "standard",
  previewTabs: true,
};

/** The app's Save (its Mod-s key), which `:w` runs. */
export const saveKey = Facet.define<Command, Command | undefined>({ combine: (v) => v[0] });
const save = (view: EditorView) => view.state.facet(saveKey)?.(view) ?? false;
Vim.defineEx("write", "w", (cm) => {
  save(cm.cm6!);
}); // Vim's ex commands are global: the view comes with the call

/** The keys of `mode`: nothing for Standard, else the mode and its status line (NORMAL, INSERT…, the `:` line). */
export const keymapMode = (mode: EditorSettings["keymap"]): Extension =>
  mode === "vim"
    ? vim({ status: true })
    : mode === "helix"
      ? [
          helix(),
          helixCommands.of([
            {
              name: "write",
              aliases: ["w"],
              help: "Save the file",
              handler: (view) => (save(view) ? undefined : { message: "Nothing to save here", error: true }),
            },
          ]),
        ]
      : [];

/** The editor's keys, as Settings › Editor › Keys and the Edit menu (editorKeyCommands) offer them. */
export const KEYMAPS: readonly { value: EditorSettings["keymap"]; label: string; meta: string }[] = KEYMAP_CHOICES;

/**
 * Keys: Standard, Vim and Helix as commands, the chosen one checked: in the app's `menu` (Edit) and in the command
 * search, where "vim" or "helix" finds them. Settings › Editor › Keys is the same choice, in the same file.
 */
export const editorKeyCommands = (
  settings: EditorSettings,
  onSettings: (next: EditorSettings) => void,
  menu = "edit",
  group = "keys",
): AppCommand[] =>
  KEYMAPS.map((k) =>
    withKitWords({
      from: "kit" as const,
      id: `editor.keys.${k.value}`,
      label: `Editor keys: ${k.label}`,
      menu,
      group,
      checked: settings.keymap === k.value,
      run: () => {
        if (settings.keymap !== k.value) onSettings({ ...settings, keymap: k.value });
      },
    }),
  );
