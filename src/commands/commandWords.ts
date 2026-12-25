// What people search a command by: its other words and one sentence that says what it does. The kit writes them once
// here for the commands it makes in every app. An app has a table of its own by the commands' ids: other words for one,
// or its sentence said in the app's way.

/** What people search a row by: its other words, and one sentence that says what it does. */
export type RowWords = { alias?: readonly string[]; description?: string };
/** A row with its words. */
type WithWords = RowWords & { id: string };

const words = (description: string, ...alias: string[]) => ({ description, alias });

/** The kit's commands' words, by id: each 4 to 8 other words and a sentence of at most 80 letters. */
const KIT_WORDS: Readonly<Record<string, { description: string; alias: string[] }>> = {
  "file.new": words("Starts a new, empty file.", "create", "blank", "start over", "new file"),
  "file.open": words("Opens a file in a tab.", "load", "browse", "import", "pick a file"),
  "file.openFolder": words(
    "Shows a folder's files at the left.",
    "directory",
    "workspace",
    "load folder",
    "browse folder",
  ),
  "file.connect": words("Opens one of your hubs, here or on another computer.", "open hub", "server", "shared", "join"),
  "file.save": words("Writes the open file.", "write", "keep changes", "store", "save changes"),
  "file.saveAs": words(
    "Writes a copy under another name and goes on in it.",
    "save a copy",
    "duplicate",
    "another name",
    "new name",
  ),
  "file.close": words("Closes the tab. Unsaved work is asked for first.", "close tab", "dismiss", "shut", "done"),
  "file.closeWorkspace": words(
    "Closes the folder or hub. Its files stay as they are.",
    "leave",
    "exit",
    "close project",
    "close workspace",
  ),
  "file.settings": words("Theme, text size, editor and the rest.", "preferences", "options", "configure", "customize"),
  "editor.keys.standard": words(
    "The editor takes the usual keys.",
    "default keys",
    "normal keys",
    "keymap",
    "keybindings",
  ),
  "editor.keys.vim": words("The editor takes Vim's keys.", "vim mode", "vi", "modal editing", "keymap"),
  "editor.keys.helix": words("The editor takes Helix's keys.", "helix mode", "hx", "modal editing", "keymap"),
  "tab.keep": words(
    "Keeps the previewed file's tab, so the next file doesn't replace it.",
    "keep tab",
    "pin tab",
    "stop preview",
    "hold open",
  ),
  "hub.files": words("Goes to the files, shown at the left.", "file tree", "explorer", "sidebar", "browser"),
  "hub.switch": words(
    "Goes to another app on these files, or to a file opened lately.",
    "other app",
    "change app",
    "go to app",
    "open in",
  ),
  "view.focus": words(
    "Hides everything but what you work on. The same key brings it back.",
    "full screen",
    "fullscreen",
    "hide panels",
    "zen",
    "distraction free",
  ),
  help: words("The guide of this app.", "docs", "manual", "documentation", "tutorial"),
  "screenshot.annotate": words(
    "A picture of the window to draw arrows and words on.",
    "picture",
    "capture",
    "screen shot",
    "draw on window",
  ),
  "screenshot.copy": words(
    "Copies a picture of the window to the clipboard.",
    "copy picture",
    "print screen",
    "screen grab",
    "capture window",
  ),
  "screenshot.retake": words(
    "Takes the last screenshot again and puts your marks back on it.",
    "redo screenshot",
    "take again",
    "repeat capture",
    "same picture",
  ),
};

/** `entry` with the kit's words when its id is a kit command's: its own other words first (the first 8 count), its own
 *  sentence when it has one. */
export function withKitWords<T extends WithWords>(entry: T): T {
  // hasOwn: a row's id may be any string, "constructor" too
  if (!Object.hasOwn(KIT_WORDS, entry.id)) return entry;
  const kit = KIT_WORDS[entry.id];
  return {
    ...entry,
    alias: [...new Set([...(entry.alias ?? []), ...kit.alias])],
    description: entry.description ?? kit.description,
  };
}

/**
 * One row for each id, with the app's `words` for it: its other words go before the row's own, its sentence in place of
 * the row's. A submenu's entries get theirs as well. Of two rows of one id the first runs, found by the words of both.
 */
export function oneRowPerId<R extends WithWords>(
  rows: readonly R[],
  words: Readonly<Record<string, RowWords>> = {},
): R[] {
  const same = new Map<string, R[]>();
  for (const r of rows) same.set(r.id, [...(same.get(r.id) ?? []), r]);
  return [...same.values()].map(([row, ...others]) => {
    const own = Object.hasOwn(words, row.id) ? [words[row.id]] : [];
    const said = own.length || others.length ? { ...row, ...joined([...own, row, ...others]) } : row;
    if (!("sub" in said && Array.isArray(said.sub))) return said;
    const sub = said.sub.map((e) =>
      typeof e === "object" && "id" in e && Object.hasOwn(words, e.id) ? { ...e, ...joined([words[e.id], e]) } : e,
    );
    return { ...said, sub };
  });
}

/** Several sets of words as one: all other words, each once, and the first sentence there is. */
const joined = (all: readonly RowWords[]): RowWords => ({
  alias: [...new Set(all.flatMap((w) => w.alias ?? []))],
  description: all.find((w) => w.description !== undefined)?.description,
});
