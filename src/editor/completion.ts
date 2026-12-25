// The language's completion as a CodeMirror source: what is typed asks the runtime (through the app's
// session), with only the statement up to the cursor, not the whole file.
import type { CompletionContext, CompletionSource } from "@codemirror/autocomplete";
import { completionText, type Language, type Session } from "./language.ts";

const KIND: Record<string, string> = {
  function: "function",
  variable: "variable",
  keyword: "keyword",
  type: "type",
  module: "namespace", // CodeMirror's name, and its icon, for a module
  constant: "constant",
  text: "text",
};

/** The language's runtime completion, or null when it has none. */
export const completionOf = (language: Language, session?: Session): CompletionSource | null =>
  language.complete
    ? async (ctx: CompletionContext) => {
        // a `\name` is the language's own table's when it has one (abbreviationSource), else the runtime's
        if (language.abbreviations && ctx.matchBefore(/\\[^\s\\]*$/u)) return null;
        // a name of letters in any script (α_max, résumé), or a `\name` the runtime turns into its symbol
        if (!ctx.explicit && !ctx.matchBefore(/(?:[\p{L}\p{M}\p{N}_.!]{2,}|\\[^\s\\]+)$/u)) return null;
        // the statement up to the cursor, not the whole file: the answer's offsets are in it
        const { from, code } = completionText(ctx.state.doc, ctx.pos);
        const r = await language.complete!(code, ctx.pos - from, session).catch(() => null);
        // the runtime has matched them: `\alpha`'s α would never match what was typed again here
        return (
          r && {
            from: from + r.from,
            to: from + r.to,
            filter: false,
            options: r.options.map((o) => ({ label: o.label, detail: o.detail, type: KIND[o.kind ?? ""] })),
          }
        );
      }
    : null;
