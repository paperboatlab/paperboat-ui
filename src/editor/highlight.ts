// Code highlighted as the editor highlights it, outside an editor: a note's code drawn in place (Malachite's snippets,
// malachite#141). The language's own grammar parses it, the palette's highlight style (themes) names its tokens.
import { Language as Grammar, LanguageSupport } from "@codemirror/language";
import { highlightTree } from "@lezer/highlight";
import type { StyleModule } from "style-mod";
import type { Language } from "./language.ts";
import { highlightStyleOf, type EditorPalette } from "./themes/index.ts";

const grammars = new Map<string, Grammar | null>();
function grammarOf(language: Language): Grammar | null {
  if (!grammars.has(language.id)) {
    const g = language.grammar() as unknown;
    grammars.set(language.id, g instanceof LanguageSupport ? g.language : g instanceof Grammar ? g : null);
  }
  return grammars.get(language.id)!;
}

/** `code`'s tokens, each a range and the class that colours it as the editor does (the classes' CSS mounted in the
 *  page); none for a language without a grammar. */
export function highlightRanges(
  code: string,
  language: Language,
  palette: EditorPalette,
): { from: number; to: number; cls: string }[] {
  const grammar = grammarOf(language);
  if (!grammar) return [];
  const style = highlightStyleOf(palette),
    out: { from: number; to: number; cls: string }[] = [];
  // its CSS in the page (the style's own module class: style-mod comes with CodeMirror, never twice)
  if (style.module && typeof document !== "undefined")
    (style.module.constructor as typeof StyleModule).mount(document, style.module);
  highlightTree(grammar.parser.parse(code), style, (from, to, cls) => out.push({ from, to, cls }));
  return out;
}
