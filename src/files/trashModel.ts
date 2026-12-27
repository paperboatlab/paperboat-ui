// The trash's entries as every app's server lists them, and which of them took a file that is gone from its place
// (paperboat-ui#815), so that Restore never brings back an older file of the same name. No DOM.

/** An entry of the trash, as each app's server lists it (`trashed.json`). `age`: how long ago it went, in ms, by the
 *  server's own clock, from a server that says it. */
export type TrashItem = {
  id: string;
  path: string;
  kind: "file" | "folder";
  time: string;
  actor?: string;
  age?: number;
};

/** The newest entry of `list` (newest first) that took `path`, or a folder above it, since `since` (`Date.now()` when
 *  the window last had the file). `path` is written as the trash writes it: from its root, with `/`. None for an entry
 *  from before then: it took another file of that name. An entry's `age` counts before its `time`, as the window's
 *  clock may not be the server's (a guest's). */
export function tookFile<T extends TrashItem>(list: readonly T[], path: string, since: number): T | undefined {
  const now = Date.now();
  return list.find(
    (t) => (path === t.path || path.startsWith(`${t.path}/`)) && (t.age ?? now - Date.parse(t.time)) <= now - since,
  );
}
