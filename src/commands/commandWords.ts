// What people search a command by: its other words and one sentence that says what it does. The kit writes them once
// here for the commands it makes in every app. An app adds words to one, or says its sentence in its own way, with an
// entry of the same id: two entries of one id are one row.

/** A command's words under its id; on its own, what an app adds to a command something else made. */
export type CommandWords = { id: string; alias?: readonly string[]; description?: string };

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
  "hub.files": words("Shows or hides the files at the left.", "file tree", "explorer", "sidebar", "browser"),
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
export function withKitWords<T extends CommandWords>(entry: T): T {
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
 * One row for each id. A row is the first entry of its id that runs; a later entry of that id adds its other words
 * before the row's own and says its sentence in place of the row's. An app adds words to a command it didn't make, or
 * replaces its sentence, with `{ id, alias, description }`; one for an id that nothing runs is left out.
 */
export function oneRowPerId<E extends CommandWords>(entries: readonly E[]): Extract<E, { run: () => void }>[] {
  const rows = new Map<string, Extract<E, { run: () => void }>>();
  const more = new Map<string, CommandWords[]>();
  for (const e of entries)
    if ("run" in e && !rows.has(e.id)) rows.set(e.id, e as Extract<E, { run: () => void }>);
    else more.set(e.id, [...(more.get(e.id) ?? []), e]);
  return [...rows.values()].map((row) => {
    const added = more.get(row.id);
    if (!added) return row;
    const alias = [...new Set([...added, row].flatMap((e) => e.alias ?? []))];
    const description = added.reduce((said, e) => e.description ?? said, row.description);
    return { ...row, alias, description };
  });
}
