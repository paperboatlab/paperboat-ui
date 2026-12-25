// The code editor (brand.html §14): CodeMirror 6 with a theme from the collection (themes/), the user's
// settings, a language from lang/ (its grammar, and its lint and completion through the app's runtime
// session when it has one), find (Ctrl+F, docked at the top), a git gutter and the cursor readout.
// From the legacy kit's CodeEditor; the app no longer passes a grammar or a linter, only a language.
// The keys are Standard, Vim's or Helix's (settings.keymap): the mode goes ahead of the other keymaps,
// the app's own keys (`keys`) ahead of the mode, and `:w` runs the app's Save (its Mod-s key).
import { useEffect, useLayoutEffect, useRef } from "react";
import { Compartment, EditorState, Prec, Transaction, type Extension, type StateEffect } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  dropCursor,
  rectangularSelection,
  crosshairCursor,
  runScopeHandlers,
  type KeyBinding,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyField,
  historyKeymap,
  indentWithTab,
  isolateHistory,
} from "@codemirror/commands";
import { bracketMatching, indentOnInput } from "@codemirror/language";
import { linter, lintGutter, type Diagnostic } from "@codemirror/lint";
import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  completionStatus,
  type CompletionSource,
} from "@codemirror/autocomplete";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { abbreviationSource, expandAbbreviation } from "./abbreviations.ts";
import { gitGutter } from "./gitGutter.ts";
import { endingsFrom, fileText, lineEndings } from "./lineEndings.ts";
import { completionOf } from "./completion.ts";
import type { Language, Session } from "./language.ts";
import { paletteOf, themeExtension } from "./themes/index.ts";
import { readOnlyKeys } from "./readOnly.ts";
import { spokenMarks } from "./spokenMarks.ts";
import { keptSelection, keymapMode, saveKey, type EditorSettings } from "./settings.ts";
import type { DocStates } from "./history.ts";

export { DEFAULT_EDITOR_SETTINGS, type EditorSettings } from "./settings.ts";

const FONTS: Record<EditorSettings["font"], string> = {
  mono: "var(--font-mono)",
  system: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  serif: "ui-serif, Georgia, Cambria, serif",
};

