// A read-only editor (an opened example, a file the app won't let you change): the text can be looked at and moved
// through, never changed. Every key that doesn't change the text works in each of the keys' modes: the motions,
// selections and visual mode, search, yank (copy) and scrolling. Every key that would change it is stopped, and
// the editor says so in a short hint (READ_ONLY_HINT) in its corner.
//
// It isn't CodeMirror's `editable(false)`: that takes the focus, so no key reaches the editor at all (julix#234).
// `EditorState.readOnly` is set in Standard (the apps read it) but not for Vim and Helix: Vim honours it by changing
// nothing, silently, and Helix's `f`, `t` and `r` take their letter through an input handler that CodeMirror doesn't
// run in a read-only state. So the text is guarded where it changes, whichever key asks:
// - a transaction that changes the text goes on without the change (the app's own `reload` apart: the file read
//   again from disk);
// - Vim's insert and replace modes are left at once, and Helix's insert mode never starts;
// - the browser's own typing, pasting and cutting, and undo and redo (there is nothing to undo) are named in the hint.
import { EditorState, type Extension, Prec, type StateEffect, type Transaction } from "@codemirror/state";
import { EditorView, type KeyBinding, keymap, runScopeHandlers, ViewPlugin } from "@codemirror/view";
import { getCM, Vim } from "@replit/codemirror-vim";
import { resetMode as helixNormal } from "codemirror-helix";

/** What the hint says when a key that edits is pressed in a read-only editor. */
export const READ_ONLY_HINT = "Read-only: save a copy to edit";

/** How long the hint stays. */
export const HINT_MS = 2400;

/** The keys that undo or redo, in each of the keys' modes (their own, when no operator or search is half typed). */
const UNDO_KEYS = {
  standard: ["Mod-z", "Mod-y", "Mod-Shift-z"],
  vim: ["u", "Ctrl-r"],
  helix: ["u", "U"],
} as const;

/** Helix's mode effects share one type; its value says which mode (`type`: 0 Normal, 1 Insert, 4 Select). */
const HELIX_INSERT = 1;
const isHelixInsert = (e: StateEffect<unknown>) =>
  // the effect's type is CodeMirror's, not in its typings: the same type as the (exported) effect to Normal
  (e as { type?: unknown }).type === (helixNormal as { type?: unknown }).type &&
  (e.value as { type?: number } | undefined)?.type === HELIX_INSERT;

/** The text may change from outside: the app showing the file read again from disk. */
const fromOutside = (tr: Transaction) => tr.isUserEvent("reload");

/** The hint's chip in the editor's corner: `show()` brings it on, and it goes after HINT_MS. */
class Hint {
  readonly chip = document.createElement("div");
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(view: EditorView) {
    this.chip.className = "pb-readonly-hint";
    // read out when it comes on, but no `status` role: an app's own status regions (its tests too) stay the only ones
    this.chip.setAttribute("aria-live", "polite");
    view.dom.append(this.chip);
  }
  show() {
    this.chip.textContent = ""; // set again each time, for a screen reader to read it each time
    this.chip.textContent = READ_ONLY_HINT;
    this.chip.classList.add("on");
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.chip.classList.remove("on"), HINT_MS);
  }
  destroy() {
    clearTimeout(this.timer);
    this.chip.remove();
  }
}

const hintStyle = EditorView.baseTheme({
  ".pb-readonly-hint": {
    position: "absolute",
    top: "6px",
    right: "14px",
    zIndex: "10",
    maxWidth: "calc(100% - 28px)",
    padding: "2px 8px",
    font: "var(--size-meta) var(--font-mono)",
    color: "var(--text)",
    background: "var(--surface-raised)",
    border: "1px solid var(--line-strong)",
    borderRadius: "var(--radius-md)",
    pointerEvents: "none",
    opacity: "0",
    transition: "opacity var(--motion)",
  },
  ".pb-readonly-hint.on": { opacity: "1" },
});

