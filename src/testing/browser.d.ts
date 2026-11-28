// The types of browser.js (@paperboatlab/ui/testing).

/** The browser's command and its leading arguments, or null where there is none. */
export function browser(): [string, string[]] | null;

export type Page = {
  /** Evaluate `expr` in the page (awaited), its value back. Throws on an exception. */
  run<T = unknown>(expr: string): Promise<T>;
  /** Wait until `expr` is truthy; `what` names it in the timeout's message. */
  until(what: string, expr: string, ms?: number): Promise<void>;
  /** A key, as typed: "a", ":", "Escape", "Enter"; `mods` 1 Alt, 2 Ctrl, 4 Meta, 8 Shift. */
  key(key: string, mods?: number): Promise<void>;
  /** Each character as a key. */
  type(text: string): Promise<void>;
  /** A mouse click at the middle of the first element `selector` matches (where it is, as a user would). */
  click(selector: string): Promise<void>;
  /** A click on the first `selector` whose text is `text`. */
  clickText(selector: string, text: string | RegExp): Promise<void>;
  /** A PNG of the window. */
  shot(file: string): Promise<void>;
  /** Uncaught exceptions the page threw. */
  errors: string[];
  close(): Promise<void>;
};

/** Open `url` in a headless Chromium (a fresh profile, removed on close). */
export function openPage(url: string, size?: { width?: number; height?: number }): Promise<Page>;

/**
 * As a user picks the editor's keys: Settings (Ctrl ,), its Editor page, the Keys dropdown, then the choice in its
 * menu; Escape closes Settings. Focus is put back in `.cm-content` (the first editor, or `editor`) after.
 */
export function chooseEditorKeys(page: Page, keys: "Standard" | "Vim" | "Helix", editor?: string): Promise<void>;

/** The text of the editor's mode line (Vim's `--NORMAL--`, Helix's `NOR`), or "" without one. */
export function modeLine(page: Page): Promise<string>;
