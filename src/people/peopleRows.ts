// The people in a hub, as the People menu's rows and as the discs beside the files in Files: who, where, and since
// when somebody is gone. One wording for every app, on the desktop and on a shared hub's page (paperboat-ui#669).
import type { FilePerson } from "../files/FileTree.tsx";
import { clockTime } from "../values/when.ts";
import type { PeopleMenuRow } from "./PeopleMenu.tsx";
import type { PersonState } from "./PersonDisc.tsx";

/** One window of a person in the hub, or the last they had. */
export type PersonAt = {
  /** Who it is, whatever the name; without one, people of the same name are one person. */
  actor?: string;
  name: string;
  color: number;
  state: PersonState;
  /** The file they have open; none: only in the hub. */
  path?: string | null;
  /** When the connection was lost (ms). */
  since?: number;
};

/** "a.md", "In the hub", "Disconnected since 14:05 · a.md". */
function placeOf({ path, state, since }: PersonAt) {
  const where = path ?? "In the hub";
  if (state !== "lost") return where;
  return `Disconnected${since ? ` since ${clockTime(since)}` : ""} · ${where}`;
}

/** The rows of `PeopleMenu`: one for each window. */
export function peopleRows(people: readonly PersonAt[]): PeopleMenuRow[] {
  const others = people.map((p) => p.name);
  const seen = new Map<string, number>();
  return people.map((p) => {
    const personId = p.actor ?? JSON.stringify(["name", p.name]);
    // two windows on one file are two rows: the second has its number. No state or time in it, so that a row stays the
    // same one, with the focus on it, as its person goes away
    const at = JSON.stringify([personId, p.path ?? null]);
    const nth = seen.get(at) ?? 0;
    seen.set(at, nth + 1);
    const place = placeOf(p);
    const { name, color, state } = p;
    return {
      key: nth ? `${at}#${nth}` : at,
      personId,
      disc: { id: personId, name, color, state, others, label: `${name} · ${place}` },
      place,
      path: p.path,
    };
  });
}

/** Who has each file open, by its path in the hub: `FileEntry.people` in Files. */
export function filePeople(people: readonly PersonAt[]): Record<string, FilePerson[]> {
  const files: Record<string, FilePerson[]> = Object.create(null);
  for (const { path, disc } of peopleRows(people)) if (path) (files[path] ??= []).push(disc);
  return files;
}
