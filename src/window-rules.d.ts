// The types of window-rules.js (`@paperboatlab/ui/window-rules`): Node only, for a test, in plain JavaScript.

/** The rules of the style sheets under `dir` that give a window (a Dialog or a FloatingWindow, by its own class or one
 *  the sources under `dir` give it) a width, a height or an overflow: "app.css: .dialog.mask-dialog { width }". An app's
 *  test expects none. */
export declare function windowRules(dir: string): string[];
