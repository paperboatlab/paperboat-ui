// The types of window-rules.js (`@paperboatlab/ui/window-rules`): for a test in Node, in plain JavaScript.

/** The rules of the style sheets under `dir` that give a window (a Dialog or a FloatingWindow, by its own class or one
 *  the sources under `dir` give it) a width, a height or an overflow: "app.css: .dialog.mask-dialog { width }". An app's
 *  test expects none. */
export declare function windowRules(dir: string): string[];

/** What is wrong with the window on top, a list that should be empty: corners, a scroll of the whole, its keys and ×,
 *  what spills out or is cut. Run it in the page: `page.evaluate(windowFaults)`. */
export declare function windowFaults(): string[];
