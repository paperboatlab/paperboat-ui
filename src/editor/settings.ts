// The editor's settings (kept in the config file by useEditorSettings) and the keys' modes: Standard,
// Vim (@replit/codemirror-vim) or Helix (codemirror-helix), each with its status line under the code.
import {
  EditorSelection,
  EditorState,
  Facet,
  findClusterBreak,
  type Extension,
  type SelectionRange,
  type Text,
} from "@codemirror/state";
import { type Command, type EditorView, ViewPlugin } from "@codemirror/view";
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

// Helix's cursor is a selection of one letter. Left behind under other keys, the next letter typed replaces it
// (paperboat-ui#766), and codemirror-helix puts its cursor on the first letter whenever its keys come.
const helixOn = Facet.define<true, boolean>({ combine: (v) => v.length > 0 });

/** Where the letter (an emoji, a line's end) at `pos` ends. */
const afterLetter = (doc: Text, pos: number) => {
  const line = doc.lineAt(pos);
  return pos === line.to ? pos + 1 : line.from + findClusterBreak(line.text, pos - line.from);
};

const eachRange = (s: EditorSelection, f: (r: SelectionRange) => SelectionRange) =>
  EditorSelection.create(s.ranges.map(f), s.mainIndex);

/** Helix's cursors, a letter each, as carets; a longer selection as it is. */
const asCarets = (s: EditorSelection, doc: Text) =>
  eachRange(s, (r) => (!r.empty && r.to === afterLetter(doc, r.from) ? EditorSelection.cursor(r.from) : r));

/** As Helix goes. */
const caretsAfterHelix = EditorState.transactionFilter.of((tr) =>
  tr.reconfigured && !tr.state.facet(helixOn)
    ? [tr, { selection: asCarets(tr.newSelection, tr.newDoc), sequential: true }]
    : tr,
);

/** The selection to keep for an editor's next mount, which may have other keys. */
export const keptSelection = (state: EditorState) =>
  state.facet(helixOn) ? asCarets(state.selection, state.doc) : state.selection;

/** As Helix comes: what was selected stays so, a caret as Helix's cursor on the letter after it. Helix's own plugin,
 *  ahead of this one, queues its jump to the first letter; this one's turn is next. One for each `helix()`: the editor
 *  sets its keys again as it mounts, and that queues a second jump. */
const keepSelection = () =>
  ViewPlugin.define((view) => {
    let was = view.state.selection;
    setTimeout(() => {
      const { doc } = view.state;
      const cursor = (r: SelectionRange) =>
        r.empty && r.from < doc.length ? EditorSelection.range(afterLetter(doc, r.from), r.from) : r;
      // Helix may be gone again already: then what was selected, as it was
      view.dispatch({ selection: view.state.facet(helixOn) ? eachRange(was, cursor) : was });
    });
    return {
      update: (u) => {
        if (u.docChanged) was = was.map(u.changes);
      },
    };
  });

/** codemirror-helix shows the box of its `:` help and completions, empty, until it first fills or hides it: hidden
 *  from the start. Not by CSS: a `:has()` on what the box holds restyles the whole window at every change. */
const helixBoxHidden = ViewPlugin.define((view) => {
  view.requestMeasure({
    read: () => view.dom.querySelector<HTMLElement>(".cm-hx-command-popup"),
    write: (box) => {
      if (box && !box.textContent) box.hidden = true;
    },
  });
  return {};
});

/** The keys of `mode`: nothing for Standard, else the mode and its status line (NORMAL, INSERT…, the `:` line). */
export const keymapMode = (mode: EditorSettings["keymap"]): Extension =>
  mode === "vim"
    ? vim({ status: true })
    : mode === "helix"
      ? [
          helix(),
          helixOn.of(true),
          caretsAfterHelix,
          keepSelection(),
          helixBoxHidden,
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
