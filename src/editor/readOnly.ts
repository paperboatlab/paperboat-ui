// A read-only editor (an opened example, a file the app won't let you change): the text can be looked at and moved
// through, never changed. Every key that doesn't change the text works in each of the keys' modes: the motions,
// selections and visual mode, search, yank (copy) and scrolling. Every key that would change it is stopped, and
// the editor says so in a short hint (READ_ONLY_HINT) in its corner.
//
// It isn't CodeMirror's `editable(false)`: that takes the focus, so no key reaches the editor at all (julix#234).
// `EditorState.readOnly` is set in every mode (the apps read it), but alone it isn't enough: Vim would honour it by
// changing nothing, silently, and by stopping half way through a command, Helix ignores it, and CodeMirror drops the
// browser's typing in a read-only state, which Helix's `f`, `t` and `r` take their letter from. So the text is guarded
// where it changes, whichever key asks:
// - a transaction that changes the text goes on without the change (the app's own `reload` apart: the file read
//   again from disk);
// - Vim's insert and replace modes are left at once, and Helix's insert mode never starts;
// - Vim is not told the editor is read-only (it sees the same view, with the flag off), so its commands run to the end
//   and the filter says the hint; Helix's `f`, `t` and `r` get their letter from the editor, as CodeMirror would give it;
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

/** Helix's keys that indent: the commands they run turn themselves away in a read-only state, and say nothing. */
const HELIX_INDENT_KEYS = [">", "<", "="];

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

/** Helix's indent keys: they say the hint, and the mode never sees them. */
const indentKeys = (mode: keyof typeof UNDO_KEYS, hint: () => void): readonly KeyBinding[] =>
  (mode === "helix" ? HELIX_INDENT_KEYS : []).map((key) => ({
    key,
    scope: SCOPE,
    run: () => {
      hint();
      return true;
    },
  }));

/** `view` as Vim is shown it: the same, its state without the read-only flag. */
function hideReadOnly(view: EditorView): EditorView {
  const forward = <T extends object>(target: T, own: (key: string | symbol) => unknown): T =>
    new Proxy(target, {
      get(t, key) {
        const mine = own(key);
        if (mine !== undefined) return mine;
        const value = Reflect.get(t, key, t);
        return typeof value === "function" ? value.bind(t) : value;
      },
    });
  return forward(view, (key) =>
    key === "state" ? forward(view.state, (k) => (k === "readOnly" ? false : undefined)) : undefined,
  );
}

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
  // vim is shown the view without the flag (the adapter keeps the view it was made with in `cm6`)
  const adapter = (c: object) => c as unknown as { cm6: EditorView };
  let real: EditorView | undefined;
  const attach = () => {
    const now = view && mode === "vim" ? getCM(view) : null;
    if (now === cm) return;
    if (cm && real) {
      cm.off("vim-mode-change", onMode);
      adapter(cm).cm6 = real;
    }
    cm = now;
    if (cm) {
      cm.on("vim-mode-change", onMode);
      real = adapter(cm).cm6;
      adapter(cm).cm6 = hideReadOnly(real);
    }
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
    EditorState.readOnly.of(true),
    EditorView.contentAttributes.of({ "aria-readonly": "true" }),
    // standard keys: typing, pasting, cutting and dropping reach the text through the browser, which CodeMirror turns
    // away. (Vim and Helix don't type in their normal modes.)
    mode === "standard"
      ? EditorView.domEventHandlers({
          beforeinput: () => void say(),
          paste: () => void say(),
          cut: () => void say(),
          drop: () => void say(),
        })
      : [],
    // Helix's `f`, `t` and `r` take their letter as typed text, which CodeMirror drops in a read-only state: the
    // letter goes to the input handlers as CodeMirror would give it (what they would insert is stopped by the filter)
    mode === "helix"
      ? EditorView.domEventHandlers({
          beforeinput: (e, v) => {
            if (e.inputType !== "insertText" || !e.data) return false;
            e.preventDefault();
            const text = e.data;
            const { from, to } = v.state.selection.main;
            const insert = () => v.state.update({ changes: { from, to, insert: text }, userEvent: "input.type" });
            v.state.facet(EditorView.inputHandler).some((h) => h(v, from, to, text, insert));
            return true;
          },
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
          if (cm && real) {
            cm.off("vim-mode-change", onMode);
            adapter(cm).cm6 = real;
          }
          hint?.destroy();
          view = hint = undefined;
        },
      };
    }),
    keymap.of([...undoKeys(mode, say), ...indentKeys(mode, say)]),
    // ahead of the mode's own keys, as the app's are
    Prec.highest(EditorView.domEventHandlers({ keydown: (e, v) => runScopeHandlers(v, e, SCOPE) })),
  ];
}
