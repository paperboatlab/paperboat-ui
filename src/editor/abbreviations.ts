// A language's `\name` abbreviations (Julia's \alpha → α, \:smile: → 😄): Tab turns the name before the cursor
// into its symbol, as Julia's REPL does, and typing `\al` offers the names that start so. Both work with no
// runtime session, so Unicode can be typed before Julia starts.
import type { CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import { EditorSelection } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

export type Abbreviations = ReadonlyMap<string, string>;

/** The table from "name<Tab>symbol" lines. */
export const parseAbbreviations = (lines: string): Abbreviations =>
  new Map(
    lines
      .split("\n")
      .filter(Boolean)
      .map((l) => {
        const t = l.indexOf("\t");
        return [l.slice(0, t), l.slice(t + 1)] as const;
      }),
  );

/** The `\name` that ends at `pos`, with where it starts; null when there is none. */
export function abbreviationAt(text: string, pos: number): { from: number; name: string } | null {
  const m = /\\[^\s\\"'`[\]{},;]*$/u.exec(text.slice(Math.max(0, pos - 64), pos));
  return m ? { from: pos - m[0].length, name: m[0] } : null;
}

/** Tab: the name before each cursor becomes its symbol. False when no cursor has one (Tab indents instead). */
export function expandAbbreviation(view: EditorView, table: Abbreviations): boolean {
  const { state } = view;
  let expanded = false;
  const spec = state.changeByRange((range) => {
    const line = state.doc.lineAt(range.head);
    const at = range.empty ? abbreviationAt(line.text, range.head - line.from) : null;
    const symbol = at && table.get(at.name);
    if (!at || !symbol) return { range };
    expanded = true;
    const from = line.from + at.from;
    return { changes: { from, to: range.head, insert: symbol }, range: EditorSelection.cursor(from + symbol.length) };
  });
  if (expanded) view.dispatch({ ...spec, userEvent: "input.complete" });
  return expanded;
}

const LIMIT = 200;

/** The names that start with what was typed after `\` (two characters at least: `\n` in a string asks nothing), each shown with its symbol. */
export const abbreviationSource =
  (table: Abbreviations) =>
  (ctx: CompletionContext): CompletionResult | null => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const at = abbreviationAt(line.text, ctx.pos - line.from);
    if (!at || (at.name.length < 3 && !ctx.explicit)) return null;
    const options = [];
    for (const [name, symbol] of table) {
      if (!name.startsWith(at.name)) continue;
      options.push({ label: name, detail: symbol, apply: symbol, type: "constant" });
      if (options.length >= LIMIT) break;
    }
    return options.length ? { from: line.from + at.from, options, filter: false } : null;
  };
