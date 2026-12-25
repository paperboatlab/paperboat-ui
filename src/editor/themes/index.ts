// The editor theme collection (ui-example.html "Editor colours"): Fleet (the default) and Paperboat, each
// following the app's light and dark. A user adds their own as a base plus the colours it changes. themeExtension turns
// a palette into CodeMirror's chrome (drawn to the rebrand: the completion's chosen row is tinted, never a bar beside
// it; an error is a red wavy line, a warning a dotted ink one, each with a shape beside its line) and its syntax
// highlighting.
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import type { Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { fleet } from "./fleet.ts";
import { paperboat } from "./paperboat.ts";
import type { EditorPalette, EditorTheme, ThemeSpec } from "./palette.ts";

export type { EditorPalette, EditorTheme, ThemeSpec } from "./palette.ts";

/** The collection, in the order a picker lists it. */
export const EDITOR_THEMES: readonly EditorTheme[] = [fleet, paperboat];
export const DEFAULT_EDITOR_THEME = "fleet";

const byId = (id: string) => EDITOR_THEMES.find((t) => t.id === id);
const pick = (t: EditorTheme, app: "light" | "dark") => (app === "dark" ? (t.dark ?? t.light) : (t.light ?? t.dark))!;

/** The palette a theme id shows for the app's light or dark; a user's theme starts from its base. */
export function paletteOf(id: string, app: "light" | "dark", custom: Record<string, ThemeSpec> = {}): EditorPalette {
  const own = custom[id];
  if (own) {
    const { base, label: _label, ...colours } = own;
    return { ...pick(byId(base ?? "") ?? fleet, app), ...colours };
  }
  return pick(byId(id) ?? fleet, app);
}

// Built once per palette: HighlightStyle.define mints new CSS classes every call.
const built = new Map<string, Extension>();

export function themeExtension(p: EditorPalette): Extension {
  const key = JSON.stringify(p);
  let ext = built.get(key);
  if (!ext) built.set(key, (ext = buildTheme(p)));
  return ext;
}

function buildTheme(p: EditorPalette): Extension {
  const chrome = EditorView.theme(
    {
      "&": { height: "100%", backgroundColor: p.background, color: p.foreground },
      ".cm-content": { caretColor: p.cursor },
      // opaque: the sticky gutters sit over text scrolled sideways when wrap is off
      ".cm-gutters": { backgroundColor: p.gutter, border: "none", color: p.gutterText },
      ".cm-activeLine": { backgroundColor: p.activeLine },
      ".cm-activeLineGutter": { backgroundColor: "transparent", color: p.foreground },
      ".cm-cursor, .cm-dropCursor": { borderLeftColor: p.cursor, borderLeftWidth: "1.5px" },
      "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
        backgroundColor: p.selection,
      },
      ".cm-selectionMatch": { backgroundColor: "var(--code-match)" },
      ".cm-searchMatch": { backgroundColor: "var(--code-match)", borderRadius: "2px" },
      ".cm-searchMatch.cm-searchMatch-selected": { outline: `1px solid ${p.foreground}` },
      ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor: "var(--code-match)",
        outline: `1px solid ${p.gutterText}`,
      },
      // floating parts: the UI's raised surface, whatever the editor's theme
      ".cm-tooltip": {
        backgroundColor: "var(--surface-raised)",
        border: "1px solid var(--line)",
        color: "var(--text)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-1)",
        fontFamily: "var(--font-sans)",
        fontSize: "12.5px",
      },
      ".cm-tooltip.cm-tooltip-autocomplete": { overflow: "hidden", padding: "4px" },
      ".cm-tooltip-autocomplete > ul": { fontFamily: "var(--font-mono)", fontSize: "12.5px", maxHeight: "16em" },
      ".cm-tooltip-autocomplete > ul > li": { padding: "4px 8px", borderRadius: "5px", lineHeight: "1.5" },
      ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
        backgroundColor: "color-mix(in srgb, var(--accent) var(--tint), transparent)",
        color: "var(--text)",
      },
      ".cm-completionDetail": { color: "var(--text-muted)", fontStyle: "normal", fontSize: "11px", marginLeft: "10px" },
      ".cm-completionMatchedText": { textDecoration: "none", fontWeight: "700" },
      ".cm-completionIcon": { opacity: "0.7", width: "1.2em" },
      ".cm-completionInfo": {
        backgroundColor: "var(--surface-raised)",
        border: "1px solid var(--line)",
        color: "var(--text-muted)",
        padding: "6px 8px",
        borderRadius: "var(--radius-md)",
      },
      ".cm-diagnostic": { padding: "6px 10px", borderLeft: "none", fontFamily: "var(--font-sans)" },
      ".cm-diagnostic-error": { color: "var(--danger-text)" },
      ".cm-lintRange-error": {
        backgroundImage: "none",
        textDecoration: `underline wavy ${p.error}`,
        textUnderlineOffset: "3px",
        textDecorationSkipInk: "none",
      },
      ".cm-lintRange-warning, .cm-lintRange-info": {
        backgroundImage: "none",
        textDecoration: `underline dotted ${p.foreground}`,
        textUnderlineOffset: "3px",
      },
      // the marks beside the lines: a square for a note, a triangle for a warning, a dot for a mistake, centred on the
      // line's first row (a wrapped line's element is several rows tall)
      ".cm-gutter-lint .cm-gutterElement": {
        display: "flex",
        justifyContent: "center",
        alignItems: "start",
        padding: "0",
      },
      ".cm-lint-marker": { content: "normal", width: "8px", height: "8px", marginTop: "calc((1lh - 8px) / 2)" },
      ".cm-lint-marker-info, .cm-lint-marker-hint": {
        content: "normal",
        backgroundColor: p.gutterText,
        borderRadius: "1px",
      },
      ".cm-lint-marker-warning": {
        content: "normal",
        backgroundColor: p.foreground,
        clipPath: "polygon(50% 0, 100% 100%, 0 100%)",
      },
      ".cm-lint-marker-error": { content: "normal", backgroundColor: "var(--danger)", borderRadius: "50%" },
      // in the editor's flow, not CodeMirror's sticky layer (z-index 300): an editor as tall as its text (a notebook
      // cell) would pin its panels over the page. Relative and z-index 1: above the scroller, for Helix's `:` help
      "&.cm-editor .cm-panels": {
        position: "relative",
        zIndex: "1",
        backgroundColor: "var(--surface-raised)",
        color: "var(--text)",
        borderColor: "var(--line)",
      },
      ".cm-panels-top": { borderBottom: "1px solid var(--line)" },
      ".cm-panels-bottom": { borderTop: "1px solid var(--line)" },
      // Vim's and Helix's status line (settings.ts keymapMode), one row on the editor's own surface: the mode, then the
      // `:` line or the keys typed so far (Helix: its position on the right). Helix's status and command panels share the
      // row, a panel of its own (search, lint) goes above it. `&.cm-editor`: above the modes' own styles
      "&.cm-editor .cm-panels-bottom:has(.cm-vim-panel, .cm-hx-status-panel)": {
        backgroundColor: p.background,
        borderTop: `1px solid color-mix(in srgb, ${p.foreground} 14%, transparent)`,
      },
      "&.cm-editor .cm-vim-panel, &.cm-editor .cm-panels-bottom:has(.cm-hx-status-panel)": {
        alignItems: "center",
        font: "var(--size-2xs)/16px var(--font-mono)",
        color: p.gutterText,
      },
      "&.cm-editor .cm-vim-panel": { display: "flex", gap: "12px", padding: "2px 10px", minHeight: "0" },
      // one row however narrow: the mode, "recording @q" and the keys typed shrink with an ellipsis, never wrap
      "&.cm-editor .cm-vim-panel > span, &.cm-editor .cm-vim-panel > div:not(:has(input))": {
        minWidth: "0",
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
      },
      "&.cm-editor .cm-vim-panel > span:first-child + span, &.cm-editor .cm-vim-panel > div:has(input) ~ span": {
        display: "none",
      }, // the spacer; the keys again (`:`) behind the `:` line (not behind "recording @q")
      // Helix: a grid, so the row never wraps (a flex row would, in a pane narrower than its parts): the mode, the `:`
      // line taking the room left, the register, the position. Margins, not a gap: an empty column costs nothing
      "&.cm-editor .cm-panels-bottom:has(.cm-hx-status-panel)": {
        display: "grid",
        gridTemplateColumns: "auto minmax(0, 1fr) auto auto",
      },
      "&.cm-editor .cm-hx-status-panel": { display: "contents" },
      "&.cm-editor .cm-hx-status-panel > span": { order: "2", padding: "2px 0", whiteSpace: "nowrap" }, // placed left to right
      "&.cm-editor .cm-hx-status-panel > span:nth-child(1)": { order: "0", gridColumn: "1", paddingLeft: "10px" },
      "&.cm-editor .cm-hx-status-panel > span:nth-child(2)": { gridColumn: "3", marginLeft: "12px" },
      "&.cm-editor .cm-hx-status-panel > span:nth-child(3)": {
        gridColumn: "4",
        marginLeft: "12px",
        paddingRight: "10px",
      },
      "&.cm-editor .cm-hx-status-panel > span:empty": { display: "none" },
      "&.cm-editor .cm-hx-command-panel": {
        order: "1",
        gridColumn: "2",
        marginLeft: "12px",
        minWidth: "0",
        minHeight: "0",
        padding: "2px 0",
      },
      // Helix's `:` help and completions: a kit card over the whole row, just above it (not Helix's own place, under the
      // `:` and as wide as the room left there, which a narrow pane made wider than the editor)
      "&.cm-editor .cm-hx-command-popup-wrapper": { position: "static" },
      "&.cm-editor .cm-hx-command-popup": {
        position: "absolute",
        left: "0 !important",
        right: "0",
        bottom: "100% !important",
        width: "auto",
        boxSizing: "border-box",
        margin: "0 4px 4px",
        backgroundColor: "var(--surface-raised)",
        color: "var(--text)",
        border: "1px solid var(--line)",
        borderRadius: "var(--radius-md)",
        boxShadow: "var(--shadow-1)",
      },
      "&.cm-editor .cm-hx-command-popup:not(:has(> :not([hidden]):not(:empty)))": { display: "none" },
      "&.cm-editor .cm-hx-command-help": {
        border: "0",
        fontFamily: "var(--font-sans)",
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
      },
      "&.cm-editor .cm-hx-command-autocomplete": {
        padding: "4px 8px",
        gap: "2px 8px",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(10em, 100%), 1fr))",
      },
      "&.cm-editor .cm-panels-bottom:has(.cm-hx-status-panel) > :not(.cm-hx-status-panel, .cm-hx-command-panel)": {
        gridColumn: "1 / -1",
        order: "-1",
      },
      "&.cm-editor .cm-vim-panel > span:first-child, &.cm-editor .cm-hx-status-panel > span:first-child": {
        color: p.foreground,
        fontWeight: "600",
        letterSpacing: "0.04em",
      },
      // the `:` and `/` inputs take the room left, never their own 20 characters (a narrow editor would push the row
      // sideways), and never less than 8 while there is room for them and the `:`
      "&.cm-editor .cm-vim-panel input, &.cm-editor .cm-hx-command-input": {
        font: "inherit",
        color: p.foreground,
        height: "16px",
        padding: "0",
        margin: "0",
        border: "0",
        background: "transparent",
        flex: "1",
        width: "0",
        minWidth: "8ch",
      },
      "&.cm-editor .cm-hx-command-input": { minWidth: "min(8ch, calc(100% - 1ch))" }, // in the narrowest pane, what is left beside the `:`
      "&.cm-editor .cm-vim-panel div": { minWidth: "0" },
      // Vim's `/` hint ("(JavaScript regexp: set pcre)") gives way first, on one line
      "&.cm-editor .cm-vim-panel div > span + span": {
        flex: "0 1 auto",
        minWidth: "0",
        marginLeft: "12px",
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
      },
      // Helix's pending keys: their own width, not its 8em; its position gives way while a command is typed
      "&.cm-editor .cm-hx-command-panel-flex > span:last-child": { minWidth: "0 !important" },
      "&.cm-editor .cm-hx-command-panel-flex > span:first-child": { minWidth: "0", overflow: "clip" }, // clip: never scrolled sideways, off the `:`
      "&.cm-editor .cm-hx-command-panel-flex > span:first-child > span:first-child": {
        flex: "0 1 auto",
        minWidth: "1ch",
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
      }, // "search:" gives way too, a `:` stays
      "&.cm-editor .cm-panels-bottom:has(.cm-hx-command-input) .cm-hx-status-panel > span:last-child": {
        display: "none",
      },
      "&.cm-editor .cm-hx-selected-option": {
        backgroundColor: "color-mix(in srgb, var(--accent) var(--tint), transparent)",
        borderRadius: "var(--radius-sm)",
      },
      // the block cursor of normal mode: the caret's colour, see-through so the letter under it reads
      "&.cm-editor .cm-fat-cursor, &.cm-editor .cm-hx-block-cursor .cm-hx-cursor": {
        background: `color-mix(in srgb, ${p.cursor} 40%, transparent)`,
      },
      "&.cm-editor:not(.cm-focused) .cm-fat-cursor": { background: "none", outline: `1px solid ${p.cursor}` },
    },
    { dark: p.dark },
  );
  return [chrome, syntaxHighlighting(highlightStyleOf(p))];
}