const geometry = (s: EditorSettings) =>
  EditorView.theme({
    ".cm-scroller": { fontFamily: FONTS[s.font], fontSize: `${s.fontSize}px`, lineHeight: `${s.lineHeight}px` },
    ".cm-content": { padding: "6px 0" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 12px" },
  });

/** Tab: take the completion on offer, else turn a `\name` before the cursor into its symbol; else it indents. */
const tabKey = (language: Language): Extension => {
  const table = language.abbreviations?.();
  return Prec.high(
    keymap.of([
      {
        key: "Tab",
        run: (view) =>
          (completionStatus(view.state) === "active" && acceptCompletion(view)) ||
          (!!table && expandAbbreviation(view, table)),
      },
    ]),
  );
};

/** Shift with Caps Lock on types a small letter, and CodeMirror tries Ctrl Z for a small `z` before it looks at Shift. So a
 *  letter with Ctrl and Shift held is made the capital it is without Caps Lock, before a mode or a keymap reads it. */
const capsLockShift = EditorView.domEventObservers({
  keydown: (e) => {
    if (e.shiftKey && (e.ctrlKey || e.metaKey) && /^[a-z]$/.test(e.key))
      Object.defineProperty(e, "key", { value: e.key.toUpperCase() });
  },
});

/** The app's keys run first, ahead of a mode that would take them (vim's own keydown handler included). */
const appKeysFirst = Prec.highest(
  EditorView.domEventHandlers({ keydown: (e, view) => runScopeHandlers(view, e, "pb-app") }),
);

/** The language's lint, as CodeMirror diagnostics; quiet while the code is being typed (400 ms). */
const lintOf = (language: Language, session?: Session): Extension =>
  language.lint
    ? [
        lintGutter(),
        spokenMarks,
        linter(
          async (view): Promise<Diagnostic[]> => {
            try {
              return await language.lint!(view.state.doc.toString(), session);
            } catch {
              return []; // the runtime went away mid-request: no marks rather than stale ones
            }
          },
          { delay: 400 },
        ),
      ]
    : [];

export type EditorPos = { line: number; col: number; selected: number };

export type EditorProps = {
  value: string;
  /** The text as the file holds it: its lines end as `value`'s did, and a new one as most of them. */
  onChange?: (value: string) => void;
  /** The file's language (`languageFor(name)`); read at mount. */
  language: Language;
  /** The runtime session that lints and completes it, when one runs; may come and go. */
  session?: Session;
  settings: EditorSettings;
  appTheme: "light" | "dark";
  ariaLabel: string;
  /** Keys above the defaults (run cell…); read at mount, so bind through refs. */
  keys?: readonly KeyBinding[];
  /** The app's own completion sources (Simplicial's block names, say), beside the language's. */
  completions?: readonly CompletionSource[];
  /** Anything else of the app's; reconfigured when it changes identity (memoise it). */
  extra?: Extension;
  /** HEAD's copy of this file for the git gutter; null when untracked or outside a repository. */
  base?: string | null;
  /** The text can be looked at and moved through, never changed: every key that doesn't edit works in each of the keys'
   *  modes (motions, selections, search, yank, scrolling), the ones that do are stopped with a hint (readOnly.ts). */
  readOnly?: boolean;
  onPos?: (pos: EditorPos) => void;
  onView?: (view: EditorView | null) => void;
  /** The file's path: with `states`, its history, selection and scroll are kept when the editor unmounts and come
   *  back on the next mount of the same path (a tab shown again). */
  path?: string;
  /** The window's kept states (`new DocStates()`, one for the tab strip). */
  states?: DocStates;
};

/** What the editor leaves in `DocStates`: CodeMirror's own JSON (history included) and the scroll (CodeMirror's
 *  snapshot, applied once the new view has measured its lines, so a long file's scroll isn't cut short). */
type KeptView = { json: unknown; scroll: StateEffect<unknown> };

/** Steps kept per file (CodeMirror's default is 100). */
const DEPTH = 200;

/** The text changed from elsewhere (git, another editor, the disk read again) as one step of its own, tagged
 *  `reload`: Ctrl Z goes back to what was there. Only the part that differs is replaced, so the caret stays when
 *  it is outside it. `text` is the file's, line endings and all: they are taken too. Returns whether anything
 *  changed. */
export function reloadText(view: EditorView, text: string): boolean {
  const spec = reloadSpec(view.state, text);
  if (!spec) return false;
  view.dispatch(spec);
  return true;
}

function reloadSpec(state: EditorState, text: string) {
  if (fileText(state) === text) return null;
  const old = state.doc.toString();
  const next = text.replace(/\r\n?/g, "\n"); // as the document counts its lines
  const effects = endingsFrom(text);
  const reload = Transaction.userEvent.of("reload");
  // the same lines ending another way: nothing to see, so no step for Ctrl Z
  if (old === next) return { effects, annotations: [reload, Transaction.addToHistory.of(false)] };
  let a = 0;
  const n = Math.min(old.length, next.length);
  while (a < n && old.charCodeAt(a) === next.charCodeAt(a)) a++;
  let b = 0;
  while (b < n - a && old.charCodeAt(old.length - 1 - b) === next.charCodeAt(next.length - 1 - b)) b++;
  return {
    changes: { from: a, to: old.length - b, insert: next.slice(a, next.length - b) },
    effects,
    annotations: [reload, isolateHistory.of("full" as const)],
  };
}

const posOf = (state: EditorState): EditorPos => {
  const sel = state.selection.main;
  const line = state.doc.lineAt(sel.head);
  return { line: line.number, col: sel.head - line.from + 1, selected: sel.to - sel.from };
};

/** One document; remount (`key`) for another. `value` is the initial text, then the editor owns it (a change from
 *  elsewhere while it shows goes in with `reloadText`). With `path` and `states` its history outlives the mount. */
export function Editor({
  value,
  onChange,
  language,
  session,
  settings,
  appTheme,
  ariaLabel,
  keys,
  completions,
  extra,
  base,
  readOnly,
  onPos,
  onView,
  path,
  states,
}: EditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // the scroll as the editor leaves: read while it is still on the page (an unmount's effects run after it is gone)
  const leftAt = useRef<StateEffect<unknown> | null>(null);
  useLayoutEffect(
    () => () => {
      leftAt.current = view.current?.scrollSnapshot() ?? null;
    },
    [],
  );
  const change = useRef(onChange);
  change.current = onChange;
  const pos = useRef(onPos);
  pos.current = onPos;
  const c = useRef({
    theme: new Compartment(),
    font: new Compartment(),
    wrap: new Compartment(),
    tab: new Compartment(),
    auto: new Compartment(),
    brackets: new Compartment(),
    lint: new Compartment(),
    git: new Compartment(),
    extra: new Compartment(),
    readOnly: new Compartment(),
    mode: new Compartment(),
  }).current;

  const themeExt = () => themeExtension(paletteOf(settings.theme, appTheme, settings.themes));
  const autoExt = () => {
    const table = language.abbreviations?.();
    const sources = [
      table && abbreviationSource(table),
      completionOf(language, session),
      ...(completions ?? []),
    ].filter((s): s is CompletionSource => !!s);
    return settings.autocomplete && sources.length
      ? autocompletion({ override: sources, activateOnTyping: true, icons: true })
      : [];
  };
  const bracketExt = () => (settings.brackets ? [bracketMatching(), closeBrackets()] : []);
  const lintExt = () => (settings.lint ? lintOf(language, session) : []);
  const gitExt = () => (base != null ? gitGutter(base) : []);
  const readOnlyExt = () => (readOnly ? readOnlyKeys(settings.keymap) : []);

  useEffect(() => {
    const extensions: Extension[] = [
      c.mode.of(keymapMode(settings.keymap)), // first: ahead of the keymaps below
      capsLockShift,
      appKeysFirst,
      keymap.of((keys ?? []).map((k) => ({ ...k, scope: "pb-app" }))),
      saveKey.of(keys?.find((k) => k.key === "Mod-s")?.run ?? (() => false)),
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history({ minDepth: DEPTH }),
      // several cursors (Ctrl D, Ctrl Alt ↓, Ctrl Shift L, Alt drag, Vim's block): off, CodeMirror keeps one
      EditorState.allowMultipleSelections.of(true),
      drawSelection(),
      dropCursor(),
      rectangularSelection(),
      crosshairCursor(),
      indentOnInput(),
      highlightSelectionMatches(),
      search({ top: true }),
      tabKey(language),
      keymap.of([
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        indentWithTab,
        ...closeBracketsKeymap,
        ...completionKeymap,
      ]),
      language.grammar(),
      c.theme.of(themeExt()),
      c.font.of(geometry(settings)),
      c.wrap.of(settings.wrap ? EditorView.lineWrapping : []),
      c.tab.of(EditorState.tabSize.of(settings.tabSize)),
      c.auto.of(autoExt()),
      c.brackets.of(bracketExt()),
      c.lint.of(lintExt()),
      c.git.of(gitExt()),
      c.extra.of(extra ?? []),
      c.readOnly.of(readOnlyExt()),
      EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) change.current?.(fileText(u.state));
        if (u.docChanged || u.selectionSet) pos.current?.(posOf(u.state));
      }),
    ];
    // the history kept for this path: as it was when the text is the same, else with the change as one more step
    const kept = path && states ? states.take<KeptView>(path, value) : undefined;
    const fresh = () => EditorState.create({ doc: value, extensions: [...extensions, lineEndings(value)] });
    let state: EditorState;
    try {
      state = kept
        ? EditorState.fromJSON(
            kept.data.json,
            { extensions: [...extensions, lineEndings(kept.text)] },
            { history: historyField },
          )
        : fresh();
    } catch {
      state = fresh(); // a kept state that no longer reads: start afresh
    }
    if (kept && !kept.same) {
      const spec = reloadSpec(state, value);
      if (spec) state = state.update(spec).state;
    }
    const instance = new EditorView({ state, parent: host.current! });
    view.current = instance;
    // the scroll as it was left, once the view has laid out its lines (sooner, a long file's is cut short)
    // until then it is still the scroll to keep (React's StrictMode unmounts a new view at once, before it applies)
    let scroll = kept?.same ? kept.data.scroll : undefined;
    if (scroll)
      requestAnimationFrame(() => {
        if (view.current === instance && scroll) instance.dispatch({ effects: scroll });
        scroll = undefined;
      });
    onView?.(instance);
    pos.current?.(posOf(instance.state));
    // live in the store while it shows: a rename moves it, a trash means it keeps nothing when it unmounts
    const detach =
      path && states
        ? states.attach(path, () => ({
            text: fileText(instance.state),
            data: {
              json: {
                ...instance.state.toJSON({ history: historyField }),
                selection: keptSelection(instance.state).toJSON(),
              },
              scroll: scroll ?? leftAt.current ?? instance.scrollSnapshot(),
            } satisfies KeptView,
          }))
        : undefined;
    return () => {
      detach?.();
      onView?.(null);
      instance.destroy();
      view.current = null;
    };
    // One document per mount: the caller remounts with `key` for another file.
  }, []);

  useEffect(() => {
    view.current?.dispatch({
      effects: [
        c.theme.reconfigure(themeExt()),
        c.font.reconfigure(geometry(settings)),
        c.wrap.reconfigure(settings.wrap ? EditorView.lineWrapping : []),
        c.tab.reconfigure(EditorState.tabSize.of(settings.tabSize)),
        c.auto.reconfigure(autoExt()),
        c.brackets.reconfigure(bracketExt()),
        c.lint.reconfigure(lintExt()),
      ],
    });
  }, [settings, appTheme, session]);

  // its own effect: a new mode starts afresh (in normal mode), so only a change of keys rebuilds it
  useEffect(() => {
    view.current?.dispatch({ effects: c.mode.reconfigure(keymapMode(settings.keymap)) });
  }, [settings.keymap]);
  useEffect(() => {
    view.current?.dispatch({ effects: c.git.reconfigure(gitExt()) });
  }, [base]);
  useEffect(() => {
    view.current?.dispatch({ effects: c.extra.reconfigure(extra ?? []) });
  }, [extra]);
  useEffect(() => {
    view.current?.dispatch({ effects: c.readOnly.reconfigure(readOnlyExt()) });
  }, [readOnly, settings.keymap]); // which keys undo and redo is the mode's

  return <div className="pb-editor" ref={host} />;
}