/** Whether Vim has a command half typed (an operator, a count, `f` waiting for its letter…), so the next key is its. */
const vimPending = (view: EditorView) => {
  const i = getCM(view)?.state.vim?.inputState;
  return !!i && (!!i.operator || !!i.motion || i.keyBuffer.length > 0 || i.prefixRepeat.length > 0);
};

/** The undo and redo keys of `mode`; they say the hint (there is nothing for them to undo). */
const undoKeys = (mode: keyof typeof UNDO_KEYS, hint: () => void): readonly KeyBinding[] =>
  UNDO_KEYS[mode].map((key) => ({
    key,
    scope: SCOPE,
    run: (view) => {
      if (mode === "vim" && vimPending(view)) return false;
      hint();
      return true;
    },
  }));

const SCOPE = "pb-readonly";

/**
 * The extension of a read-only editor. `mode` is the editor's keys (`settings.keymap`): which keys undo and redo
 * depends on it, and Vim's insert modes are left.
 */
export function readOnlyKeys(mode: keyof typeof UNDO_KEYS): Extension {
  let view: EditorView | undefined;
  let hint: Hint | undefined;
  const say = () => hint?.show();
  // vim: insert and replace modes are left as soon as they start (what types in them can't change the text)
  let cm: ReturnType<typeof getCM> = null;
  const onMode = (e: { mode?: string }) => {
    if (e.mode !== "insert" && e.mode !== "replace") return;
    const now = cm;
    queueMicrotask(() => {
      // after Vim has finished entering it
      if (!now?.state.vim) return;
      Vim.exitInsertMode(now as Parameters<typeof Vim.exitInsertMode>[0], true);
      say();
    });
  };
  const attach = () => {
    const now = view && mode === "vim" ? getCM(view) : null;
    if (now === cm) return;
    cm?.off("vim-mode-change", onMode);
    cm = now;
    cm?.on("vim-mode-change", onMode);
  };
  return [
    // the guard is a filter: it sees every transaction, from a key, a paste, a drop or the browser's own typing
    EditorState.transactionFilter.of((tr) => {
      const insert = tr.effects.some(isHelixInsert);
      if ((!tr.docChanged || fromOutside(tr)) && !insert) return tr;
      say();
      // what the key was waiting for (Helix's `r` and its letter) is done with: the transaction goes on without its
      // changes, and without the insert mode; a selection it set stays only where the text is the same
      return {
        effects: tr.effects.filter((e) => !isHelixInsert(e)),
        selection: tr.docChanged ? undefined : tr.newSelection,
        scrollIntoView: tr.scrollIntoView,
      };
    }),
    // Vim and Helix go without the flag: Vim honours it by changing nothing and saying nothing, and Helix takes the
    // letter of its `f`, `t` and `r` through an input handler, which CodeMirror doesn't run in a read-only state
    mode === "standard" ? EditorState.readOnly.of(true) : [],
    EditorView.contentAttributes.of({ "aria-readonly": "true" }),
    // standard keys: typing, pasting, cutting and dropping reach the text through the browser, which CodeMirror turns
    // away. (Vim and Helix don't type in their normal modes, and Helix's `f` takes its letter through the same event.)
    mode === "standard"
      ? EditorView.domEventHandlers({
          beforeinput: () => void say(),
          paste: () => void say(),
          cut: () => void say(),
          drop: () => void say(),
        })
      : [],
    hintStyle,
    ViewPlugin.define((v) => {
      view = v;
      hint = new Hint(v);
      attach();
      return {
        update: attach, // Vim may be chosen after the editor opens
        destroy() {
          cm?.off("vim-mode-change", onMode);
          hint?.destroy();
          view = hint = undefined;
        },
      };
    }),
    keymap.of(undoKeys(mode, say)),
    // ahead of the mode's own keys, as the app's are
    Prec.highest(EditorView.domEventHandlers({ keydown: (e, v) => runScopeHandlers(v, e, SCOPE) })),
  ];
}