const styles = new Map<string, HighlightStyle>();
/** The palette's syntax highlighting, as the editor draws it (built once per palette: each define mints classes); for
 *  code drawn outside an editor too (highlightRanges). */
export function highlightStyleOf(p: EditorPalette): HighlightStyle {
  const key = JSON.stringify(p);
  let style = styles.get(key);
  if (!style) styles.set(key, (style = defineHighlight(p)));
  return style;
}
function defineHighlight(p: EditorPalette): HighlightStyle {
  return HighlightStyle.define([
    {
      tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment],
      color: p.comment,
      fontStyle: "italic",
    },
    {
      tag: [
        tags.keyword,
        tags.operatorKeyword,
        tags.typeOperator,
        tags.macroName,
        tags.controlKeyword,
        tags.definitionKeyword,
        tags.moduleKeyword,
      ],
      color: p.keyword,
    },
    { tag: [tags.string, tags.character], color: p.string },
    { tag: [tags.special(tags.string), tags.atom, tags.standard(tags.variableName)], color: p.builtin },
    { tag: tags.escape, color: p.escape },
    { tag: [tags.number, tags.bool, tags.null], color: p.number },
    { tag: tags.operator, color: p.operator },
    { tag: [tags.punctuation, tags.bracket, tags.separator], color: p.punctuation },
    { tag: tags.variableName, color: p.foreground },
    { tag: tags.propertyName, color: p.property },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: p.function },
    { tag: tags.typeName, color: p.type },
    {
      tag: [tags.definition(tags.variableName), tags.definition(tags.typeName)],
      color: p.definition,
      fontWeight: "600",
    },
    { tag: [tags.heading], color: p.foreground, fontWeight: "600" },
    { tag: [tags.emphasis], fontStyle: "italic" },
    { tag: [tags.strong], fontWeight: "600" },
    { tag: [tags.link, tags.url], color: p.property, textDecoration: "underline" },
    { tag: tags.invalid, color: p.error },
  ]);
}
