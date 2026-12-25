// The marks beside the lines are shapes (themes/index.ts), and CodeMirror hides its gutters from a screen reader. The
// column of the lint's marks is let through, each mark an image named by what it marks ("warning: … (line 2)"); the
// other columns stay hidden.
import { forEachDiagnostic, type Diagnostic } from "@codemirror/lint";
import { ViewPlugin, type EditorView } from "@codemirror/view";

const WORD: Record<Diagnostic["severity"], string> = { error: "error", warning: "warning", info: "note", hint: "note" };

/** What the mark beside the line at `height` says: each finding that starts on the line, then the line's number. */
function wordsAt(view: EditorView, height: number): string {
  const block = view.elementAtHeight(height);
  const found: string[] = [];
  forEachDiagnostic(view.state, (d, from) => {
    if (from >= block.from && from <= block.to) found.push(`${WORD[d.severity]}: ${d.message}`);
  });
  return `${found.join("; ")} (line ${view.state.doc.lineAt(block.from).number})`;
}

export const spokenMarks = ViewPlugin.define((view) => {
  const gutters = () => view.dom.querySelector(".cm-gutters");
  const measure = {
    read: () =>
      Array.from(view.dom.querySelectorAll<HTMLElement>(".cm-gutter-lint .cm-lint-marker"), (mark) => {
        const { top, bottom } = mark.getBoundingClientRect();
        // the editor's own height, on a zoomed canvas too
        return { mark, words: wordsAt(view, ((top + bottom) / 2 - view.documentTop) / view.scaleY) };
      }),
    write: (marks: { mark: HTMLElement; words: string }[]) => {
      gutters()?.removeAttribute("aria-hidden");
      for (const column of gutters()?.children ?? [])
        column.setAttribute("aria-hidden", String(!column.classList.contains("cm-gutter-lint")));
      for (const { mark, words } of marks) {
        mark.setAttribute("role", "img");
        mark.setAttribute("aria-label", words);
      }
    },
  };
  view.requestMeasure(measure);
  return {
    update: () => view.requestMeasure(measure),
    // the lint turned off: the gutters are hidden again, as CodeMirror leaves them
    destroy: () => gutters()?.setAttribute("aria-hidden", "true"),
  };
});
